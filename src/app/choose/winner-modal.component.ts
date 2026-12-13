import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { errorKey } from '../core/errors.ts';
import { initials, placeholderStyle, safeUrl } from '../core/text.ts';
import { Round, TallyRow } from '../core/types.ts';
import { RoundsService } from '../services/rounds.service.ts';
import { ViewStateService } from '../services/view-state.service.ts';
import { chooseMeta } from './choose-text.ts';
import { ChooseStore } from './choose.store.ts';

// "The wheel picked" modal (port of showWinnerModal); rendered by the shell on the `.modal-bg` backdrop in #modalRoot
@Component({
  selector: 'div[app-winner-modal]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'modal-bg', '(click)': 'onBackdrop($event)' },
  imports: [TranslatePipe],
  template: `
    <div class="modal choose-modal" role="dialog" aria-modal="true">
      <div class="cover" [attr.style]="cover() ? null : placeholder()">
        @if (cover(); as u) {
          <img [src]="u" alt="">
        } @else {
          <div class="ph">{{ ini() }}</div>
        }
        <button class="close-x" [attr.aria-label]="'common.close' | translate">✕</button>
      </div>
      <div class="modal-body">
        <h3>{{ 'choose.winner.title' | translate }}</h3>
        <h2>{{ game().name }}</h2>
        <p class="alt">{{ meta() }}{{ meta() ? ' · ' : '' }}{{ 'choose.votes' | translate: { count: votes() } }}</p>
        <p class="choose-error" [hidden]="!error()">{{ error() ? (error() | translate) : '' }}</p>
        <div class="choose-actions">
          <button class="choose-btn primary" [disabled]="store.winnerSaving()" (click)="save()">{{ 'choose.winner.save' | translate }}</button>
          <button class="choose-btn" [disabled]="store.winnerSaving()" (click)="again()">{{ 'choose.winner.again' | translate }}</button>
        </div>
      </div>
    </div>`,
})
export class WinnerModalComponent {
  readonly round = input.required<Round>();
  readonly game = input.required<TallyRow>();

  protected readonly store = inject(ChooseStore);
  private readonly rounds = inject(RoundsService);
  private readonly vs = inject(ViewStateService);

  // translation key of the error, '' when none
  protected readonly error = signal('');
  protected readonly cover = computed(() => safeUrl(this.game().cover_url));
  protected readonly placeholder = computed(() => placeholderStyle(this.game().name));
  protected readonly ini = computed(() => initials(this.game().name));
  protected readonly meta = computed(() => chooseMeta(this.game()));
  protected readonly votes = computed(() => Number(this.game().vote_count) || 0);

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
