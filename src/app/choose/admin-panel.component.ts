import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { adminAction } from '../core/rounds-core.ts';
import { Round } from '../core/types.ts';
import { ChooseStore } from './choose.store.ts';

// Rendered on the real `.choose-admin` element
@Component({
  selector: 'div[app-admin-panel]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'choose-admin' },
  imports: [TranslatePipe],
  templateUrl: './admin-panel.component.html',
})
export class AdminPanelComponent {
  readonly round = input.required<Round | null>();
  readonly gameCount = input.required<number>();

  protected readonly store = inject(ChooseStore);

  protected readonly action = computed(() => adminAction(this.round(), this.gameCount()));
  // the wheel's mode switch and the Spin button: a closed round with the wheel on screen
  protected readonly wheelControls = computed(() => this.round()?.status === 'closed' && this.store.stageShown());
}
