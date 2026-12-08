import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { concatMap, finalize, from, Observable, tap } from 'rxjs';
import {
  buildSlices, eliminationOrder, pickWeighted, remainingSlices, secureRandom, Slice, spinDuration, targetRotation,
} from '../core/wheel-core.ts';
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
      <div class="wheel-controls">
        <div class="wheel-mode">
          <button class="choose-btn small" [class.primary]="store.spinMode() === 'normal'" [disabled]="store.locked()"
            [attr.aria-pressed]="store.spinMode() === 'normal'" (click)="store.spinMode.set('normal')">Обычное</button>
          <button class="choose-btn small" [class.primary]="store.spinMode() === 'elim'" [disabled]="store.locked()"
            [attr.aria-pressed]="store.spinMode() === 'elim'" (click)="store.spinMode.set('elim')">На выбывание</button>
        </div>
        <button class="choose-btn primary choose-spin" [disabled]="store.locked()" (click)="spin()">Крутить</button>
      </div>
    }`,
})
export class WheelComponent {
  readonly data = input.required<ChooseData>();

  protected readonly store = inject(ChooseStore);
  private readonly viewState = inject(ViewStateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  // the full name of the game under the pointer, updated live while the wheel spins
  protected readonly now = signal('');
  // all games of the round, in tally order (the wheel may show fewer after knockouts)
  private readonly slices = computed(() => buildSlices(this.data().tally));
  private wheel: Wheel | null = null;

  constructor() {
    // (Re)create the wheel whenever the slices change (new tally); destroy the old one
    effect(onCleanup => {
      // the query resolves after the first view creation; the effect re-runs then
      const canvas = this.canvas()?.nativeElement;
      if (!canvas) return;
      const full = this.slices();
      const d = this.data();
      const r = d.round;
      // a closed round shows what is left of an elimination run (the store keeps the knocked-out ids)
      const shown = d.st === 'closed' && r
        ? untracked(() => remainingSlices(full, this.store.knockedOutIds(r.id)))
        : full;
      const wheel = createWheel(canvas, shown, {
        onPointer: s => this.now.set(`${s.num}. ${s.name}`),
      });
      this.wheel = wheel;
      if (r) {
        if (d.st === 'done') {
          const i = full.findIndex(s => Number(s.igdb_id) === Number(r.winner_igdb_id));
          if (i >= 0) wheel.draw(targetRotation(full, i, 0, { turns: 0, jitter: 0 }));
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
    const full = this.slices();
    const round = d.round;
    if (!wheel || !full.length || this.store.busy() || this.store.spinning() || !round) return;
    // the winner is picked up front in both modes; the elimination only decides the order of the others
    const win = pickWeighted(full, secureRandom);
    const order = this.store.spinMode() === 'elim' ? eliminationOrder(full.length, win) : [];
    // knockouts reset at the start of every spin
    this.store.knockedOut.set({ roundId: round.id, ids: [] });
    wheel.setSlices(full);
    this.store.error.set('');
    this.store.setSpinning(true);
    const run$ = order.length
      ? this.eliminate$(wheel, full, order, round.id)
      : wheel.spinTo(win);
    // Leaving the tab mid-spin cancels it: no result is offered and the knockouts are dropped,
    // so the wheel comes back whole and can be spun again.
    let completed = false;
    const sub = run$
      .pipe(
        finalize(() => {
          this.store.wheelRot.set({ roundId: round.id, rot: wheel.rotation });
          if (!completed) this.store.knockedOut.set(null);
          this.store.setSpinning(false);
        }),
      )
      .subscribe({
        complete: () => {
          completed = true;
          const game = d.tally.find(t => Number(t.igdb_id) === Number(full[win].igdb_id));
          if (game) this.viewState.modal.set({ kind: 'winner', round, game });
        },
      });
    sub.add(this.destroyRef.onDestroy(() => sub.unsubscribe()));
  }

  // One spin per loser, in `order` (indexes into `full`): stop on it, knock it out, then re-form the wheel.
  private eliminate$(wheel: Wheel, full: Slice[], order: number[], roundId: number): Observable<void> {
    const ids: number[] = [];
    return from(order).pipe(
      concatMap(loser => {
        const id = Number(full[loser].igdb_id);
        const current = remainingSlices(full, ids);
        const idx = current.findIndex(s => Number(s.igdb_id) === id);
        return wheel.spinTo(idx, spinDuration(current.length)).pipe(
          concatMap(() => wheel.knockOut(idx)),
          tap(() => {
            ids.push(id);
            this.store.knockedOut.set({ roundId, ids: [...ids] });
            wheel.setSlices(remainingSlices(full, ids));
          }),
        );
      }),
    );
  }
}
