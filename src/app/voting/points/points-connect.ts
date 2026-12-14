import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { Auth } from '../../auth/auth.ts';
import { pointsErrorKey } from '../../supabase/errors.ts';
import { Language } from '../../shared/language.ts';
import { PointsAction, PointsApi } from './points-api.ts';

// Twitch permissions for listing, creating and switching the channel's rewards
const SCOPES = 'channel:read:redemptions channel:manage:redemptions';
// Survives the Twitch sign-in round-trip: what to do once the admin is back with the token
const PENDING = 'levellagg.pointsAction';

// Admin panel: connect or disconnect the channel point rewards. Each click signs in with Twitch again (the token is
// needed once and lives a few hours), then sends the token to the points-connect function.
@Component({
  selector: 'app-points-connect',
  host: { class: 'points-connect' },
  imports: [TranslatePipe],
  templateUrl: './points-connect.html',
})
export class PointsConnect {
  private readonly api = inject(PointsApi);
  private readonly auth = inject(Auth);
  private readonly language = inject(Language);
  private readonly destroyRef = inject(DestroyRef);

  // null while unknown
  protected readonly connected = signal<boolean | null>(null);
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal('');

  public constructor() {
    this.api.connected().pipe(takeUntilDestroyed()).subscribe({
      next: c => this.connected.set(c),
      error: () => this.connected.set(null),
    });
    const pending = sessionStorage.getItem(PENDING) as PointsAction | null;
    if (pending === 'connect' || pending === 'disconnect') {
      sessionStorage.removeItem(PENDING);
      this.finish(pending);
    }
  }

  protected start(action: PointsAction): void {
    if (action === 'disconnect' && !confirm(this.language.t('points.admin.confirmDisconnect'))) return;
    this.busy.set(true);
    this.message.set('');
    this.error.set('');
    sessionStorage.setItem(PENDING, action);
    this.auth.signIn(SCOPES).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: e => {
        sessionStorage.removeItem(PENDING);
        this.busy.set(false);
        this.error.set(pointsErrorKey((e as { message?: string })?.message));
      },
    });
  }

  // Back from Twitch: the session now holds the Twitch token (none if the sign-in was cancelled)
  private finish(action: PointsAction): void {
    const token = this.auth.session()?.provider_token;
    if (!token) {
      this.message.set('points.admin.cancelled');
      return;
    }
    this.busy.set(true);
    this.api.setConnection(action, token).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: c => {
        this.busy.set(false);
        this.message.set(c ? 'points.admin.connectedOk' : 'points.admin.disconnectedOk');
        // the state shown is the database's, not the function's answer
        this.api.connected().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: on => this.connected.set(on) });
      },
      error: e => {
        this.busy.set(false);
        this.error.set(pointsErrorKey((e as { message?: string })?.message));
      },
    });
  }
}
