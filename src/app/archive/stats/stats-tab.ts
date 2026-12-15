import { Component, computed, inject } from '@angular/core';
import { archiveStats } from './archive-stats.ts';
import { TranslatePipe } from '@ngx-translate/core';
import { ArchiveStore } from '../archive-store.ts';
import { ViewState } from '../../layout/view-state.ts';

@Component({
  selector: 'app-stats',
  // the host takes no box: its content is laid out by the <section> in app.html
  host: { style: 'display: contents' },
  imports: [TranslatePipe],
  templateUrl: './stats-tab.html',
})
export class StatsTab {
  private readonly vs = inject(ViewState);
  private readonly archive = inject(ArchiveStore);
  protected readonly loaded = this.archive.loaded;

  protected readonly stColor: Record<string, string> = {
    completed: 'var(--st-completed)', in_progress: 'var(--st-in_progress)', dropped: 'var(--st-dropped)', planned: 'var(--st-planned)',
  };
  protected readonly s = computed(() => archiveStats(this.archive.data().games));
  protected readonly reversed = computed(() => [...this.s().byYear].reverse());

  protected goYear(y: number): void {
    this.vs.year.set(y);
    this.vs.setTab('archive');
    window.scrollTo({ top: 0 });
  }
}
