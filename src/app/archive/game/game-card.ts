import { Component, computed, inject, input } from '@angular/core';
import { hasRec } from './game.ts';
import { TranslatePipe } from '@ngx-translate/core';
import { initials, placeholderStyle } from '../../shared/cover-art.ts';
import { safeUrl } from '../../shared/safe-url.ts';
import { Game } from './game.ts';
import { Language } from '../../shared/language.ts';
import { ViewState } from '../../layout/view-state.ts';

// Rendered on the real `.card` element inside `.grid`
@Component({
  selector: 'article[app-game-card]',
  host: { class: 'card', '(click)': 'open($event)' },
  imports: [TranslatePipe],
  template: `
    <div class="cover" [attr.style]="cover() ? null : placeholder()">
      @if (cover(); as u) {
        <img [src]="u" alt="" loading="lazy">
      } @else {
        <div class="ph">{{ ini() }}</div>
      }
      <div class="badges">
        <span class="status {{ game().status }}">{{ 'status.' + game().status | translate }}</span>
        <span class="rec {{ rec() ? 'yes' : 'no' }}">{{ rec() ? '▶ ' + game().links.length : ('archive.noRecShort' | translate) }}</span>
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
          <span class="stars" [title]="'archive.rating' | translate">★ {{ game().rating }}/10</span>
        }
      </div>
    </div>`,
})
export class GameCard {
  public readonly game = input.required<Game>();
  private readonly vs = inject(ViewState);
  private readonly language = inject(Language);

  protected readonly cover = computed(() => safeUrl(this.game().cover));
  protected readonly placeholder = computed(() => placeholderStyle(this.game().title));
  protected readonly ini = computed(() => initials(this.game().title));
  protected readonly rec = computed(() => hasRec(this.game()));
  protected readonly period = computed(() => this.language.period(this.game()));

  protected open(e: Event): void {
    if (!(e.target as Element).closest('a')) this.vs.modal.set({ kind: 'game', id: this.game().id });
  }
}
