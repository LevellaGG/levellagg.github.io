import { Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { errorKey } from '../supabase/errors.ts';
import { safeUrl } from '../shared/safe-url.ts';
import { Auth } from './auth.ts';
import { Language } from '../shared/language.ts';

@Component({
  selector: 'app-auth-box',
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
export class AuthBox {
  protected readonly auth = inject(Auth);
  private readonly language = inject(Language);
  protected readonly avatar = computed(() => safeUrl(this.auth.profile()?.avatar));

  protected signIn(): void {
    this.auth.signIn().subscribe({ error: e => alert(this.language.t(errorKey(e))) });
  }

  protected signOut(): void {
    this.auth.signOut().subscribe({ error: e => alert(this.language.t(errorKey(e))) });
  }
}
