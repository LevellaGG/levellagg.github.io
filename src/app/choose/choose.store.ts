import { computed, inject, Injectable, signal } from '@angular/core';
import { Session } from '@supabase/supabase-js';
import {
  BehaviorSubject, catchError, debounceTime, filter, finalize, forkJoin, map, Observable, of, Subject, switchMap, take,
  takeUntil, tap,
} from 'rxjs';
import { errorKey } from '../core/errors.ts';
import { roundState, RoundState, sortTally } from '../core/rounds-core.ts';
import { Round, SearchGame, TallyRow } from '../core/types.ts';
import { AuthService } from '../services/auth.service.ts';
import { LanguageService } from '../services/language.service.ts';
import { RoundsService } from '../services/rounds.service.ts';
import { SupabaseService } from '../services/supabase.service.ts';

export interface ChooseData {
  session: Session | null;
  admin: boolean;
  round: Round | null;
  st: RoundState;
  tally: TallyRow[];
  rejected: number[];
  myVote: number | null;
}

type LoadResult = { ok: true; data: ChooseData } | { ok: false; error: string };

// State of the "game choice" tab (port of the `choose` object in js/rounds.js).
// Provided app-wide so it survives tab switches.
@Injectable()
export class ChooseStore {
  private readonly rounds = inject(RoundsService);
  private readonly auth = inject(AuthService);
  private readonly language = inject(LanguageService);

  // false when the Supabase client could not be created
  readonly available = inject(SupabaseService).client != null;

  readonly data = signal<ChooseData | null>(null);
  // set when the last load failed and there is no data to show
  readonly loadError = signal('');
  // the .choose-error text; see clearShownError()
  readonly error = signal('');
  // an action request is in flight: buttons are disabled
  readonly busy = signal(false);
  // the wheel is spinning: reloads are held until it stops
  readonly spinning = signal(false);
  // buttons are disabled: a request is in flight or the wheel is spinning
  readonly locked = computed(() => this.busy() || this.spinning());
  // the winner modal is saving the result: Escape / backdrop must not close it
  readonly winnerSaving = signal(false);
  readonly q = signal('');
  readonly results = signal<SearchGame[] | null>(null);
  readonly searching = signal(false);
  readonly searchError = signal('');
  // where the wheel stopped
  readonly wheelRot = signal<{ roundId: number; rot: number } | null>(null);
  // the wheel's spin mode; kept for this session only
  readonly spinMode = signal<'normal' | 'elim'>('normal');
  // The elimination run of a round: one game is knocked out per press of Spin; `out` are the ids knocked out so far.
  readonly elim = signal<{ roundId: number; out: number[] } | null>(null);
  // an elimination run is under way for this round (more than one game still on the wheel)
  readonly elimActive = computed(() => {
    const e = this.elim();
    const d = this.data();
    return !!e && !!d?.round && e.roundId === d.round.id && e.out.length < d.tally.length - 1;
  });
  // the wheel tab layout is shown: the wheel with the round's games beside it (closed or done round with games)
  readonly stageShown = computed(() => {
    const d = this.data();
    return !!d && (d.st === 'closed' || d.st === 'done') && d.tally.length > 0;
  });

  private readonly reload$ = new Subject<void>();
  private readonly spinning$ = new BehaviorSubject(false);
  private readonly query$ = new Subject<string>();
  // whether the current `error` has already been rendered by a completed load
  private errorShown = false;

  constructor() {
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
            : this.rounds.search(q).pipe(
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

  reload(): void {
    this.reload$.next();
  }

  // The spin button lives in the admin bar, the wheel that spins in WheelComponent: the bar asks, the wheel listens
  readonly spinRequests = new Subject<void>();

  requestSpin(): void {
    this.spinRequests.next();
  }

  setSpinning(b: boolean): void {
    this.spinning.set(b);
    this.spinning$.next(b);
  }

  // ids knocked out in this round's elimination run (none for another round)
  knockedOutIds(roundId: number): number[] {
    const e = this.elim();
    return e && e.roundId === roundId ? e.out : [];
  }

  // Request with buttons locked; then reload (on error too: the round state may have changed)
  act(op$: Observable<unknown>, onOk?: () => void): void {
    if (this.busy() || this.spinning()) return;
    this.busy.set(true);
    this.error.set('');
    // any round change (close, reopen, reject...) makes an earlier elimination result stale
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

  pick(id: number): void {
    const r = this.data()?.round;
    if (r) this.act(this.rounds.vote(r.id, id), () => this.searchInput(''));
  }

  withdraw(): void {
    const r = this.data()?.round;
    if (r) this.act(this.rounds.withdraw(r.id));
  }

  reject(id: number): void {
    const r = this.data()?.round;
    if (!r || this.busy() || this.spinning() || !confirm(this.language.t('choose.confirmReject'))) return;
    this.act(this.rounds.rejectGame(r.id, id));
  }

  open(): void {
    this.act(this.rounds.openRound());
  }

  close(): void {
    const r = this.data()?.round;
    if (r) this.act(this.rounds.closeRound(r.id));
  }

  reopen(): void {
    const r = this.data()?.round;
    if (r) this.act(this.rounds.reopenRound(r.id));
  }

  // On success the page navigates away to Twitch (the tab is remembered for the return)
  signIn(): void {
    if (this.busy()) return;
    this.auth.signIn().subscribe({ error: e => this.setError(errorKey(e), true) });
  }

  searchInput(value: string): void {
    this.query$.next(value);
  }

  // `shown`: the error is on screen right away (no load follows), so the next load clears it
  // `key`: translation key of the message
  private setError(key: string, shown: boolean): void {
    this.error.set(key);
    this.errorShown = shown;
  }

  // "Shown once" (paintChoose renders choose.error, then clears it): an error survives the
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
                  myVote: session ? this.rounds.myVote(round.id) : of(null),
                })
              : of({ tally: [] as TallyRow[], rejected: [] as number[], myVote: null });
            return rest$.pipe(
              map(({ tally, rejected, myVote }): ChooseData => ({
                session, admin, round, st: roundState(round, session, myVote), tally: sortTally(tally), rejected, myVote,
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
