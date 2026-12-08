import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { concatMap, filter, finalize, map, Observable, tap } from 'rxjs';
import {
  buildSlices, eliminationOrder, pickWeighted, remainingSlices, secureRandom, Slice, targetRotation,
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
        <p class="choose-note">Осталось игр: {{ store.elim()!.left.length + 1 }}</p>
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
    this.store.error.set('');
    // the winner is always picked by votes up front; the elimination only decides the order of the others
    let run$: Observable<number>;
    if (this.store.elimActive()) {
      run$ = this.knockOutNext$(wheel, full);
    } else {
      const win = pickWeighted(full, secureRandom);
      wheel.setSlices(full);
      if (this.store.spinMode() === 'elim' && full.length > 1) {
        const left = eliminationOrder(full.length, win).map(i => Number(full[i].igdb_id));
        this.store.elim.set({ roundId: round.id, winId: Number(full[win].igdb_id), left, out: [] });
        run$ = this.knockOutNext$(wheel, full);
      } else {
        this.store.elim.set(null);
        run$ = wheel.spinTo(win).pipe(map(() => Number(full[win].igdb_id)));
      }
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

  // One elimination step: spin to the next loser, knock it out, re-form the wheel.
  // Emits the winner's id once the last loser is out; emits nothing while games remain.
  private knockOutNext$(wheel: Wheel, full: Slice[]): Observable<number> {
    const e = this.store.elim()!;
    const id = e.left[0];
    const idx = remainingSlices(full, e.out).findIndex(s => Number(s.igdb_id) === id);
    return wheel.spinTo(idx).pipe(
      concatMap(() => wheel.knockOut(idx)),
      tap(() => {
        const out = [...e.out, id];
        this.store.elim.set({ ...e, left: e.left.slice(1), out });
        wheel.setSlices(remainingSlices(full, out));
      }),
      filter(() => e.left.length === 1),
      map(() => e.winId),
    );
  }
}
