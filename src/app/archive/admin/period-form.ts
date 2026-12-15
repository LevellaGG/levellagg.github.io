import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ArchiveEditor } from './archive-editor.ts';
import { Game } from '../game/game.ts';
import { hasEnd, parsePeriod, PeriodInput, periodFromGame, yearOptions } from './period-input.ts';

// When the game was played: start month and year (the year the archive lists it under), and the end for a
// completed or dropped game
@Component({
  selector: 'app-period-form',
  host: { class: 'admin-section' },
  imports: [TranslatePipe],
  templateUrl: './period-form.html',
})
export class PeriodForm {
  public readonly game = input.required<Game>();
  protected readonly editor = inject(ArchiveEditor);

  protected readonly months = Array.from({ length: 12 }, (_, i) => i + 1);
  protected readonly years = computed(() => yearOptions(new Date().getFullYear(), this.game()));
  protected readonly ended = computed(() => hasEnd(this.game().status));
  // what the admin picked; starts over from the game whenever the game changes (another game, or a save)
  protected readonly form = linkedSignal<PeriodInput>(() => periodFromGame(this.game()));

  protected set(field: keyof PeriodInput, e: Event): void {
    const value = (e.target as HTMLSelectElement).value;
    this.form.update(f => ({ ...f, [field]: value }));
  }

  protected save(e: Event): void {
    e.preventDefault();
    const game = this.game();
    const period = parsePeriod(this.form(), game.status);
    if (period === 'period') {
      this.editor.fail('archive.admin.bad.period');
      return;
    }
    this.editor.setPeriod(game.id, period).subscribe();
  }
}
