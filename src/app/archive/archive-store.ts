import { HttpClient } from '@angular/common/http';
import { computed, inject, Service, signal } from '@angular/core';
import { catchError, concat, EMPTY, map, Observable, of, switchMap, tap } from 'rxjs';
import { ArchiveApi } from './archive-api.ts';
import { ArchiveData, Game } from './game/game.ts';

// Where the games on screen came from: the database, or the data.json snapshot when it is unreachable
export type ArchiveSource = 'db' | 'snapshot';

@Service({ autoProvided: false })
export class ArchiveStore {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ArchiveApi);
  private readonly state = signal<ArchiveData>({ settings: {}, games: [] });

  private readonly loadedState = signal(false);
  private readonly sourceState = signal<ArchiveSource>('snapshot');

  public readonly data = this.state.asReadonly();
  // true once games have arrived from either source; data-driven UI renders only after that
  public readonly loaded = this.loadedState.asReadonly();
  public readonly source = this.sourceState.asReadonly();

  // max of games[].updatedAt and settings.updatedAt ('' when none)
  public readonly lastUpdated = computed(() => {
    const { games, settings } = this.state();
    return [...games.map(g => g.updatedAt), settings.updatedAt].reduce<string>(
      (max, v) => (v && v > max ? v : max),
      '',
    );
  });

  // Emits the data.json snapshot (settings + fallback games) as soon as it loads, then the same
  // data with the games from the database. A failing database keeps the snapshot on screen.
  public load(): Observable<ArchiveData> {
    const snapshot$ = this.http.get<ArchiveData>('data.json', { cache: 'no-cache' }).pipe(
      tap(d => this.show(d, 'snapshot')),
      catchError(e => {
        console.error(e);
        return of(this.state());
      }),
    );
    return snapshot$.pipe(
      switchMap(d => concat(of(d), this.fromDb())),
    );
  }

  // Shows a game the database just created
  public add(game: Game): void {
    this.state.update(d => ({ ...d, games: [...d.games, game] }));
  }

  // Takes a deleted game off the screen
  public remove(id: string): void {
    this.state.update(d => ({ ...d, games: d.games.filter(g => g.id !== id) }));
  }

  // Puts a game the database just returned in place of its old copy
  public replace(game: Game): void {
    this.state.update(d => ({ ...d, games: d.games.map(g => (g.id === game.id ? game : g)) }));
  }

  private fromDb(): Observable<ArchiveData> {
    return this.api.games().pipe(
      map(games => ({ ...this.state(), games })),
      tap(d => this.show(d, 'db')),
      catchError(e => {
        console.warn('archive: database unreachable, showing the data.json snapshot', e);
        return EMPTY;
      }),
    );
  }

  private show(d: ArchiveData, source: ArchiveSource): void {
    this.state.set(d);
    this.sourceState.set(source);
    this.loadedState.set(true);
  }
}
