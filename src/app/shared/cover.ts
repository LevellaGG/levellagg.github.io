import { Component, computed, input } from '@angular/core';
import { initials, placeholderStyle } from './cover-art.ts';
import { safeUrl } from './safe-url.ts';

// <div class="{cls}"><img></div> or the placeholder with initials.
// The host is display: contents so the inner div is the grid item of .tally-card / .sr-row / .history-row.
@Component({
  selector: 'app-cover',
  host: { style: 'display: contents' },
  template: `
    @if (src(); as u) {
      <div [class]="cls()"><img [src]="u" alt="" [attr.loading]="lazy() ? 'lazy' : null"></div>
    } @else {
      <div [class]="cls() + ' ph'" [attr.style]="ph()"><span>{{ ini() }}</span></div>
    }`,
})
export class Cover {
  public readonly url = input<string | null | undefined>();
  public readonly title = input.required<string>();
  public readonly cls = input.required<string>();
  public readonly lazy = input(true);

  protected readonly src = computed(() => safeUrl(this.url()));
  protected readonly ph = computed(() => placeholderStyle(this.title()));
  protected readonly ini = computed(() => initials(this.title()));
}
