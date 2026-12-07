import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { initials, placeholderStyle, safeUrl } from '../core/text.ts';

// <div class="{cls}"><img></div> or the placeholder with initials.
// The host is display: contents so the inner div is the grid item of .tally-card / .sr-row / .history-row.
@Component({
  selector: 'app-cover',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  template: `
    @if (src(); as u) {
      <div [class]="cls()"><img [src]="u" alt="" [attr.loading]="lazy() ? 'lazy' : null"></div>
    } @else {
      <div [class]="cls() + ' ph'" [attr.style]="ph()"><span>{{ ini() }}</span></div>
    }`,
})
export class CoverComponent {
  readonly url = input<string | null | undefined>();
  readonly title = input.required<string>();
  readonly cls = input.required<string>();
  readonly lazy = input(true);

  protected readonly src = computed(() => safeUrl(this.url()));
  protected readonly ph = computed(() => placeholderStyle(this.title()));
  protected readonly ini = computed(() => initials(this.title()));
}
