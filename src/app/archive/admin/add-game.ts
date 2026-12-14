import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, debounceTime, map, of, Subject, switchMap, takeUntil } from 'rxjs';
import { archiveCover, findInArchive } from './add-game-rules.ts';
import { ArchiveEditor } from './archive-editor.ts';
import { ArchiveStore } from '../archive-store.ts';
import { Cover } from '../../shared/cover.ts';
import { IgdbSearch, SearchGame } from '../../shared/igdb-search.ts';
import { errorKey } from '../../supabase/errors.ts';
import { ViewState } from '../../layout/view-state.ts';

// The admin's "+ Add game" panel of the archive tab: find the game on IGDB, or add it by its title
@Component({
  selector: 'app-add-game',
  host: { class: 'add-game' },
  imports: [TranslatePipe, Cover],
  templateUrl: './add-game.html',
})
export class AddGame {
  protected readonly editor = inject(ArchiveEditor);
  private readonly archive = inject(ArchiveStore);
  private readonly igdb = inject(IgdbSearch);
  private readonly vs = inject(ViewState);

  protected readonly open = signal(false);
  protected readonly q = signal('');
  protected readonly searching = signal(false);
  protected readonly searchError = signal('');
  private readonly results = signal<SearchGame[]>([]);
  private readonly query$ = new Subject<string>();

  protected readonly active = computed(() => this.q().trim().length >= 2);
  protected readonly rows = computed(() => {
    const games = this.archive.data().games;
    return this.results().map(g => ({
      g,
      cover: g.cover_url || '',
      year: g.release_year,
      inArchive: !!findInArchive(g, games),
    }));
  });

  public constructor() {
    this.query$
      .pipe(
        map(v => v.trim()),
        debounceTime(450), // IGDB allows 4 requests/s for the whole app
        switchMap(q =>
          q.length < 2
            ? of(null)
            : this.igdb.search(q).pipe(
                map(res => ({ res, err: '' })),
                catchError(e => of({ res: [] as SearchGame[], err: errorKey(e) })),
                // any newer input drops this response
                takeUntil(this.query$),
              ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(r => {
        if (!r) return;
        this.results.set(r.res);
        this.searchError.set(r.err);
        this.searching.set(false);
      });
  }

  protected toggle(): void {
    this.open.update(o => !o);
    if (!this.open()) this.reset();
  }

  protected input(e: Event): void {
    const value = (e.target as HTMLInputElement).value;
    this.q.set(value);
    this.searchError.set('');
    if (value.trim().length < 2) this.results.set([]);
    this.searching.set(value.trim().length >= 2);
    this.query$.next(value);
  }

  protected addFound(g: SearchGame): void {
    this.add(g.name, g.igdb_id, archiveCover(g.cover_url));
  }

  // a game IGDB does not know: only the title, no cover
  protected addByTitle(): void {
    this.add(this.q(), null, null);
  }

  // adds the game and opens its modal, where the rest is filled in
  private add(title: string, igdbId: number | null, cover: string | null): void {
    this.editor.addGame(title, igdbId, cover).subscribe(game => {
      if (!game) return;
      this.reset();
      this.open.set(false);
      this.vs.modal.set({ kind: 'game', id: game.id });
    });
  }

  private reset(): void {
    this.q.set('');
    this.results.set([]);
    this.searching.set(false);
    this.searchError.set('');
    this.query$.next('');
  }
}
