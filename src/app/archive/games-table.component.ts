import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { hasRec } from '../core/archive-core.ts';
import { linkSource, periodText, safeUrl, STATUS } from '../core/text.ts';
import { Game } from '../core/types.ts';
import { ViewStateService } from '../services/view-state.service.ts';

// Rendered on the real `<table>` element
@Component({
  selector: 'table[app-games-table]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'table games-table' },
  template: `
    <thead><tr>
      <th>№</th><th>Когда</th><th>Игра</th><th>Теги</th><th>Статус</th><th>Записи</th>
    </tr></thead>
    <tbody>
      @for (g of games(); track g.id) {
        <tr (click)="open($event, g)">
          <td class="num">{{ numbers().get(g.id) }}</td>
          <td class="c-when" style="white-space:nowrap">{{ period(g) }}</td>
          <td class="c-title"><b>{{ g.title }}</b></td>
          <td class="c-tags">@for (t of g.tags; track $index) {<span class="tag">{{ t }}</span>{{ $last ? '' : ' ' }}}</td>
          <td class="c-status"><span class="status {{ g.status }}">{{ statusText(g) }}</span></td>
          <td class="links">
            @if (rec(g)) {
              @for (l of g.links; track $index) {
                <a [href]="url(l.url)" target="_blank" rel="noopener">{{ l.label || source(l.url) }}</a>
              }
            } @else {
              <span class="rec no">нет записи</span>
            }
          </td>
        </tr>
      }
    </tbody>`,
})
export class GamesTableComponent {
  readonly games = input.required<Game[]>();
  readonly numbers = input.required<Map<string, number>>();
  private readonly vs = inject(ViewStateService);

  protected readonly rec = hasRec;
  protected readonly period = periodText;
  protected readonly url = safeUrl;
  protected statusText(g: Game): string { return STATUS[g.status] || ''; }
  protected source(url: string): string { return linkSource(url).name; }

  protected open(e: Event, g: Game): void {
    if (!(e.target as Element).closest('a')) this.vs.modal.set({ kind: 'game', id: g.id });
  }
}
