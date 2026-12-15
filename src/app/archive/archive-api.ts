import { inject, Service } from '@angular/core';
import { SupabaseClient } from '@supabase/supabase-js';
import { defer, map, Observable, throwError } from 'rxjs';
import { ArchiveRow, rowToGame } from './archive-rows.ts';
import { Details } from './admin/details-input.ts';
import { Period } from './admin/period-input.ts';
import { Game, GameStatus } from './game/game.ts';
import { query$, Supabase, UNAVAILABLE } from '../supabase/supabase.ts';

// Supabase access to public.archive_games. Every method is a lazy single-value Observable.
// The admin RPCs return the changed row, so the caller can show it without reloading the archive.
@Service({ autoProvided: false })
export class ArchiveApi {
  private readonly sb = inject(Supabase).client;

  private run<T>(fn: (client: SupabaseClient) => Observable<T>): Observable<T> {
    const client = this.sb;
    return client ? defer(() => fn(client)) : throwError(() => UNAVAILABLE);
  }

  private rpc(name: string, args: Record<string, unknown>): Observable<Game> {
    return this.run(c => query$(() => c.rpc(name, args)).pipe(map(row => rowToGame(row as ArchiveRow))));
  }

  public games(): Observable<Game[]> {
    return this.run(c =>
      (query$(() => c.from('archive_games').select('*')) as Observable<ArchiveRow[]>).pipe(
        map(rows => rows.map(rowToGame)),
      ),
    );
  }

  public addGame(title: string, igdbId: number | null, cover: string | null): Observable<Game> {
    return this.rpc('archive_add_game', { p_title: title, p_igdb_id: igdbId, p_cover: cover });
  }

  public deleteGame(id: string): Observable<void> {
    return this.run(c => query$(() => c.rpc('archive_delete_game', { p_id: id })).pipe(map(() => undefined)));
  }

  public setStatus(id: string, status: GameStatus): Observable<Game> {
    return this.rpc('archive_set_status', { p_id: id, p_status: status });
  }

  public setPeriod(id: string, p: Period): Observable<Game> {
    return this.rpc('archive_set_period', {
      p_id: id, p_year: p.year, p_month: p.month, p_end_year: p.endYear, p_end_month: p.endMonth,
    });
  }

  public setDetails(id: string, d: Details): Observable<Game> {
    return this.rpc('archive_set_details', {
      p_id: id, p_tags: d.tags, p_rating: d.rating, p_deaths: d.deaths, p_reloads: d.reloads, p_notes: d.notes,
    });
  }

  public addLink(id: string, url: string, label: string): Observable<Game> {
    return this.rpc('archive_add_link', { p_id: id, p_url: url, p_label: label });
  }

  public setLink(id: string, index: number, url: string, label: string): Observable<Game> {
    return this.rpc('archive_set_link', { p_id: id, p_index: index, p_url: url, p_label: label });
  }

  public removeLink(id: string, index: number): Observable<Game> {
    return this.rpc('archive_remove_link', { p_id: id, p_index: index });
  }
}
