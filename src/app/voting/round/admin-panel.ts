import { Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { adminAction } from './round-rules.ts';
import { Round } from './round.ts';
import { VotingStore } from '../voting-store.ts';

// Rendered on the real `.voting-admin` element
@Component({
  selector: 'div[app-admin-panel]',
  host: { class: 'voting-admin' },
  imports: [TranslatePipe],
  templateUrl: './admin-panel.html',
})
export class AdminPanel {
  public readonly round = input.required<Round | null>();
  public readonly gameCount = input.required<number>();

  protected readonly store = inject(VotingStore);

  protected readonly action = computed(() => adminAction(this.round(), this.gameCount()));
  // the wheel's mode switch and the Spin button: a closed round with the wheel on screen
  protected readonly wheelControls = computed(() => this.round()?.status === 'closed' && this.store.stageShown());
}
