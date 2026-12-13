import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { tagCounts } from '../core/archive-core.ts';
import { TranslatePipe } from '@ngx-translate/core';
import { STATUSES } from '../core/text.ts';
import { ArchiveService } from '../services/archive.service.ts';
import { ViewStateService } from '../services/view-state.service.ts';

// Rendered on the real `.filters` element (`.filters > *` rules apply to the chips directly)
@Component({
  selector: 'div[app-filter-bar]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @if (loaded()) {
    @if (tags().length) {
      <span class="label">{{ 'archive.tags' | translate }}</span>
      @for (t of tags(); track t.tag) {
        <button class="chip" [class.active]="vs.tags().has(t.tag)" (click)="vs.toggleTag(t.tag)">{{ t.tag }}</button>
      }
      <span class="sep"></span>
    }
    @for (s of statuses; track s) {
      <button class="chip" [class.active]="vs.status() === s" (click)="vs.toggleStatus(s)">{{ 'status.' + s | translate }}</button>
    }
    <span class="sep"></span>
    <button class="chip" [class.active]="vs.rec() === 'yes'" (click)="vs.toggleRec('yes')">{{ 'archive.hasRec' | translate }}</button>
    <button class="chip" [class.active]="vs.rec() === 'no'" (click)="vs.toggleRec('no')">{{ 'archive.noRec' | translate }}</button>
    <div class="view-toggle">
      <button [class.active]="vs.view() === 'cards'" [title]="'archive.viewCards' | translate" (click)="vs.setView('cards')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></svg>
      </button>
      <button [class.active]="vs.view() === 'list'" [title]="'archive.viewList' | translate" (click)="vs.setView('list')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="4" width="18" height="3" rx="1.5"/><rect x="3" y="10.5" width="18" height="3" rx="1.5"/><rect x="3" y="17" width="18" height="3" rx="1.5"/></svg>
      </button>
    </div>
    }`,
})
export class FilterBarComponent {
  protected readonly vs = inject(ViewStateService);
  private readonly archive = inject(ArchiveService);
  protected readonly loaded = this.archive.loaded;

  protected readonly statuses = STATUSES;
  protected readonly tags = computed(() => tagCounts(this.archive.data().games));
}
