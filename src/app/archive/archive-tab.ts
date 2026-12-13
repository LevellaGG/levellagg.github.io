import { Component, computed, inject } from '@angular/core';
import { filterGames, groupByYear, numberingByYear } from './filters/archive-filter.ts';
import { TranslatePipe } from '@ngx-translate/core';
import { ArchiveStore } from './archive-store.ts';
import { Language } from '../shared/language.ts';
import { ViewState } from '../layout/view-state.ts';
import { FilterBar } from './filters/filter-bar.ts';
import { GameCard } from './game/game-card.ts';
import { GamesTable } from './game/games-table.ts';
import { YearBar } from './filters/year-bar.ts';

@Component({
  selector: 'section[app-archive]',
  imports: [TranslatePipe, YearBar, FilterBar, GameCard, GamesTable],
  template: `
    <div class="years" id="years" app-year-bar></div>
    <div class="filters" id="filters" app-filter-bar></div>
    <div class="result-info" id="resultInfo">{{ loaded() ? info() : '' }}</div>
    <div id="list">
      @if (!loaded()) {
        <!-- nothing until data.json arrives -->
      } @else if (!list().length) {
        <div class="empty"><b>{{ 'archive.emptyTitle' | translate }}</b>{{ 'archive.emptyHint' | translate }}</div>
      } @else {
        @for (s of sections(); track s.year) {
          <div class="year-section">
            <h2 class="year-title">{{ s.year }} <small>{{ 'archive.yearCount' | translate: s.count }}</small></h2>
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
export class ArchiveTab {
  protected readonly vs = inject(ViewState);
  private readonly archive = inject(ArchiveStore);
  private readonly language = inject(Language);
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
    this.list().length === this.total() ? '' : this.language.t('archive.found', { shown: this.list().length, total: this.total() }));
  protected readonly numbers = computed(() => numberingByYear(this.games()));

  protected readonly sections = computed(() =>
    groupByYear(this.list()).map(({ year, games }) => {
      const total = this.games().filter(g => g.year === year).length;
      return {
        year,
        games,
        count: { total, shown: games.length, filtered: games.length === total ? 'no' : 'yes' },
      };
    }));
}
