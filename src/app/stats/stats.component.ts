import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { archiveStats } from '../core/archive-core.ts';
import { TranslatePipe } from '@ngx-translate/core';
import { ArchiveService } from '../services/archive.service.ts';
import { ViewStateService } from '../services/view-state.service.ts';

@Component({
  selector: 'section[app-stats]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  templateUrl: './stats.component.html',
})
export class StatsComponent {
  private readonly vs = inject(ViewStateService);
  private readonly archive = inject(ArchiveService);
  protected readonly loaded = this.archive.loaded;

  protected readonly stColor: Record<string, string> = {
    completed: 'var(--green)', in_progress: 'var(--yellow)', dropped: 'var(--red)', planned: 'var(--dim)',
  };
  protected readonly s = computed(() => archiveStats(this.archive.data().games));
  protected readonly reversed = computed(() => [...this.s().byYear].reverse());

  protected goYear(y: number): void {
    this.vs.year.set(y);
    this.vs.setTab('archive');
    window.scrollTo({ top: 0 });
  }
}
