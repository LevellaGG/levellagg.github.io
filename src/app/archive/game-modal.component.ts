import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { hasRec } from '../core/archive-core.ts';
import { initials, linkSource, periodText, placeholderStyle, safeUrl, STATUS } from '../core/text.ts';
import { Game } from '../core/types.ts';
import { ViewStateService } from '../services/view-state.service.ts';

// Rendered by the shell on the `.modal-bg` backdrop element inside #modalRoot
@Component({
  selector: 'div[app-game-modal]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'modal-bg', '(click)': 'onBackdrop($event)' },
  template: `
    <div class="modal" role="dialog" aria-modal="true">
      <div class="cover" [attr.style]="cover() ? null : placeholder()">
        @if (cover(); as u) {
          <img [src]="u" alt="" loading="lazy">
        } @else {
          <div class="ph">{{ ini() }}</div>
        }
        <button class="close-x" aria-label="Закрыть">✕</button></div>
      <div class="modal-body">
        <h2>{{ game().title }}</h2>
        @if (game().altTitles) {
          <p class="alt">{{ game().altTitles }}</p>
        }
        <div class="row">
          <span class="tag" style="background:rgba(79,216,232,.12);color:var(--cyan)">{{ when() }}</span>
          <span class="status {{ game().status }}" style="background:var(--bg-2)">{{ statusText() }}</span>
          @for (t of game().tags; track $index) {
            <span class="tag">{{ t }}</span>
          }
          @if (game().rating != null) {
            <span class="stars">★ {{ game().rating }} / 10</span>
          }
        </div>
        @if (game().notes) {
          <p class="notes">{{ game().notes }}</p>
        }
        <h3>Записи прохождения</h3>
        @if (rec()) {
          <div class="link-list">
            @for (l of links(); track $index) {
              <a class="link-btn" [href]="l.url" target="_blank" rel="noopener">
                <span class="src {{ l.cls }}">{{ l.name }}</span>
                <span>{{ l.label }}</span>
                <span class="url">{{ l.display }}</span></a>
            }
          </div>
        } @else {
          <div class="no-rec">Записи этого прохождения нет.</div>
        }
      </div>
    </div>`,
})
export class GameModalComponent {
  readonly game = input.required<Game>();
  private readonly vs = inject(ViewStateService);

  protected readonly cover = computed(() => safeUrl(this.game().cover));
  protected readonly placeholder = computed(() => placeholderStyle(this.game().title));
  protected readonly ini = computed(() => initials(this.game().title));
  protected readonly when = computed(() => periodText(this.game()));
  protected readonly statusText = computed(() => STATUS[this.game().status] || '');
  protected readonly rec = computed(() => hasRec(this.game()));
  protected readonly links = computed(() =>
    (this.game().links || []).map(l => {
      const src = linkSource(l.url, l.label);
      const url = safeUrl(l.url);
      return { url, cls: src.cls, name: src.name, label: l.label || 'Смотреть', display: url.replace(/^https?:\/\//, '') };
    }));

  protected onBackdrop(e: Event): void {
    const t = e.target as Element;
    if (t === e.currentTarget || t.closest('.close-x')) this.vs.closeModal();
  }
}
