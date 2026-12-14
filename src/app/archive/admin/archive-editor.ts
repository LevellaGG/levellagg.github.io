import { computed, inject, Service, signal } from '@angular/core';
import { catchError, finalize, map, Observable, of, tap } from 'rxjs';
import { ArchiveApi } from '../archive-api.ts';
import { ArchiveStore } from '../archive-store.ts';
import { Auth } from '../../auth/auth.ts';
import { Details } from './details-input.ts';
import { Game, GameStatus } from '../game/game.ts';
import { archiveErrorKey } from '../../supabase/errors.ts';

// The admin's edits to the archive: runs one RPC at a time, shows the returned game and keeps the last error
@Service({ autoProvided: false })
export class ArchiveEditor {
  private readonly api = inject(ArchiveApi);
  private readonly store = inject(ArchiveStore);
  private readonly auth = inject(Auth);

  private readonly busyState = signal(false);
  // translation key of the last failed edit ('' when none)
  private readonly errorState = signal('');

  // the admin controls are shown to admins only
  public readonly visible = this.auth.isAdmin;
  // edits go to the database, so they are off while the archive shows the data.json snapshot
  public readonly offline = computed(() => this.store.source() !== 'db');
  public readonly locked = computed(() => this.busyState() || this.offline());
  public readonly error = this.errorState.asReadonly();

  public setStatus(id: string, status: GameStatus): Observable<boolean> {
    return this.apply(this.api.setStatus(id, status));
  }

  public setDetails(id: string, details: Details): Observable<boolean> {
    return this.apply(this.api.setDetails(id, details));
  }

  public addLink(id: string, url: string, label: string): Observable<boolean> {
    return this.apply(this.api.addLink(id, url.trim(), label.trim()));
  }

  public setLink(id: string, index: number, url: string, label: string): Observable<boolean> {
    return this.apply(this.api.setLink(id, index, url.trim(), label.trim()));
  }

  public removeLink(id: string, index: number): Observable<boolean> {
    return this.apply(this.api.removeLink(id, index));
  }

  // A form shows its own message for a field that does not parse
  public fail(key: string): void {
    this.errorState.set(key);
  }

  public clearError(): void {
    this.errorState.set('');
  }

  // Emits true once the edit is saved and on screen, false when it failed (the error is kept)
  private apply(edit$: Observable<Game>): Observable<boolean> {
    if (this.locked()) return of(false);
    this.busyState.set(true);
    this.errorState.set('');
    return edit$.pipe(
      tap(game => this.store.replace(game)),
      map(() => true),
      catchError(e => {
        console.error(e);
        this.errorState.set(archiveErrorKey(e));
        return of(false);
      }),
      finalize(() => this.busyState.set(false)),
    );
  }
}
