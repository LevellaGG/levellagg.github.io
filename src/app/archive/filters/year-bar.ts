import { Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { yearCounts } from './archive-filter.ts';
import { ArchiveStore } from '../archive-store.ts';
import { ViewState } from '../../layout/view-state.ts';

// The host carries .years, so the stylesheet's parent/child relations stay intact
@Component({
  selector: 'app-year-bar',
  imports: [TranslatePipe],
  templateUrl: './year-bar.html',
})
export class YearBar {
  protected readonly vs = inject(ViewState);
  private readonly archive = inject(ArchiveStore);
  protected readonly loaded = this.archive.loaded;

  protected readonly years = computed(() =>
    [...new Set(this.archive.data().games.map(g => g.year))].sort((a, b) => b - a));
  protected readonly counts = computed(() =>
    yearCounts(this.archive.data().games, {
      year: this.vs.year(), tags: this.vs.tags(), status: this.vs.status(), rec: this.vs.rec(), q: this.vs.q(),
    }));
  protected readonly total = computed(() => [...this.counts().values()].reduce((a, b) => a + b, 0));
}
