import { Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { archiveMatch, thumbUrl } from '../round/round-rules.ts';
import { stakeAction } from '../points/stake-rules.ts';
import { ArchiveStore } from '../../archive/archive-store.ts';
import { Cover } from '../../shared/cover.ts';
import { gameMeta } from '../voting-text.ts';
import { VotingData, VotingStore } from '../voting-store.ts';

// The host is the .voting-search block
@Component({
  selector: 'app-game-search',
  host: { class: 'voting-search' },
  imports: [TranslatePipe, Cover],
  templateUrl: './game-search.html',
})
export class GameSearch {
  public readonly data = input.required<VotingData>();

  protected readonly store = inject(VotingStore);
  private readonly archive = inject(ArchiveStore);

  protected readonly active = computed(() => this.store.q().trim().length >= 2);

  protected readonly rows = computed(() => {
    const d = this.data();
    const ctx = {
      rejectedIds: d.rejected.map(Number),
      myVote: d.myVote == null ? null : Number(d.myVote),
      chosen: this.store.chosen() ? Number(this.store.chosen()!.igdb_id) : null,
    };
    const games = this.archive.data().games;
    return (this.store.results() || []).map(g => {
      const a = stakeAction(Number(g.igdb_id), ctx);
      return {
        g,
        a,
        cover: thumbUrl(g.cover_url),
        meta: gameMeta(g),
        inArchive: archiveMatch(g.name, games),
        primary: a.kind === 'choose',
      };
    });
  });
}
