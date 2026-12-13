import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { hasRec } from '../core/archive-core.ts';
import { TranslatePipe } from '@ngx-translate/core';
import { linkSource, safeUrl } from '../core/text.ts';
import { Game } from '../core/types.ts';
import { LanguageService } from '../services/language.service.ts';
import { ViewStateService } from '../services/view-state.service.ts';

// Rendered on the real `<table>` element
@Component({
  selector: 'table[app-games-table]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'table games-table' },
  imports: [TranslatePipe],
  template: `
    <thead><tr>
      <th>{{ 'archive.table.num' | translate }}</th><th>{{ 'archive.table.when' | translate }}</th><th>{{ 'archive.table.game' | translate }}</th>
      <th>{{ 'archive.table.tags' | translate }}</th><th>{{ 'archive.table.status' | translate }}</th><th>{{ 'archive.table.recs' | translate }}</th>
    </tr></thead>
    <tbody>
      @for (g of games(); track g.id) {
        <tr (click)="open($event, g)">
          <td class="num">{{ numbers().get(g.id) }}</td>
          <td class="c-when" style="white-space:nowrap">{{ period(g) }}</td>
          <td class="c-title"><b>{{ g.title }}</b></td>
          <td class="c-tags">@for (t of g.tags; track $index) {<span class="tag">{{ t }}</span>{{ $last ? '' : ' ' }}}</td>
          <td class="c-status"><span class="status {{ g.status }}">{{ 'status.' + g.status | translate }}</span></td>
          <td class="links">
            @if (rec(g)) {
              @for (l of g.links; track $index) {
                <a [href]="url(l.url)" target="_blank" rel="noopener">{{ l.label || (source(l.url) | translate) }}</a>
              }
            } @else {
              <span class="rec no">{{ 'archive.noRecShort' | translate }}</span>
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
  private readonly language = inject(LanguageService);

  protected readonly rec = hasRec;
  protected readonly url = safeUrl;
  protected period(g: Game): string { return this.language.period(g); }
  protected source(url: string): string { return linkSource(url).key; }

  protected open(e: Event, g: Game): void {
    if (!(e.target as Element).closest('a')) this.vs.modal.set({ kind: 'game', id: g.id });
  }
}
