import {
  ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { finalize } from 'rxjs';
import { buildSlices, pickWeighted, secureRandom, targetRotation } from '../core/wheel-core.ts';
import { ViewStateService } from '../services/view-state.service.ts';
import { ChooseData, ChooseStore } from './choose.store.ts';
import { createWheel, Wheel } from './wheel-canvas.ts';

// The wheel block (wheelHtml + the wheel part of paintChoose + chooseSpin); only for closed/done rounds with games.
// The host is the original div.choose-wheel.
@Component({
  selector: 'div[app-wheel]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'choose-wheel' },
  template: `
    <div class="wheel-now" aria-live="polite">{{ now() }}</div>
    <div class="wheel-box"><canvas #canvas class="wheel-canvas"></canvas></div>
    @if (data().admin && data().st === 'closed') {
      <button class="choose-btn primary choose-spin" [disabled]="store.locked()" (click)="spin()">Крутить</button>
    }`,
})
export class WheelComponent {
  readonly data = input.required<ChooseData>();

  protected readonly store = inject(ChooseStore);
  private readonly viewState = inject(ViewStateService);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  // the full name of the game under the pointer, updated live while the wheel spins
  protected readonly now = signal('');
  private readonly slices = computed(() => buildSlices(this.data().tally));
  private wheel: Wheel | null = null;

  constructor() {
    // (Re)create the wheel whenever the slices change (new tally); destroy the old one
    effect(onCleanup => {
      // the query resolves after the first view creation; the effect re-runs then
      const canvas = this.canvas()?.nativeElement;
      if (!canvas) return;
      const slices = this.slices();
      const d = this.data();
      const wheel = createWheel(canvas, slices, {
        onPointer: i => this.now.set(`${i + 1}. ${slices[i].name}`),
      });
      this.wheel = wheel;
      const r = d.round;
      if (r) {
        if (d.st === 'done') {
          const i = slices.findIndex(s => Number(s.igdb_id) === Number(r.winner_igdb_id));
          if (i >= 0) wheel.draw(targetRotation(slices, i, 0, { turns: 0, jitter: 0 }));
        } else {
          const saved = untracked(this.store.wheelRot);
          if (saved && saved.roundId === r.id) wheel.draw(saved.rot);
        }
      }
      onCleanup(() => {
        wheel.destroy();
        if (this.wheel === wheel) this.wheel = null;
      });
    });
  }

  protected spin(): void {
    const d = this.data();
    const wheel = this.wheel;
    const slices = this.slices();
    const round = d.round;
    if (!wheel || !slices.length || this.store.busy() || this.store.spinning() || !round) return;
    const idx = pickWeighted(slices, secureRandom);
    this.store.error.set('');
    this.store.setSpinning(true);
    // Not tied to the component's lifetime: leaving the tab mid-spin lets the wheel finish
    // (drawing into a detached canvas is a no-op), then the result is still offered.
    wheel
      .spinTo(idx)
      .pipe(
        finalize(() => {
          this.store.wheelRot.set({ roundId: round.id, rot: wheel.rotation });
          this.store.setSpinning(false);
        }),
      )
      .subscribe({
        complete: () => {
          const game = d.tally.find(t => Number(t.igdb_id) === Number(slices[idx].igdb_id));
          if (game) this.viewState.modal.set({ kind: 'winner', round, game });
        },
      });
  }
}
