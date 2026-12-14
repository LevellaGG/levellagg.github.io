import { computed, inject, Service, signal } from '@angular/core';
import { Session } from '@supabase/supabase-js';
import {
  BehaviorSubject, catchError, debounceTime, filter, finalize, forkJoin, map, Observable, of, Subject, switchMap, take,
  takeUntil, tap,
} from 'rxjs';
import { errorKey } from '../supabase/errors.ts';
import { roundState, RoundState, sortTally } from './round/round-rules.ts';
import { Round, TallyRow } from './round/round.ts';
import { IgdbSearch, SearchGame } from '../shared/igdb-search.ts';
import { Auth } from '../auth/auth.ts';
import { Language } from '../shared/language.ts';
import { RoundsApi } from './round/rounds-api.ts';
import { PointsApi } from './points/points-api.ts';
import { amountProblem, DEFAULT_MIN_STAKE, defaultAmount, parseAmount } from './points/stake-rules.ts';
import { Supabase } from '../supabase/supabase.ts';

export interface VotingData {
  session: Session | null;
  admin: boolean;
  round: Round | null;
  st: RoundState;
  tally: TallyRow[];
  rejected: number[];
  // the game of the viewer's stake in this round, and its amount
  myVote: number | null;
  myStake: number;
  // the viewer's credits that are not staked (null: signed out or unknown)
  credits: number | null;
  // the channel point rewards are set up
  pointsOn: boolean;
  // the smallest first stake on a game (set by the admin)
  minStake: number;
}

type LoadResult = { ok: true; data: VotingData } | { ok: false; error: string };

// State of the voting tab.
// Provided app-wide so it survives tab switches.
@Service({ autoProvided: false })
export class VotingStore {
  private readonly rounds = inject(RoundsApi);
  private readonly points = inject(PointsApi);
  private readonly igdb = inject(IgdbSearch);
  private readonly auth = inject(Auth);
  private readonly language = inject(Language);

  // false when the Supabase client could not be created
  public readonly available = inject(Supabase).client != null;

  public readonly data = signal<VotingData | null>(null);
  // set when the last load failed and there is no data to show
  public readonly loadError = signal('');
  // the .voting-error text; see clearShownError()
  public readonly error = signal('');
  // an action request is in flight: buttons are disabled
  public readonly busy = signal(false);
  // the wheel is spinning: reloads are held until it stops
  public readonly spinning = signal(false);
  // buttons are disabled: a request is in flight or the wheel is spinning
  public readonly locked = computed(() => this.busy() || this.spinning());
  // the winner modal is saving the result: Escape / backdrop must not close it
  public readonly winnerSaving = signal(false);
  // the game chosen in the search or the round list, before the first stake
  public readonly chosen = signal<SearchGame | null>(null);
  // the game of the stake card: the viewer's game once they have a stake, else the chosen one
  public readonly target = computed((): SearchGame | null => {
    const d = this.data();
    if (d?.myVote != null) return d.tally.find(t => Number(t.igdb_id) === Number(d.myVote)) ?? null;
    return this.chosen();
  });
  // the smallest first stake on a game; also a parameter of the texts that name it
  public readonly minStake = computed(() => this.data()?.minStake ?? DEFAULT_MIN_STAKE);
  // the stake amount as typed; empty means the default for the viewer's situation
  public readonly amountText = signal('');
  public readonly amount = computed(() => {
    const d = this.data();
    const text = this.amountText().trim();
    return text ? parseAmount(text) : defaultAmount(d?.credits ?? 0, d?.myStake ?? 0, this.minStake());
  });
  // the reason the amount cannot be staked now (translation key), or ''
  public readonly amountError = computed(() => {
    const d = this.data();
    if (!d || d.credits == null) return '';
    const code = amountProblem(this.amount(), { credits: d.credits, current: d.myStake, min: d.minStake });
    return code ? errorKey({ message: code }) : '';
  });
  public readonly q = signal('');
  public readonly results = signal<SearchGame[] | null>(null);
  public readonly searching = signal(false);
  public readonly searchError = signal('');
  // where the wheel stopped
  public readonly wheelRot = signal<{ roundId: number; rot: number } | null>(null);
  // the wheel's spin mode; kept for this session only
  public readonly spinMode = signal<'normal' | 'elim'>('normal');
  // The elimination run of a round: one game is knocked out per press of Spin; `out` are the ids knocked out so far.
  public readonly elim = signal<{ roundId: number; out: number[] } | null>(null);
  // an elimination run is under way for this round (more than one game still on the wheel)
  public readonly elimActive = computed(() => {
    const e = this.elim();
    const d = this.data();
    return !!e && !!d?.round && e.roundId === d.round.id && e.out.length < d.tally.length - 1;
  });
  // the wheel tab layout is shown: the wheel with the round's games beside it (closed or done round with games)
  public readonly stageShown = computed(() => {
    const d = this.data();
    return !!d && (d.st === 'closed' || d.st === 'done') && d.tally.length > 0;
  });

  private readonly reload$ = new Subject<void>();
  private readonly spinning$ = new BehaviorSubject(false);
  private readonly query$ = new Subject<string>();
  // whether the current `error` has already been rendered by a completed load
  private errorShown = false;

  public constructor() {
    const idle$ = this.spinning$.pipe(filter(s => !s), take(1));

    this.reload$
      .pipe(
        // latest request wins; while the wheel spins the request waits and runs once spinning turns false
        switchMap(() =>
          idle$.pipe(
            tap(() => {
              if (!this.data()) this.loadError.set(''); // back to the loading note
            }),
            switchMap(() => this.load$()),
          ),
        ),
      )
      .subscribe(r => {
        // a spin started while loading: drop the result and load again after the spin
        if (this.spinning()) {
          this.reload();
          return;
        }
        if (r.ok) {
          this.clearShownError();
          // a chosen game is only for a viewer of an open round without a stake
          if (r.data.st !== 'open-voter' || r.data.myVote != null) this.chosen.set(null);
          this.data.set(r.data);
        } else {
          this.data.set(null);
          this.loadError.set(r.error);
        }
      });

    this.query$
      .pipe(
        tap(value => {
          this.q.set(value);
          this.searchError.set('');
          if (value.trim().length < 2) {
            this.results.set(null);
            this.searching.set(false);
          } else {
            this.searching.set(true);
          }
        }),
        map(value => value.trim()),
        debounceTime(450), // IGDB allows 4 requests/s for the whole app
        switchMap(q =>
          q.length < 2
            ? of(null)
            : this.igdb.search(q).pipe(
                map(res => ({ res, err: '' })),
                catchError(e => of({ res: null, err: errorKey(e) })),
                // any newer input drops this response, even before its debounce fires
                takeUntil(this.query$),
              ),
        ),
      )
      .subscribe(r => {
        if (!r) return;
        this.results.set(r.res);
        this.searchError.set(r.err);
        this.searching.set(false);
      });
  }

  public reload(): void {
    this.reload$.next();
  }

  // The spin button lives in the admin bar, the wheel that spins in Wheel: the bar asks, the wheel listens
  public readonly spinRequests = new Subject<void>();

  public requestSpin(): void {
    this.spinRequests.next();
  }

  public setSpinning(b: boolean): void {
    this.spinning.set(b);
    this.spinning$.next(b);
  }

  // ids knocked out in this round's elimination run (none for another round)
  public knockedOutIds(roundId: number): number[] {
    const e = this.elim();
    return e && e.roundId === roundId ? e.out : [];
  }

  // Request with buttons locked; then reload (on error too: the round state may have changed)
  public act(op$: Observable<unknown>, onOk?: () => void): void {
    if (this.busy() || this.spinning()) return;
    this.busy.set(true);
    this.error.set('');
    // any round change (close, reopen, remove...) makes an earlier elimination result stale
    this.elim.set(null);
    op$
      .pipe(
        finalize(() => {
          this.busy.set(false);
          this.reload();
        }),
      )
      .subscribe({
        complete: () => onOk?.(),
        error: e => this.setError(errorKey(e), false),
      });
  }

  // Opens the stake card for a game
  public choose(game: SearchGame): void {
    this.chosen.set(game);
    this.amountText.set('');
  }

  public cancelChoice(): void {
    this.chosen.set(null);
    this.amountText.set('');
  }

  // Stakes the amount on the card's game: a first stake, or a raise of the viewer's stake
  public stake(): void {
    const r = this.data()?.round;
    const g = this.target();
    if (!r || !g || this.amountError()) return;
    this.act(this.points.stake(r.id, Number(g.igdb_id), this.amount()), () => {
      this.chosen.set(null);
      this.amountText.set('');
      this.searchInput('');
    });
  }

  // Admin: the smallest first stake from now on
  public setMinStake(min: number): void {
    this.act(this.points.setMinStake(min));
  }

  public remove(id: number, name: string): void {
    const r = this.data()?.round;
    if (!r || this.busy() || this.spinning() || !confirm(this.language.t('voting.confirmRemove', { game: name }))) return;
    this.act(this.rounds.removeGame(r.id, id));
  }

  public open(): void {
    this.act(this.rounds.openRound());
  }

  public close(): void {
    const r = this.data()?.round;
    if (r) this.act(this.rounds.closeRound(r.id));
  }

  public reopen(): void {
    const r = this.data()?.round;
    if (r) this.act(this.rounds.reopenRound(r.id));
  }

  // On success the page navigates away to Twitch (the tab is remembered for the return)
  public signIn(): void {
    if (this.busy()) return;
    this.auth.signIn().subscribe({ error: e => this.setError(errorKey(e), true) });
  }

  public searchInput(value: string): void {
    this.query$.next(value);
  }

  // `shown`: the error is on screen right away (no load follows), so the next load clears it
  // `key`: translation key of the message
  private setError(key: string, shown: boolean): void {
    this.error.set(key);
    this.errorShown = shown;
  }

  // "Shown once" (the tab renders error, then clears it): an error survives the
  // load that follows its action, and the load after that clears it.
  private clearShownError(): void {
    if (this.errorShown) this.error.set('');
    this.errorShown = true;
  }

  private load$(): Observable<LoadResult> {
    return this.rounds.session().pipe(
      switchMap(session =>
        forkJoin({
          round: this.rounds.currentRound(),
          admin: session ? this.rounds.isAdmin() : of(false),
        }).pipe(
          switchMap(({ round, admin }) => {
            const rest$ = round
              ? forkJoin({
                  tally: this.rounds.tally(round.id),
                  rejected: session && round.status === 'open'
                    ? this.rounds.rejectedIds(round.id).pipe(catchError(() => of<number[]>([])))
                    : of<number[]>([]),
                  mine: session ? this.rounds.myStake(round.id) : of(null),
                })
              : of({ tally: [] as TallyRow[], rejected: [] as number[], mine: null });
            const extra$ = forkJoin({
              credits: session ? this.points.credits().pipe(catchError(() => of(null))) : of(null),
              pointsOn: this.points.connected().pipe(catchError(() => of(false))),
              minStake: this.points.minStake().pipe(catchError(() => of(DEFAULT_MIN_STAKE))),
            });
            return forkJoin({ rest: rest$, extra: extra$ }).pipe(
              map(({ rest: { tally, rejected, mine }, extra: { credits, pointsOn, minStake } }): VotingData => ({
                session, admin, round, st: roundState(round, session, mine?.igdbId), tally: sortTally(tally), rejected,
                myVote: mine?.igdbId ?? null, myStake: mine?.amount ?? 0, credits, pointsOn, minStake,
              })),
            );
          }),
        ),
      ),
      map((data): LoadResult => ({ ok: true, data })),
      catchError(e => of<LoadResult>({ ok: false, error: errorKey(e) })),
    );
  }
}
