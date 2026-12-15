import { Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ArchiveEditor } from './archive-editor.ts';
import { DetailsForm } from './details-form.ts';
import { PeriodForm } from './period-form.ts';
import { Game } from '../game/game.ts';
import { RecordingsEditor } from './recordings-editor.ts';
import { Language } from '../../shared/language.ts';
import { StatusSwitch } from './status-switch.ts';
import { ViewState } from '../../layout/view-state.ts';

// The admin block at the bottom of the game modal
@Component({
  selector: 'app-game-admin',
  host: { class: 'game-admin' },
  imports: [TranslatePipe, StatusSwitch, PeriodForm, RecordingsEditor, DetailsForm],
  templateUrl: './game-admin.html',
})
export class GameAdmin {
  public readonly game = input.required<Game>();
  protected readonly editor = inject(ArchiveEditor);
  private readonly language = inject(Language);
  private readonly vs = inject(ViewState);

  // asks first: a deleted game cannot be brought back
  protected remove(): void {
    const game = this.game();
    if (!confirm(this.language.t('archive.admin.deleteConfirm', { title: game.title }))) return;
    this.editor.deleteGame(game.id).subscribe(ok => {
      if (ok) this.vs.closeModal();
    });
  }
}
