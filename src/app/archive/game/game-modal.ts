import { Component, computed, inject, input } from '@angular/core';
import { hasRec } from './game.ts';
import { TranslatePipe } from '@ngx-translate/core';
import { ArchiveEditor } from '../admin/archive-editor.ts';
import { GameAdmin } from '../admin/game-admin.ts';
import { initials, placeholderStyle } from '../../shared/cover-art.ts';
import { linkSource } from './game-text.ts';
import { safeUrl } from '../../shared/safe-url.ts';
import { Game } from './game.ts';
import { Language } from '../../shared/language.ts';
import { ViewState } from '../../layout/view-state.ts';

// The host is the .modal-bg backdrop, rendered by App inside #modalRoot
@Component({
  selector: 'app-game-modal',
  host: { class: 'modal-bg', '(click)': 'onBackdrop($event)' },
  imports: [TranslatePipe, GameAdmin],
  templateUrl: './game-modal.html',
})
export class GameModal {
  public readonly game = input.required<Game>();
  private readonly vs = inject(ViewState);
  private readonly language = inject(Language);
  protected readonly editor = inject(ArchiveEditor);

  protected readonly cover = computed(() => safeUrl(this.game().cover));
  protected readonly placeholder = computed(() => placeholderStyle(this.game().title));
  protected readonly ini = computed(() => initials(this.game().title));
  protected readonly when = computed(() => this.language.period(this.game()));
  protected readonly rec = computed(() => hasRec(this.game()));
  protected readonly links = computed(() =>
    (this.game().links || []).map(l => {
      const src = linkSource(l.url);
      const url = safeUrl(l.url);
      // a known platform shows its name; an unknown link shows its own label
      return { url, cls: src.cls, sourceKey: src.key, badge: src.cls ? '' : l.label, label: l.label, display: url.replace(/^https?:\/\//, '') };
    }));

  protected onBackdrop(e: Event): void {
    const t = e.target as Element;
    if (t === e.currentTarget || t.closest('.close-x')) this.vs.closeModal();
  }
}
