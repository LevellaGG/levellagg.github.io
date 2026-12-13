import { Component, inject, input } from '@angular/core';
import { hasRec } from './game.ts';
import { TranslatePipe } from '@ngx-translate/core';
import { linkSource } from './game-text.ts';
import { safeUrl } from '../../shared/safe-url.ts';
import { Game } from './game.ts';
import { Language } from '../../shared/language.ts';
import { ViewState } from '../../layout/view-state.ts';

// The <table> is in the template; the host takes no box
@Component({
  selector: 'app-games-table',
  host: { style: 'display: contents' },
  imports: [TranslatePipe],
  templateUrl: './games-table.html',
})
export class GamesTable {
  public readonly games = input.required<Game[]>();
  public readonly numbers = input.required<Map<string, number>>();
  private readonly vs = inject(ViewState);
  private readonly language = inject(Language);

  protected readonly rec = hasRec;
  protected readonly url = safeUrl;
  protected period(g: Game): string { return this.language.period(g); }
  protected source(url: string): string { return linkSource(url).key; }

  protected open(e: Event, g: Game): void {
    if (!(e.target as Element).closest('a')) this.vs.modal.set({ kind: 'game', id: g.id });
  }
}
