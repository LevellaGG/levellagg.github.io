import { Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ArchiveStore } from '../archive/archive-store.ts';

// The text is bound as plain text; `.about .panel` has white-space: pre-wrap
@Component({
  selector: 'app-about',
  imports: [TranslatePipe],
  template: `<div class="panel" id="aboutText">{{ loaded() ? ('site.about' | translate) : '' }}</div>`,
})
export class AboutTab {
  protected readonly loaded = inject(ArchiveStore).loaded;
}
