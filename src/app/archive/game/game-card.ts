import { Component, computed, inject, input } from '@angular/core';
import { hasRec } from './game.ts';
import { TranslatePipe } from '@ngx-translate/core';
import { ArchiveEditor } from '../admin/archive-editor.ts';
import { initials, placeholderStyle } from '../../shared/cover-art.ts';
import { safeUrl } from '../../shared/safe-url.ts';
import { Game } from './game.ts';
import { Language } from '../../shared/language.ts';
import { ViewState } from '../../layout/view-state.ts';
import { StatusSwitch } from '../admin/status-switch.ts';

// The host is the .card grid item inside .grid
@Component({
  selector: 'app-game-card',
  host: { class: 'card', role: 'article', '(click)': 'open($event)' },
  imports: [TranslatePipe, StatusSwitch],
  templateUrl: './game-card.html',
})
export class GameCard {
  public readonly game = input.required<Game>();
  private readonly vs = inject(ViewState);
  private readonly language = inject(Language);
  protected readonly editor = inject(ArchiveEditor);

  protected readonly cover = computed(() => safeUrl(this.game().cover));
  protected readonly placeholder = computed(() => placeholderStyle(this.game().title));
  protected readonly ini = computed(() => initials(this.game().title));
  protected readonly rec = computed(() => hasRec(this.game()));
  protected readonly period = computed(() => this.language.period(this.game()));

  protected open(e: Event): void {
    if (!(e.target as Element).closest('a')) this.vs.modal.set({ kind: 'game', id: this.game().id });
  }
}
