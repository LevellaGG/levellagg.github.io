import { Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { errorKey } from '../supabase/errors.ts';
import { safeUrl } from '../shared/safe-url.ts';
import { Auth } from './auth.ts';
import { Language } from '../shared/language.ts';
import { PointsApi } from '../voting/points/points-api.ts';
import { VotingStore } from '../voting/voting-store.ts';

@Component({
  selector: 'app-auth-box',
  imports: [TranslatePipe],
  templateUrl: './auth-box.html',
})
export class AuthBox {
  protected readonly auth = inject(Auth);
  private readonly language = inject(Language);
  protected readonly avatar = computed(() => safeUrl(this.auth.profile()?.avatar));

  private readonly voting = inject(VotingStore);
  private readonly points = inject(PointsApi);
  // the balance as of sign-in, for tabs where the voting data is not loaded
  private readonly signedInCredits = rxResource({
    params: () => this.auth.session()?.user.id,
    stream: () => this.points.credits().pipe(catchError(() => of(null))),
  });
  // the viewer's bibki that are not staked; the voting data is fresher (it reloads after every stake)
  protected readonly credits = computed((): number | null => {
    if (!this.auth.session()) return null;
    const d = this.voting.data();
    if (d?.session && d.credits != null) return d.credits;
    return this.signedInCredits.hasValue() ? this.signedInCredits.value() : null;
  });

  protected signIn(): void {
    this.auth.signIn().subscribe({ error: e => alert(this.language.t(errorKey(e))) });
  }

  protected signOut(): void {
    this.auth.signOut().subscribe({ error: e => alert(this.language.t(errorKey(e))) });
  }
}
