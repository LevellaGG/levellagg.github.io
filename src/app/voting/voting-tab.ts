import { Component, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { Auth } from '../auth/auth.ts';
import { AdminPanel } from './round/admin-panel.ts';
import { ROUND_CHIP } from './voting-text.ts';
import { VotingStore } from './voting-store.ts';
import { GameSearch } from './ballot/game-search.ts';
import { MyPick } from './ballot/my-pick.ts';
import { Tally } from './ballot/tally.ts';
import { Wheel } from './wheel/wheel.ts';

// The voting tab; the host takes no box, so .voting is the flex child of the <section> in app.html
@Component({
  selector: 'app-voting',
  host: { style: 'display: contents' },
  imports: [TranslatePipe, AdminPanel, MyPick, GameSearch, Tally, Wheel],
  templateUrl: './voting-tab.html',
})
export class VotingTab {
  protected readonly store = inject(VotingStore);
  private readonly search = viewChild(GameSearch);

  protected readonly ROUND_CHIP = ROUND_CHIP;
  // the wheel and the tally sit side by side (shared with App's fit-screen class)
  protected readonly stage = this.store.stageShown;

  public constructor() {
    if (!this.store.available) return;
    // authChanges$ replays the current session on subscribe, so this also is the initial load
    // (no separate reload() on init, which would only be cancelled by this one)
    inject(Auth)
      .authChanges$.pipe(takeUntilDestroyed())
      .subscribe(() => this.store.reload());
  }

  protected focusSearch(): void {
    this.search()?.focus();
  }
}
