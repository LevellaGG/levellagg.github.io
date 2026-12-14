import { Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ArchiveEditor } from './archive-editor.ts';
import { DetailsForm } from './details-form.ts';
import { Game } from '../game/game.ts';
import { RecordingsEditor } from './recordings-editor.ts';
import { StatusSwitch } from './status-switch.ts';

// The admin block at the bottom of the game modal
@Component({
  selector: 'app-game-admin',
  host: { class: 'game-admin' },
  imports: [TranslatePipe, StatusSwitch, RecordingsEditor, DetailsForm],
  templateUrl: './game-admin.html',
})
export class GameAdmin {
  public readonly game = input.required<Game>();
  protected readonly editor = inject(ArchiveEditor);
}
