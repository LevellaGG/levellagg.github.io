import { Component, computed, inject, input, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { errorKey } from '../../supabase/errors.ts';
import { initials, placeholderStyle } from '../../shared/cover-art.ts';
import { safeUrl } from '../../shared/safe-url.ts';
import { Round, TallyRow } from '../round/round.ts';
import { RoundsApi } from '../round/rounds-api.ts';
import { ViewState } from '../../layout/view-state.ts';
import { gameMeta } from '../voting-text.ts';
import { VotingStore } from '../voting-store.ts';

// "The wheel picked" modal; the host is the .modal-bg backdrop, rendered by App inside #modalRoot
@Component({
  selector: 'app-winner-modal',
  host: { class: 'modal-bg', '(click)': 'onBackdrop($event)' },
  imports: [TranslatePipe],
  templateUrl: './winner-modal.html',
})
export class WinnerModal {
  public readonly round = input.required<Round>();
  public readonly game = input.required<TallyRow>();

  protected readonly store = inject(VotingStore);
  private readonly rounds = inject(RoundsApi);
  private readonly vs = inject(ViewState);

  // translation key of the error, '' when none
  protected readonly error = signal('');
  protected readonly cover = computed(() => safeUrl(this.game().cover_url));
  protected readonly placeholder = computed(() => placeholderStyle(this.game().name));
  protected readonly ini = computed(() => initials(this.game().name));
  protected readonly meta = computed(() => gameMeta(this.game()));
  protected readonly votes = computed(() => Number(this.game().vote_count) || 0);
  protected readonly points = computed(() => Number(this.game().points) || 0);

  // Nothing closes while the result is being saved
  protected onBackdrop(e: Event): void {
    if (this.store.winnerSaving()) return;
    const t = e.target as Element;
    if (t === e.currentTarget || t.closest('.close-x')) this.vs.closeModal();
  }

  protected again(): void {
    if (this.store.winnerSaving()) return;
    // a finished elimination run starts over: every game goes back on the wheel
    this.store.elim.set(null);
    this.vs.closeModal();
  }

  protected save(): void {
    if (this.store.winnerSaving()) return;
    this.store.winnerSaving.set(true);
    this.error.set('');
    this.rounds
      .setWinner(this.round().id, this.game().igdb_id)
      .pipe(finalize(() => this.store.winnerSaving.set(false)))
      .subscribe({
        complete: () => {
          this.vs.closeModal();
          this.store.wheelRot.set(null);
          this.store.reload();
        },
        error: e => this.error.set(errorKey(e)),
      });
  }
}
