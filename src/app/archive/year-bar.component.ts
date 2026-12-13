import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { yearCounts } from '../core/archive-core.ts';
import { ArchiveService } from '../services/archive.service.ts';
import { ViewStateService } from '../services/view-state.service.ts';

// Rendered on the real `.years` element so the stylesheet's parent/child relations stay intact
@Component({
  selector: 'div[app-year-bar]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @if (loaded()) {
    <button class="year-btn" [class.active]="vs.year() === 'all'" (click)="vs.year.set('all')">{{ 'archive.all' | translate }} <small>{{ total() }}</small></button>
    @for (y of years(); track y) {
      <button class="year-btn" [class.active]="vs.year() === y" (click)="vs.year.set(y)">{{ y }} <small>{{ counts().get(y) || 0 }}</small></button>
    }
    }`,
})
export class YearBarComponent {
  protected readonly vs = inject(ViewStateService);
  private readonly archive = inject(ArchiveService);
  protected readonly loaded = this.archive.loaded;

  protected readonly years = computed(() =>
    [...new Set(this.archive.data().games.map(g => g.year))].sort((a, b) => b - a));
  protected readonly counts = computed(() =>
    yearCounts(this.archive.data().games, {
      year: this.vs.year(), tags: this.vs.tags(), status: this.vs.status(), rec: this.vs.rec(), q: this.vs.q(),
    }));
  protected readonly total = computed(() => [...this.counts().values()].reduce((a, b) => a + b, 0));
}
