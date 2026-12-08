import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { concatMap, filter, finalize, map, Observable, tap } from 'rxjs';
import {
  buildSlices, inverseSlices, pickWeighted, remainingSlices, secureRandom, Slice, targetRotation,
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
          <button class="choose-btn small" [class.primary]="store.spinMode() === 'normal'"
            [disabled]="store.locked() || store.elimActive()"
            [attr.aria-pressed]="store.spinMode() === 'normal'" (click)="store.spinMode.set('normal')">Обычное</button>
          <button class="choose-btn small" [class.primary]="store.spinMode() === 'elim'"
            [disabled]="store.locked() || store.elimActive()"
            [attr.aria-pressed]="store.spinMode() === 'elim'" (click)="store.spinMode.set('elim')">На выбывание</button>
        </div>
        <button class="choose-btn primary choose-spin" [disabled]="store.locked()" (click)="spin()">Крутить</button>
      </div>
      @if (store.elimActive()) {
        <p class="choose-note">Осталось игр: {{ store.elimLeft() }}</p>
      }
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
      const wheel = createWheel(canvas, untracked(() => this.shownSlices()), {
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
    // switching the mode or resetting the elimination run re-sizes the slices in place
    // (during a spin this only repeats the slices the spin itself already set)
    effect(() => {
      this.store.spinMode();
      this.store.elim();
      untracked(() => this.wheel?.setSlices(this.shownSlices()));
    });
  }

  // What the wheel shows: vote-sized slices, or in elimination mode on a closed round,
  // inverse-sized slices of the games not yet knocked out.
  private shownSlices(): Slice[] {
    const full = this.slices();
    const d = this.data();
    if (d.st !== 'closed' || !d.round || this.store.spinMode() !== 'elim') return full;
    return remainingSlices(inverseSlices(full), this.store.knockedOutIds(d.round.id));
  }

  protected spin(): void {
    const d = this.data();
    const wheel = this.wheel;
    const full = this.slices();
    const round = d.round;
    if (!wheel || !full.length || this.store.busy() || this.store.spinning() || !round) return;
    this.store.error.set('');
    let run$: Observable<number>;
    if (this.store.spinMode() === 'elim' && full.length > 1) {
      // a finished run (or none) starts over with every game back on the wheel
      if (!this.store.elimActive()) this.store.elim.set({ roundId: round.id, out: [] });
      run$ = this.knockOutNext$(wheel, full, round.id);
    } else {
      // normal: the slice (sized by votes) the wheel stops on wins
      this.store.elim.set(null);
      wheel.setSlices(full);
      const win = pickWeighted(full, secureRandom);
      run$ = wheel.spinTo(win).pipe(map(() => Number(full[win].igdb_id)));
    }
    this.store.setSpinning(true);
    // Leaving the tab mid-spin cancels it: no result is offered and an elimination run is dropped,
    // so the wheel comes back whole and can be spun again.
    let completed = false;
    let winId: number | null = null;
    const sub = run$
      .pipe(
        finalize(() => {
          this.store.wheelRot.set({ roundId: round.id, rot: wheel.rotation });
          if (!completed) this.store.elim.set(null);
          this.store.setSpinning(false);
        }),
      )
      .subscribe({
        next: id => (winId = id),
        complete: () => {
          completed = true;
          const game = winId == null ? null : d.tally.find(t => Number(t.igdb_id) === winId);
          if (game) this.viewState.modal.set({ kind: 'winner', round, game });
        },
      });
    sub.add(this.destroyRef.onDestroy(() => sub.unsubscribe()));
  }

  // One elimination step on the inverse-sized wheel: the slice it stops on is knocked out.
  // Picking by slice size is the same as a uniformly random stop. Emits the winner's id once
  // a single game is left; emits nothing while more remain.
  private knockOutNext$(wheel: Wheel, full: Slice[], roundId: number): Observable<number> {
    const out = this.store.knockedOutIds(roundId);
    const current = remainingSlices(inverseSlices(full), out);
    wheel.setSlices(current);
    const idx = pickWeighted(current, secureRandom);
    const nextOut = [...out, Number(current[idx].igdb_id)];
    return wheel.spinTo(idx).pipe(
      concatMap(() => wheel.knockOut(idx)),
      tap(() => {
        this.store.elim.set({ roundId, out: nextOut });
        wheel.setSlices(remainingSlices(inverseSlices(full), nextOut));
      }),
      filter(() => current.length === 2),
      map(() => Number(current[1 - idx].igdb_id)),
    );
  }
}
