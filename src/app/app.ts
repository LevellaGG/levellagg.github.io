import { Component, computed, DestroyRef, ElementRef, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, fromEvent } from 'rxjs';
import { AboutTab } from './about/about-tab.ts';
import { ArchiveTab } from './archive/archive-tab.ts';
import { GameModal } from './archive/game/game-modal.ts';
import { VotingStore } from './voting/voting-store.ts';
import { WinnerModal } from './voting/wheel/winner-modal.ts';
import { RulesModal } from './voting/rules-modal.ts';
import { VotingTab } from './voting/voting-tab.ts';
import { StatsTab } from './archive/stats/stats-tab.ts';
import { AuthBox } from './auth/auth-box.ts';
import { LangSwitch } from './shared/lang-switch.ts';
import { hasRec } from './archive/game/game.ts';
import { ArchiveStore } from './archive/archive-store.ts';
import { Auth } from './auth/auth.ts';
import { Language } from './shared/language.ts';
import { Tab, ViewState } from './layout/view-state.ts';
import { applyTheme } from './layout/theme.ts';

@Component({
  selector: 'app-root',
  host: { '[class.fit-screen]': 'fitScreen()' },
  imports: [TranslatePipe, AboutTab, AuthBox, LangSwitch, ArchiveTab, VotingTab, StatsTab, GameModal, WinnerModal, RulesModal],
  templateUrl: './app.html',
})
export class App {
  protected readonly viewState = inject(ViewState);
  private readonly archive = inject(ArchiveStore);
  protected readonly loaded = this.archive.loaded;
  private readonly voting = inject(VotingStore);
  // Injected so that it is constructed at startup (login error cleanup, session tracking)
  private readonly _auth = inject(Auth);
  private readonly searchInput = viewChild.required<ElementRef<HTMLInputElement>>('search');

  private readonly language = inject(Language);

  protected readonly tabs: { id: Tab; key: string }[] = [
    { id: 'archive', key: 'nav.archive' },
    { id: 'vote', key: 'nav.vote' },
    { id: 'stats', key: 'nav.stats' },
    { id: 'about', key: 'nav.about' },
  ];
  protected readonly tab = this.viewState.tab;
  // On the wheel tab, the page fits the window height (see the fit-screen rules in styles.scss)
  protected readonly fitScreen = computed(() => this.tab() === 'vote' && this.voting.stageShown());

  // The game shown in the modal (nothing is rendered when the id is unknown)
  protected readonly modalGame = computed(() => {
    const m = this.viewState.modal();
    return m?.kind === 'game' ? this.archive.data().games.find(g => g.id === m.id) : undefined;
  });

  protected readonly rulesShown = computed(() => this.viewState.modal()?.kind === 'rules');

  protected readonly modalWinner = computed(() => {
    const m = this.viewState.modal();
    return m?.kind === 'winner' ? m : undefined;
  });

  protected readonly heroStats = computed(() => {
    const games = this.archive.data().games;
    return {
      games: games.length,
      years: new Set(games.map(g => g.year)).size,
      rec: games.filter(hasRec).length,
    };
  });

  protected readonly updatedText = computed(() => {
    const last = this.archive.lastUpdated();
    if (!last) return '';
    const date = new Date(last).toLocaleDateString(this.language.locale(), { day: 'numeric', month: 'long', year: 'numeric' });
    return this.language.t('footer.updated', { date });
  });

  public constructor() {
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
        if (e.key === 'Escape' && !this.voting.winnerSaving()) this.viewState.closeModal();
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
