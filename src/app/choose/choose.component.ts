import { ChangeDetectionStrategy, Component, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../services/auth.service.ts';
import { AdminPanelComponent } from './admin-panel.component.ts';
import { CHOOSE_CHIP } from './choose-text.ts';
import { ChooseStore } from './choose.store.ts';
import { GameSearchComponent } from './game-search.component.ts';
import { HistoryComponent } from './history.component.ts';
import { MyPickComponent } from './my-pick.component.ts';
import { TallyComponent } from './tally.component.ts';
import { WheelComponent } from './wheel.component.ts';

// The "Выбор игры" tab, rendered on the real #view-choose section
@Component({
  selector: 'section[app-choose]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AdminPanelComponent, MyPickComponent, GameSearchComponent, TallyComponent, HistoryComponent, WheelComponent],
  templateUrl: './choose.component.html',
})
export class ChooseComponent {
  protected readonly store = inject(ChooseStore);
  private readonly search = viewChild(GameSearchComponent);

  protected readonly CHOOSE_CHIP = CHOOSE_CHIP;
  // the wheel, tally and history sit side by side (shared with AppComponent's fit-screen class)
  protected readonly stage = this.store.stageShown;

  constructor() {
    if (!this.store.available) return;
    // authChanges$ replays the current session on subscribe, so this also is the initial load
    // (no separate reload() on init, which would only be cancelled by this one)
    inject(AuthService)
      .authChanges$.pipe(takeUntilDestroyed())
      .subscribe(() => this.store.reload());
  }

  protected focusSearch(): void {
    this.search()?.focus();
  }
}
