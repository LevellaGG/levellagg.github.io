import { Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { VotingData, VotingStore } from '../voting-store.ts';

// Rendered on the real `.voting-mine` element (only when the user has a vote)
@Component({
  selector: 'div[app-my-pick]',
  host: { class: 'voting-mine' },
  imports: [TranslatePipe],
  templateUrl: './my-pick.html',
})
export class MyPick {
  public readonly data = input.required<VotingData>();
  // "Change": the parent focuses the search input
  public readonly edit = output<void>();

  protected readonly store = inject(VotingStore);
  protected readonly name = computed(() => {
    const d = this.data();
    const g = d.tally.find(t => Number(t.igdb_id) === Number(d.myVote));
    return g ? g.name : '—';
  });
}
