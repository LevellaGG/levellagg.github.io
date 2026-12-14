import { Component, inject, input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ArchiveEditor } from './archive-editor.ts';
import { Game } from '../game/game.ts';

// Adds, changes and removes the recording links of one game
@Component({
  selector: 'app-recordings-editor',
  host: { class: 'admin-section' },
  imports: [TranslatePipe],
  templateUrl: './recordings-editor.html',
})
export class RecordingsEditor {
  public readonly game = input.required<Game>();
  protected readonly editor = inject(ArchiveEditor);

  // the new recording
  protected readonly url = signal('');
  protected readonly label = signal('');

  // the recording being changed (its index) and its fields
  protected readonly editing = signal<number | null>(null);
  protected readonly editUrl = signal('');
  protected readonly editLabel = signal('');

  protected add(e: Event): void {
    e.preventDefault();
    if (!this.url().trim()) return;
    this.editor.addLink(this.game().id, this.url(), this.label()).subscribe(ok => {
      if (ok) {
        this.url.set('');
        this.label.set('');
      }
    });
  }

  protected startEdit(index: number): void {
    const link = this.game().links[index];
    this.editUrl.set(link.url);
    this.editLabel.set(link.label || '');
    this.editing.set(index);
  }

  protected cancelEdit(): void {
    this.editing.set(null);
  }

  protected saveEdit(e: Event, index: number): void {
    e.preventDefault();
    if (!this.editUrl().trim()) return;
    this.editor.setLink(this.game().id, index, this.editUrl(), this.editLabel()).subscribe(ok => {
      if (ok) this.editing.set(null);
    });
  }

  protected remove(index: number): void {
    this.editing.set(null);
    this.editor.removeLink(this.game().id, index).subscribe();
  }

  protected value(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }
}
