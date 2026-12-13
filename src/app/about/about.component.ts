import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ArchiveService } from '../services/archive.service.ts';

// The text is bound as plain text; `.about .panel` has white-space: pre-wrap
@Component({
  selector: 'app-about',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `<div class="panel" id="aboutText">{{ loaded() ? ('site.about' | translate) : '' }}</div>`,
})
export class AboutComponent {
  protected readonly loaded = inject(ArchiveService).loaded;
}
