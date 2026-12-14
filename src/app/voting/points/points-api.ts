import { inject, Service } from '@angular/core';
import { defer, from, map, Observable, switchMap, throwError } from 'rxjs';
import { query$, Supabase, UNAVAILABLE } from '../../supabase/supabase.ts';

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
