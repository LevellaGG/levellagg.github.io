import { Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { archiveMatch } from '../round/round-rules.ts';
import { sliceAlpha } from '../wheel/wheel-math.ts';
import { ArchiveStore } from '../../archive/archive-store.ts';
import { Cover } from '../../shared/cover.ts';
import { gameMeta } from '../voting-text.ts';
import { VotingData, VotingStore } from '../voting-store.ts';

// The "games in this round" heading + .tally grid; the host is display: contents so both sit directly in .voting
@Component({
  selector: 'app-tally',
  host: { style: 'display: contents' },
  imports: [TranslatePipe, Cover],
  templateUrl: './tally.html',
})
export class Tally {
  public readonly data = input.required<VotingData>();

  protected readonly store = inject(VotingStore);
  private readonly archive = inject(ArchiveStore);

  // the "nobody proposed anything" note is only for open rounds (closed/done show the wheel's note)
  protected readonly wheelShown = computed(() => this.data().st === 'closed' || this.data().st === 'done');

  protected readonly view = computed(() => {
    const d = this.data();
    const r = d.round!;
    const n = d.tally.length;
    const games = this.archive.data().games;
    // games knocked out by the wheel's elimination run (only shown for a closed round)
    const knocked = d.st === 'closed' ? this.store.knockedOutIds(r.id).map(Number) : [];
    // the games still on the wheel, in tally order: their badge colour matches the slice
    const remaining = d.tally.filter(t => !knocked.includes(Number(t.igdb_id)));
    return {
      // the admin removes any game until the round is done
      admin: d.admin && r.status !== 'done',
      voter: d.st === 'open-voter',
      // no stake yet: any game of the round can take the first one (one game per viewer per round)
      free: d.myVote == null,
      // with the wheel on screen, each card carries its slice number in the slice's color
      numbered: this.wheelShown(),
      cards: d.tally.map((t, i) => {
        const id = Number(t.igdb_id);
        const out = knocked.includes(id);
        const pos = remaining.findIndex(x => Number(x.igdb_id) === id);
        const alpha = out ? sliceAlpha(i, n) : sliceAlpha(pos, remaining.length);
        return {
          t,
          id,
          num: i + 1,
          alpha,
          out,
          mine: d.myVote != null && Number(d.myVote) === id,
          // the viewer proposed it: they may remove it while the round is open
          author: d.st === 'open-voter' && !!t.first_user_id && t.first_user_id === d.session?.user.id,
          chosen: Number(this.store.chosen()?.igdb_id) === id,
          win: r.status === 'done' && Number(r.winner_igdb_id) === id,
          meta: gameMeta(t),
          votes: Number(t.vote_count) || 0,
          points: Number(t.points) || 0,
          inArchive: archiveMatch(t.name, games),
        };
      }),
    };
  });
}
