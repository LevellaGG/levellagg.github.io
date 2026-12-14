import { Component, inject, input, linkedSignal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ArchiveEditor } from './archive-editor.ts';
import { DetailsInput, detailsFromGame, parseDetails } from './details-input.ts';
import { Game } from '../game/game.ts';

// Tags, rating, deaths, reloads and the review of one game; every field may stay empty
@Component({
  selector: 'app-details-form',
  host: { class: 'admin-section' },
  imports: [TranslatePipe],
  templateUrl: './details-form.html',
})
export class DetailsForm {
  public readonly game = input.required<Game>();
  protected readonly editor = inject(ArchiveEditor);

  // what the admin typed; starts over from the game whenever the game changes (another game, or a save)
  protected readonly form = linkedSignal<DetailsInput>(() => detailsFromGame(this.game()));

  protected set(field: keyof DetailsInput, e: Event): void {
    const value = (e.target as HTMLInputElement | HTMLTextAreaElement).value;
    this.form.update(f => ({ ...f, [field]: value }));
  }

  protected save(e: Event): void {
    e.preventDefault();
    const details = parseDetails(this.form());
    if (typeof details === 'string') {
      this.editor.fail('archive.admin.bad.' + details);
      return;
    }
    this.editor.setDetails(this.game().id, details).subscribe();
  }
}
