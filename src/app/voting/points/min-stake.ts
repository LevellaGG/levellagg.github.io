import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { VotingStore } from '../voting-store.ts';
import { parseAmount } from './stake-rules.ts';

// Admin panel: the smallest first stake on a game. A change applies to stakes from then on.
@Component({
  selector: 'app-min-stake',
  host: { class: 'min-stake' },
  imports: [TranslatePipe],
  templateUrl: './min-stake.html',
})
export class MinStake {
  public readonly min = input.required<number>();

  protected readonly store = inject(VotingStore);

  // the value as typed; follows the saved one after every load
  protected readonly text = linkedSignal(() => String(this.min()));
  protected readonly value = computed(() => parseAmount(this.text().trim()));
  protected readonly valid = computed(() => Number.isInteger(this.value()) && this.value() >= 1 && this.value() <= 1000000);
  protected readonly changed = computed(() => this.valid() && this.value() !== this.min());

  protected save(): void {
    if (this.changed()) this.store.setMinStake(this.value());
  }
}
