import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, fromEvent } from 'rxjs';
import { AboutComponent } from '../about/about.component.ts';
import { ArchiveComponent } from '../archive/archive.component.ts';
import { GameModalComponent } from '../archive/game-modal.component.ts';
import { ChooseStore } from '../choose/choose.store.ts';
import { WinnerModalComponent } from '../choose/winner-modal.component.ts';
import { ChooseComponent } from '../choose/choose.component.ts';
import { StatsComponent } from '../stats/stats.component.ts';
import { AuthBoxComponent } from '../auth-box/auth-box.component.ts';
import { LangSwitchComponent } from './lang-switch.component.ts';
import { hasRec } from '../core/archive-core.ts';
import { plural } from '../core/text.ts';
import { ArchiveService } from '../services/archive.service.ts';
import { AuthService } from '../services/auth.service.ts';
import { Tab, ViewStateService } from '../services/view-state.service.ts';
import { applyTheme } from '../shared/theme.ts';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.fit-screen]': 'fitScreen()' },
  imports: [AboutComponent, AuthBoxComponent, LangSwitchComponent, ArchiveComponent, ChooseComponent, StatsComponent, GameModalComponent, WinnerModalComponent],
  templateUrl: './app.component.html',
})
export class AppComponent {
  protected readonly viewState = inject(ViewStateService);
  private readonly archive = inject(ArchiveService);
  protected readonly loaded = this.archive.loaded;
  private readonly choose = inject(ChooseStore);
  // Injected so that it is constructed at startup (login error cleanup, session tracking)
  private readonly _auth = inject(AuthService);
  private readonly searchInput = viewChild.required<ElementRef<HTMLInputElement>>('search');

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'archive', label: 'Игры' },
    { id: 'vote', label: 'Выбор игры' },
    { id: 'stats', label: 'Статистика' },
    { id: 'about', label: 'О проекте' },
  ];
  protected readonly tab = this.viewState.tab;
  // On the wheel tab, the page fits the window height (see the fit-screen rules in styles.scss)
  protected readonly fitScreen = computed(() => this.tab() === 'vote' && this.choose.stageShown());

  // The game shown in the modal (nothing is rendered when the id is unknown)
  protected readonly modalGame = computed(() => {
    const m = this.viewState.modal();
    return m?.kind === 'game' ? this.archive.data().games.find(g => g.id === m.id) : undefined;
  });

  protected readonly modalWinner = computed(() => {
    const m = this.viewState.modal();
    return m?.kind === 'winner' ? m : undefined;
  });

  protected readonly title = computed(() => this.archive.data().settings.siteTitle || 'Архив прохождений');
  protected readonly subtitle = computed(() => this.archive.data().settings.subtitle || '');

  protected readonly heroStats = computed(() => {
    const games = this.archive.data().games;
    const years = new Set(games.map(g => g.year)).size;
    return {
      games: games.length,
      years,
      yearsWord: plural(years, 'год', 'года', 'лет'),
      rec: games.filter(hasRec).length,
    };
  });

  protected readonly updatedText = computed(() => {
    const last = this.archive.lastUpdated();
    return last
      ? 'Обновлено ' + new Date(last).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
      : '';
  });

  constructor() {
    const destroyRef = inject(DestroyRef);

    this.archive
      .load()
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe({
        next: d => {
          applyTheme(d.settings.theme);
        },
        error: e => console.error(e),
      });

    fromEvent<KeyboardEvent>(document, 'keydown')
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe(e => {
        // a winner modal that is saving the result stays open
        if (e.key === 'Escape' && !this.choose.winnerSaving()) this.viewState.closeModal();
      });

    fromEvent<KeyboardEvent>(document, 'keydown')
      .pipe(
        filter(e => e.key === '/' && document.activeElement?.tagName !== 'INPUT'),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(e => {
        e.preventDefault();
        this.searchInput().nativeElement.focus();
      });
  }

  // Typing in the search box while on another tab switches to the games tab
  protected onSearch(value: string): void {
    this.viewState.q.set(value);
    this.viewState.setTab('archive');
  }
}
