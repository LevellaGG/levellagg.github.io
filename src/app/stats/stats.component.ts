import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { archiveStats } from '../core/archive-core.ts';
import { plural, STATUS } from '../core/text.ts';
import { ArchiveService } from '../services/archive.service.ts';
import { ViewStateService } from '../services/view-state.service.ts';

@Component({
  selector: 'section[app-stats]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stats.component.html',
})
export class StatsComponent {
  private readonly vs = inject(ViewStateService);
  private readonly archive = inject(ArchiveService);
  protected readonly loaded = this.archive.loaded;

  protected readonly STATUS = STATUS;
  protected readonly stColor: Record<string, string> = {
    completed: 'var(--green)', in_progress: 'var(--yellow)', dropped: 'var(--red)', planned: 'var(--dim)',
  };
  protected readonly s = computed(() => archiveStats(this.archive.data().games));
  protected readonly yearsWord = computed(() => plural(this.s().years.length, 'год', 'года', 'лет'));
  protected readonly bestWord = computed(() => {
    const b = this.s().bestYear;
    return b ? b.count + ' ' + plural(b.count, 'игра', 'игры', 'игр') : '';
  });
  protected readonly reversed = computed(() => [...this.s().byYear].reverse());

  protected goYear(y: number): void {
    this.vs.year.set(y);
    this.vs.setTab('archive');
    window.scrollTo({ top: 0 });
  }
}
