import { Component, computed, effect, ElementRef, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Cover } from '../../shared/cover.ts';
import { quickAmounts } from './stake-rules.ts';
import { VotingData, VotingStore } from '../voting-store.ts';

// The viewer's credits and the stake card: the chosen game (or the viewer's game once staked), the amount and the
// one button that stakes it. The host is the .stake-box block (signed-in viewers of an open round).
@Component({
  selector: 'app-stake-box',
  host: { class: 'stake-box' },
  imports: [TranslatePipe, Cover],
  templateUrl: './stake-box.html',
})
export class StakeBox {
  public readonly data = input.required<VotingData>();

  protected readonly store = inject(VotingStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  // the card is for the viewer's own stake (a raise), not a newly chosen game
  protected readonly mine = computed(() => this.data().myVote != null);
  protected readonly quick = computed(() => quickAmounts(this.data().credits ?? 0, this.data().myStake, this.data().minStake));

  public constructor() {
    // choosing a game further down the page brings the card into view
    effect(() => {
      if (this.store.chosen()) this.host.nativeElement.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }
}
