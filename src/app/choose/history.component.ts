import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { thumbUrl } from '../core/rounds-core.ts';
import { HistoryEntry } from '../core/types.ts';
import { CoverComponent } from '../shared/cover.component.ts';
import { chooseDate } from './choose-text.ts';

// Rendered on the real `.choose-history` section
@Component({
  selector: 'section[app-history]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'choose-history' },
  imports: [CoverComponent],
  templateUrl: './history.component.html',
})
export class HistoryComponent {
  readonly list = input.required<HistoryEntry[]>();

  protected readonly rows = computed(() =>
    (this.list() || [])
      .filter(h => h.round)
      .map(({ round, winner }, i) => ({
        key: round.id ?? i,
        name: winner ? winner.name : '—',
        cover: winner ? thumbUrl(winner.cover_url) : null,
        meta: `${round.title || 'Без названия'} · ${chooseDate(round.spun_at || round.closed_at || round.opened_at)}`,
      })));
}
