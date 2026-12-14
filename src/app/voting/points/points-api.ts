import { inject, Service } from '@angular/core';
import { defer, from, map, Observable, switchMap, throwError } from 'rxjs';
import { query$, Supabase, UNAVAILABLE } from '../../supabase/supabase.ts';
import { DEFAULT_MIN_STAKE } from './stake-rules.ts';

export type PointsAction = 'connect' | 'disconnect';

// Channel points: whether the rewards are set up, and the admin's connect / disconnect (points-connect function)
@Service({ autoProvided: false })
export class PointsApi {
  private readonly sb = inject(Supabase).client;

  public connected(): Observable<boolean> {
    const client = this.sb;
    if (!client) return throwError(() => UNAVAILABLE);
    return query$(() => client.rpc('points_connected')).pipe(map(Boolean));
  }

  // The smallest first stake on a game, as the admin set it
  public minStake(): Observable<number> {
    const client = this.sb;
    if (!client) return throwError(() => UNAVAILABLE);
    return query$(() => client.from('point_settings').select('min_stake').maybeSingle()).pipe(
      map(row => Number((row as { min_stake?: number } | null)?.min_stake) || DEFAULT_MIN_STAKE),
    );
  }

  // Admin: sets the smallest first stake; stakes already placed stay
  public setMinStake(min: number): Observable<unknown> {
    const client = this.sb;
    if (!client) return throwError(() => UNAVAILABLE);
    return query$(() => client.rpc('set_min_stake', { p_min: min }));
  }

  // The signed-in viewer's credits that are not staked
  public credits(): Observable<number> {
    const client = this.sb;
    if (!client) return throwError(() => UNAVAILABLE);
    return query$(() => client.rpc('my_credits')).pipe(map(n => Number(n) || 0));
  }

  // Stakes `amount` credits on a game, or adds them to the viewer's stake on it
  public stake(roundId: number, igdbId: number, amount: number): Observable<unknown> {
    const client = this.sb;
    if (!client) return throwError(() => UNAVAILABLE);
    return query$(() => client.rpc('place_stake', { p_round: roundId, p_igdb: igdbId, p_amount: amount }));
  }

  // twitchToken: the admin's Twitch token from a sign-in with the redemption scopes. Errors carry the short code.
  public setConnection(action: PointsAction, twitchToken: string): Observable<boolean> {
    const client = this.sb;
    if (!client) return throwError(() => UNAVAILABLE);
    return defer(() => client.functions.invoke('points-connect', { body: { action, twitch_token: twitchToken } })).pipe(
      switchMap(({ data, error }) => {
        if (!error) return [Boolean(data?.connected)];
        // the function answers {"error": "<code>"}; the response body is on error.context
        const res = (error as { context?: Response }).context;
        const body$ = res && typeof res.json === 'function' ? from(res.json().catch(() => null)) : from([null]);
        return body$.pipe(map((body: { error?: string } | null) => {
          throw { message: body?.error || 'twitch_failed' };
        }));
      }),
    );
  }
}
