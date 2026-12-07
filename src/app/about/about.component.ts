import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ArchiveService } from '../services/archive.service.ts';

// The text is bound as plain text; `.about .panel` has white-space: pre-wrap
@Component({
  selector: 'app-about',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="panel" id="aboutText">{{ text() }}</div>`,
})
export class AboutComponent {
  private readonly archive = inject(ArchiveService);
  protected readonly text = computed(() =>
    this.archive.loaded()
      ? this.archive.data().settings.about || 'Здесь пока пусто — заполни раздел «О проекте» в админке.'
      : '',
  );
}
