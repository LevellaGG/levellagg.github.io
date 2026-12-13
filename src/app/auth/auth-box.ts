import { Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { errorKey } from '../supabase/errors.ts';
import { safeUrl } from '../shared/safe-url.ts';
import { Auth } from './auth.ts';
import { Language } from '../shared/language.ts';

@Component({
  selector: 'app-auth-box',
  imports: [TranslatePipe],
  templateUrl: './auth-box.html',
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
