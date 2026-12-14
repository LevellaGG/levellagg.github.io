import { Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ArchiveEditor } from './archive-editor.ts';
import { Game, GameStatus, STATUSES } from '../game/game.ts';

// The admin's status picker; clicks stay inside it so a card does not open its modal
@Component({
  selector: 'app-status-switch',
  host: { class: 'status-switch', '(click)': '$event.stopPropagation()' },
  imports: [TranslatePipe],
  template: `
    <select [attr.aria-label]="'archive.admin.status' | translate" [disabled]="editor.locked()" (change)="set($event)">
      @for (s of statuses; track s) {
        <option [value]="s" [selected]="s === game().status">{{ 'status.' + s | translate }}</option>
      }
    </select>
  `,
})
export class StatusSwitch {
  public readonly game = input.required<Game>();
  protected readonly editor = inject(ArchiveEditor);
  protected readonly statuses = STATUSES;

  protected set(e: Event): void {
    const select = e.target as HTMLSelectElement;
    const game = this.game();
    this.editor.setStatus(game.id, select.value as GameStatus).subscribe(ok => {
      // a failed change puts the old status back in the picker
      if (!ok) select.value = game.status;
    });
  }
}
