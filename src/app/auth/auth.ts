import { inject, Service, signal } from '@angular/core';
import { Session } from '@supabase/supabase-js';
import {
  asapScheduler, catchError, defer, distinctUntilChanged, forkJoin, map, merge, Observable, observeOn, of, shareReplay,
  switchMap, tap, throwError,
} from 'rxjs';
import { Language } from '../shared/language.ts';
import { Supabase, UNAVAILABLE } from '../supabase/supabase.ts';

export interface Profile {
  name: string;
  avatar: string;
}

@Service({ autoProvided: false })
export class Auth {
  private readonly client = inject(Supabase).client;
  private readonly language = inject(Language);

  public readonly session = signal<Session | null>(null);
  // false until the first auth emission (session known, signed in or not)
  public readonly sessionKnown = signal(false);
  public readonly isAdmin = signal(false);
  public readonly profile = signal<Profile | null>(null);

  // The current session, then every auth change. Re-emitted asynchronously so that
  // subscribers never call supabase inside the supabase callback (deadlock).
  public readonly authChanges$: Observable<Session | null> = this.createAuthChanges();

  public constructor() {
    this.handleLoginError();

    this.authChanges$
      .pipe(
        tap(session => {
          this.dropEmptyHash();
          const prev = this.session();
          this.sessionKnown.set(true);
          this.session.set(session);
          if (!session || prev?.user.id !== session.user.id) {
            this.isAdmin.set(false);
            this.profile.set(null);
          }
        }),
        // the startup emits the same session twice (getSession + INITIAL_SESSION): look it up once
        distinctUntilChanged((a, b) => a?.user.id === b?.user.id && a?.access_token === b?.access_token),
        switchMap(session => (session ? this.resolveUser(session) : of(null))),
      )
      .subscribe(r => {
        if (r) {
          this.isAdmin.set(r.admin);
          this.profile.set(r.profile);
        }
      });
  }

  // scopes: extra Twitch permissions on top of the default ones (the admin's channel points setup)
  public signIn(scopes?: string): Observable<void> {
    const client = this.client;
    if (!client) return throwError(() => UNAVAILABLE);
    return defer(() => client.auth.signInWithOAuth({
      provider: 'twitch',
      // keeps ?tab=… so the current tab survives the login round-trip
      options: { redirectTo: location.origin + location.pathname + location.search, scopes },
    })).pipe(
      map(({ error }) => {
        if (error) throw error;
      }),
    );
  }

  public signOut(): Observable<void> {
    const client = this.client;
    if (!client) return throwError(() => UNAVAILABLE);
    return defer(() => client.auth.signOut()).pipe(
      map(({ error }) => {
        if (error) throw error;
      }),
    );
  }

  private createAuthChanges(): Observable<Session | null> {
    const client = this.client;
    if (!client) return of(null);
    const initial$ = defer(() => client.auth.getSession()).pipe(map(r => r.data.session), catchError(() => of(null)));
    const changes$ = new Observable<Session | null>(sub => {
      const { data } = client.auth.onAuthStateChange((_event, session) => sub.next(session));
      return () => data.subscription.unsubscribe();
    });
    return merge(initial$, changes$).pipe(observeOn(asapScheduler), shareReplay({ bufferSize: 1, refCount: false }));
  }

  // is_admin RPC + profiles row; errors count as "not admin" / "no profile"
  private resolveUser(session: Session): Observable<{ admin: boolean; profile: Profile }> {
    const client = this.client!;
    const meta = session.user.user_metadata || {};
    const profile$ = defer(() => client.from('profiles').select('id, twitch_name, avatar_url').eq('id', session.user.id).maybeSingle()).pipe(
      map(({ data }) => data),
      catchError(() => of(null)),
    );
    const admin$ = defer(() => client.rpc('is_admin')).pipe(
      map(({ data, error }) => !error && data === true),
      catchError(() => of(false)),
    );
    return forkJoin({ p: profile$, admin: admin$ }).pipe(
      map(({ p, admin }) => ({
        admin,
        profile: {
          name: p?.twitch_name || meta['preferred_username'] || meta['name'] || meta['full_name'] || '', // '' = the auth box shows a translated "Viewer"
          avatar: p?.avatar_url || meta['avatar_url'] || meta['picture'] || '',
        },
      })),
    );
  }

  // After a login supabase-js clears the tokens with `location.hash = ''`, which leaves a bare "#" in the URL
  private dropEmptyHash(): void {
    if (location.href.endsWith('#')) history.replaceState(history.state, '', location.pathname + location.search);
  }

  // Twitch redirects back with ?error=... / #error=...: report real failures, clean the URL
  private handleLoginError(): void {
    const q = new URLSearchParams(location.search);
    const h = new URLSearchParams(location.hash.slice(1));
    if (!q.has('error') && !h.has('error')) return;
    // a cancelled Twitch prompt (access_denied) is not worth a message; anything else is a real failure
    const code = q.get('error') || h.get('error');
    const desc = q.get('error_description') || h.get('error_description') || code;
    if (code !== 'access_denied') setTimeout(() => alert(this.language.t('auth.signInFailed', { desc })), 0);
    q.delete('error');
    q.delete('error_code');
    q.delete('error_description');
    const qs = q.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + (h.has('error') ? '' : location.hash));
  }
}
