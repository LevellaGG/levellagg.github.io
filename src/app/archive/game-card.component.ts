import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { hasRec } from '../core/archive-core.ts';
import { initials, periodText, placeholderStyle, safeUrl, STATUS } from '../core/text.ts';
import { Game } from '../core/types.ts';
import { ViewStateService } from '../services/view-state.service.ts';

// Rendered on the real `.card` element inside `.grid`
@Component({
  selector: 'article[app-game-card]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'card', '(click)': 'open($event)' },
  template: `
    <div class="cover" [attr.style]="cover() ? null : placeholder()">
      @if (cover(); as u) {
        <img [src]="u" alt="" loading="lazy">
      } @else {
        <div class="ph">{{ ini() }}</div>
      }
      <div class="badges">
        <span class="status {{ game().status }}">{{ statusText() }}</span>
        <span class="rec {{ rec() ? 'yes' : 'no' }}">{{ rec() ? '▶ ' + game().links.length : 'нет записи' }}</span>
      </div>
    </div>
    <div class="card-body">
      <h3 class="card-title">{{ game().title }}</h3>
      <div class="card-period"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><rect x="3" y="5" width="18" height="16"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>{{ period() }}</div>
      <div class="card-meta">
        @for (t of game().tags; track $index) {
          <span class="tag">{{ t }}</span>
        }
        @if (game().rating != null) {
          <span class="stars" title="Оценка">★ {{ game().rating }}/10</span>
        }
      </div>
    </div>`,
})
export class GameCardComponent {
  readonly game = input.required<Game>();
  private readonly vs = inject(ViewStateService);

  protected readonly cover = computed(() => safeUrl(this.game().cover));
  protected readonly placeholder = computed(() => placeholderStyle(this.game().title));
  protected readonly ini = computed(() => initials(this.game().title));
  protected readonly statusText = computed(() => STATUS[this.game().status] || '');
  protected readonly rec = computed(() => hasRec(this.game()));
  protected readonly period = computed(() => periodText(this.game()));

  protected open(e: Event): void {
    if (!(e.target as Element).closest('a')) this.vs.modal.set({ kind: 'game', id: this.game().id });
  }
}
