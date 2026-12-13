import { Component, computed, ElementRef, inject, input, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { archiveMatch, searchAction, thumbUrl } from '../round/round-rules.ts';
import { ArchiveStore } from '../../archive/archive-store.ts';
import { Cover } from '../../shared/cover.ts';
import { gameMeta } from '../voting-text.ts';
import { VotingData, VotingStore } from '../voting-store.ts';

// Rendered on the real `.voting-search` element
@Component({
  selector: 'div[app-game-search]',
  host: { class: 'voting-search' },
  imports: [TranslatePipe, Cover],
  templateUrl: './game-search.html',
})
export class GameSearch {
  public readonly data = input.required<VotingData>();

  protected readonly store = inject(VotingStore);
  private readonly archive = inject(ArchiveStore);
  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('q');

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
        meta: gameMeta(g),
        inArchive: archiveMatch(g.name, games),
        primary: a.kind === 'pick' || a.kind === 'support',
      };
    });
  });

  public focus(): void {
    const el = this.input().nativeElement;
    el.focus();
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}
