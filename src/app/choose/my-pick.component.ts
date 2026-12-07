import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { ChooseData, ChooseStore } from './choose.store.ts';

// Rendered on the real `.choose-mine` element (only when the user has a vote)
@Component({
  selector: 'div[app-my-pick]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'choose-mine' },
  templateUrl: './my-pick.component.html',
})
export class MyPickComponent {
  readonly data = input.required<ChooseData>();
  // «Изменить»: the parent focuses the search input
  readonly edit = output<void>();

  protected readonly store = inject(ChooseStore);
  protected readonly locked = computed(() => this.store.busy() || this.store.spinning());
  protected readonly name = computed(() => {
    const d = this.data();
    const g = d.tally.find(t => Number(t.igdb_id) === Number(d.myVote));
    return g ? g.name : '—';
  });
}
