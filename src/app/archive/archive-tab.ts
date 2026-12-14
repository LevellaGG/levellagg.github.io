import { Component, computed, inject } from '@angular/core';
import { filterGames, groupByYear, numberingByYear } from './filters/archive-filter.ts';
import { TranslatePipe } from '@ngx-translate/core';
import { ArchiveStore } from './archive-store.ts';
import { ArchiveEditor } from './admin/archive-editor.ts';
import { Language } from '../shared/language.ts';
import { ViewState } from '../layout/view-state.ts';
import { FilterBar } from './filters/filter-bar.ts';
import { GameCard } from './game/game-card.ts';
import { GamesTable } from './game/games-table.ts';
import { YearBar } from './filters/year-bar.ts';
import { AddGame } from './admin/add-game.ts';

@Component({
  selector: 'app-archive',
  // the host takes no box: its content is laid out by the <section> in app.html
  host: { style: 'display: contents' },
  imports: [TranslatePipe, YearBar, FilterBar, GameCard, GamesTable, AddGame],
  templateUrl: './archive-tab.html',
})
export class ArchiveTab {
  protected readonly vs = inject(ViewState);
  protected readonly editor = inject(ArchiveEditor);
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
