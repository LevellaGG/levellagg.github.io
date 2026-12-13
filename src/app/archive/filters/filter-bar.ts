import { Component, computed, inject } from '@angular/core';
import { tagCounts } from './archive-filter.ts';
import { TranslatePipe } from '@ngx-translate/core';
import { STATUSES } from '../game/game.ts';
import { ArchiveStore } from '../archive-store.ts';
import { ViewState } from '../../layout/view-state.ts';

// The host carries .filters (`.filters > *` rules apply to the chips directly)
@Component({
  selector: 'app-filter-bar',
  imports: [TranslatePipe],
  templateUrl: './filter-bar.html',
})
export class FilterBar {
  protected readonly vs = inject(ViewState);
  private readonly archive = inject(ArchiveStore);
  protected readonly loaded = this.archive.loaded;

  protected readonly statuses = STATUSES;
  protected readonly tags = computed(() => tagCounts(this.archive.data().games));
}
