import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { archiveMatch } from '../core/rounds-core.ts';
import { sliceAlpha } from '../core/wheel-core.ts';
import { ArchiveService } from '../services/archive.service.ts';
import { CoverComponent } from '../shared/cover.component.ts';
import { chooseMeta, chooseVotes } from './choose-text.ts';
import { ChooseData, ChooseStore } from './choose.store.ts';

// The "Игры раунда" heading + .tally grid; the host is display: contents so both sit directly in .choose
@Component({
  selector: 'app-tally',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  imports: [CoverComponent],
  templateUrl: './tally.component.html',
})
export class TallyComponent {
  readonly data = input.required<ChooseData>();

  protected readonly store = inject(ChooseStore);
  private readonly archive = inject(ArchiveService);

  protected readonly locked = computed(() => this.store.busy() || this.store.spinning());
  // the "nobody proposed anything" note is only for open rounds (closed/done show the wheel's note)
  protected readonly wheelShown = computed(() => this.data().st === 'closed' || this.data().st === 'done');

  protected readonly view = computed(() => {
    const d = this.data();
    const r = d.round!;
    const n = d.tally.length;
    const games = this.archive.data().games;
    return {
      canReject: d.admin && r.status !== 'done',
      voter: d.st === 'open-voter',
      // with the wheel on screen, each card carries its slice number in the slice's color
      numbered: this.wheelShown(),
      cards: d.tally.map((t, i) => {
        const id = Number(t.igdb_id);
        const alpha = sliceAlpha(i, n);
        return {
          t,
          id,
          num: i + 1,
          alpha,
          mine: d.myVote != null && Number(d.myVote) === id,
          win: r.status === 'done' && Number(r.winner_igdb_id) === id,
          meta: chooseMeta(t),
          votes: chooseVotes(t.vote_count),
          inArchive: archiveMatch(t.name, games),
        };
      }),
    };
  });
}
