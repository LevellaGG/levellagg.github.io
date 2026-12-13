import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { errorKey } from '../core/errors.ts';
import { safeUrl } from '../core/text.ts';
import { AuthService } from '../services/auth.service.ts';
import { LanguageService } from '../services/language.service.ts';

@Component({
  selector: 'app-auth-box',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @if (!auth.sessionKnown()) {
      <!-- nothing until the first session emission -->
    } @else if (!auth.session()) {
      <button class="auth-btn" id="authIn" (click)="signIn()">{{ 'auth.signIn' | translate }}</button>
    } @else if (auth.profile(); as p) {
      <!-- signed in: nothing is rendered until the profile/admin lookup resolves -->
      @if (avatar(); as a) {
        <img class="auth-avatar" [src]="a" alt="">
      }
      <span class="auth-name">{{ p.name || ('auth.viewer' | translate) }}</span>
      @if (auth.isAdmin()) {
        <span class="auth-badge">{{ 'auth.admin' | translate }}</span>
      }
      <button class="auth-btn" id="authOut" (click)="signOut()">{{ 'auth.signOut' | translate }}</button>
    }`,
})
export class AuthBoxComponent {
  protected readonly auth = inject(AuthService);
  private readonly language = inject(LanguageService);
  protected readonly avatar = computed(() => safeUrl(this.auth.profile()?.avatar));

  protected signIn(): void {
    this.auth.signIn().subscribe({ error: e => alert(this.language.t(errorKey(e))) });
  }

  protected signOut(): void {
    this.auth.signOut().subscribe({ error: e => alert(this.language.t(errorKey(e))) });
  }
}
