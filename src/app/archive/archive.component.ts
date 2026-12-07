import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { filterGames, groupByYear, numberingByYear } from '../core/archive-core.ts';
import { plural } from '../core/text.ts';
import { ArchiveService } from '../services/archive.service.ts';
import { ViewStateService } from '../services/view-state.service.ts';
import { FilterBarComponent } from './filter-bar.component.ts';
import { GameCardComponent } from './game-card.component.ts';
import { GamesTableComponent } from './games-table.component.ts';
import { YearBarComponent } from './year-bar.component.ts';

@Component({
  selector: 'section[app-archive]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [YearBarComponent, FilterBarComponent, GameCardComponent, GamesTableComponent],
  template: `
    <div class="years" id="years" app-year-bar></div>
    <div class="filters" id="filters" app-filter-bar></div>
    <div class="result-info" id="resultInfo">{{ loaded() ? info() : '' }}</div>
    <div id="list">
      @if (!loaded()) {
        <!-- nothing until data.json arrives -->
      } @else if (!list().length) {
        <div class="empty"><b>Ничего не нашлось</b>Попробуй изменить поиск или фильтры</div>
      } @else {
        @for (s of sections(); track s.year) {
          <div class="year-section">
            <h2 class="year-title">{{ s.year }} <small>{{ s.prefix }}{{ s.total }} {{ s.word }}</small></h2>
            @if (vs.view() === 'list') {
              <table app-games-table [games]="s.games" [numbers]="numbers()"></table>
            } @else {
              <div class="grid">
                @for (g of s.games; track g.id) {
                  <article app-game-card [game]="g"></article>
                }
              </div>
            }
          </div>
        }
      }
    </div>`,
})
export class ArchiveComponent {
  protected readonly vs = inject(ViewStateService);
  private readonly archive = inject(ArchiveService);
  protected readonly loaded = this.archive.loaded;

  private readonly games = computed(() => this.archive.data().games);
  protected readonly list = computed(() =>
    filterGames(this.games(), {
      year: this.vs.year(), tags: this.vs.tags(), status: this.vs.status(), rec: this.vs.rec(), q: this.vs.q(),
    }));
  private readonly total = computed(() => {
    const y = this.vs.year();
    return this.games().filter(g => y === 'all' || g.year === y).length;
  });
  protected readonly info = computed(() =>
    this.list().length === this.total() ? '' : `Найдено: ${this.list().length} из ${this.total()}`);
  protected readonly numbers = computed(() => numberingByYear(this.games()));

  protected readonly sections = computed(() =>
    groupByYear(this.list()).map(({ year, games }) => {
      const total = this.games().filter(g => g.year === year).length;
      return {
        year,
        games,
        prefix: games.length === total ? '' : games.length + ' из ',
        total,
        word: plural(total, 'игра', 'игры', 'игр'),
      };
    }));
}
