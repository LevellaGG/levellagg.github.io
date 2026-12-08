import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { errorText } from '../core/errors.ts';
import { safeUrl } from '../core/text.ts';
import { AuthService } from '../services/auth.service.ts';

@Component({
  selector: 'app-auth-box',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!auth.sessionKnown()) {
      <!-- nothing until the first session emission -->
    } @else if (!auth.session()) {
      <button class="auth-btn" id="authIn" (click)="signIn()">Войти через Twitch</button>
    } @else if (auth.profile(); as p) {
      <!-- signed in: nothing is rendered until the profile/admin lookup resolves -->
      @if (avatar(); as a) {
        <img class="auth-avatar" [src]="a" alt="">
      }
      <span class="auth-name">{{ p.name }}</span>
      @if (auth.isAdmin()) {
        <span class="auth-badge">админ</span>
      }
      <button class="auth-btn" id="authOut" (click)="signOut()">Выйти</button>
    }`,
})
export class AuthBoxComponent {
  protected readonly auth = inject(AuthService);
  protected readonly avatar = computed(() => safeUrl(this.auth.profile()?.avatar));

  protected signIn(): void {
    this.auth.signIn().subscribe({ error: e => alert(errorText(e)) });
  }

  protected signOut(): void {
    this.auth.signOut().subscribe({ error: e => alert(errorText(e)) });
  }
}
