import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, viewChild } from '@angular/core';
import { archiveMatch, searchAction, thumbUrl } from '../core/rounds-core.ts';
import { ArchiveService } from '../services/archive.service.ts';
import { CoverComponent } from '../shared/cover.component.ts';
import { chooseMeta } from './choose-text.ts';
import { ChooseData, ChooseStore } from './choose.store.ts';

// Rendered on the real `.choose-search` element
@Component({
  selector: 'div[app-game-search]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'choose-search' },
  imports: [CoverComponent],
  templateUrl: './game-search.component.html',
})
export class GameSearchComponent {
  readonly data = input.required<ChooseData>();

  protected readonly store = inject(ChooseStore);
  private readonly archive = inject(ArchiveService);
  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('q');

  protected readonly locked = computed(() => this.store.busy() || this.store.spinning());
  protected readonly active = computed(() => this.store.q().trim().length >= 2);

  protected readonly rows = computed(() => {
    const d = this.data();
    const ctx = {
      tallyIds: d.tally.map(t => Number(t.igdb_id)),
      rejectedIds: d.rejected.map(Number),
      myVote: d.myVote == null ? null : Number(d.myVote),
    };
    const games = this.archive.data().games;
    return (this.store.results() || []).map(g => {
      const a = searchAction(Number(g.igdb_id), ctx);
      return {
        g,
        a,
        cover: thumbUrl(g.cover_url),
        meta: chooseMeta(g),
        inArchive: archiveMatch(g.name, games),
        primary: a.kind === 'pick' || a.kind === 'support',
      };
    });
  });

  focus(): void {
    const el = this.input().nativeElement;
    el.focus();
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}
