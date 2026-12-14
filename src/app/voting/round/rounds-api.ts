import { inject, Service } from '@angular/core';
import { Session, SupabaseClient } from '@supabase/supabase-js';
import { defer, map, Observable, of, switchMap, throwError } from 'rxjs';
import { HistoryEntry, Round, TallyRow } from './round.ts';
import type { SearchGame } from '../../shared/igdb-search.ts';
import { query$, Supabase, UNAVAILABLE } from '../../supabase/supabase.ts';

// Supabase queries and RPCs of voting rounds. Every method is a lazy single-value Observable.
@Service({ autoProvided: false })
export class RoundsApi {
  private readonly sb = inject(Supabase).client;

  private run<T>(fn: (client: SupabaseClient) => Observable<T>): Observable<T> {
    const client = this.sb;
    return client ? defer(() => fn(client)) : throwError(() => UNAVAILABLE);
  }

  private session$(client: SupabaseClient) {
    return defer(() => client.auth.getSession()).pipe(map(r => r.data.session));
  }

  public session(): Observable<Session | null> {
    return this.run(c => this.session$(c));
  }

  // RPC errors count as "not admin"
  public isAdmin(): Observable<boolean> {
    return this.run(c =>
      this.session$(c).pipe(
        switchMap(s => (!s ? of(false) : defer(() => c.rpc('is_admin')).pipe(map(({ data, error }) => !error && data === true)))),
      ),
    );
  }

  public currentRound(): Observable<Round | null> {
    return this.run(c =>
      query$(() => c.from('rounds').select('*').order('opened_at', { ascending: false }).limit(1).maybeSingle()) as Observable<Round | null>,
    );
  }

  public tally(roundId: number): Observable<TallyRow[]> {
    return this.run(c =>
      query$(() =>
        c.from('round_tally').select('*').eq('round_id', roundId)
          .order('points', { ascending: false }).order('vote_count', { ascending: false }).order('first_at', { ascending: true }),
      ) as Observable<TallyRow[]>,
    );
  }

  public rejectedIds(roundId: number): Observable<number[]> {
    return this.run(c =>
      query$(() => c.from('round_rejections').select('igdb_id').eq('round_id', roundId)).pipe(
        map(rows => (rows as { igdb_id: number }[]).map(r => r.igdb_id)),
      ),
    );
  }

  // The signed-in viewer's stake in the round (votes from before the stakes have no amount)
  public myStake(roundId: number): Observable<{ igdbId: number; amount: number } | null> {
    return this.run(c =>
      this.session$(c).pipe(
        switchMap(s =>
          !s ? of(null) : query$(() => c.from('votes').select('igdb_id, amount').eq('round_id', roundId).eq('user_id', s.user.id).maybeSingle()).pipe(
            map(row => (row ? { igdbId: Number(row.igdb_id), amount: Number(row.amount) || 0 } : null)),
          ),
        ),
      ),
    );
  }

  public history(): Observable<HistoryEntry[]> {
    return this.run(c =>
      query$(() => c.from('rounds').select('*').eq('status', 'done').order('opened_at', { ascending: false })).pipe(
        switchMap(rounds => {
          const list = rounds as Round[];
          const ids = [...new Set(list.map(r => r.winner_igdb_id).filter((x): x is number => x != null))];
          const games$: Observable<SearchGame[]> = ids.length
            ? (query$(() => c.from('games').select('*').in('igdb_id', ids)) as Observable<SearchGame[]>)
            : of([]);
          return games$.pipe(
            map(games => {
              const byId = new Map(games.map(g => [g.igdb_id, g]));
              return list.map(round => ({ round, winner: byId.get(round.winner_igdb_id as number) || null }));
            }),
          );
        }),
      ),
    );
  }

  // Rounds have no name in the UI; the DB's optional title stays null
  public openRound(): Observable<Round> {
    return this.run(c => query$(() => c.rpc('open_round', { p_title: '' })) as Observable<Round>);
  }

  public closeRound(id: number): Observable<Round> {
    return this.run(c => query$(() => c.rpc('close_round', { p_round: id })) as Observable<Round>);
  }

  public reopenRound(id: number): Observable<Round> {
    return this.run(c => query$(() => c.rpc('reopen_round', { p_round: id })) as Observable<Round>);
  }

  // Admin or the game's author: removes the game, every stake on it comes back
  public removeGame(roundId: number, igdbId: number): Observable<unknown> {
    return this.run(c => query$(() => c.rpc('remove_game', { p_round: roundId, p_igdb: igdbId })));
  }

  public setWinner(roundId: number, igdbId: number): Observable<unknown> {
    return this.run(c => query$(() => c.rpc('set_round_winner', { p_round: roundId, p_igdb: igdbId })));
  }
}
