import { inject, Service } from '@angular/core';
import { SupabaseClient } from '@supabase/supabase-js';
import { defer, map, Observable, throwError } from 'rxjs';
import { ArchiveRow, rowToGame } from './archive-rows.ts';
import { Game } from './game/game.ts';
import { query$, Supabase, UNAVAILABLE } from '../supabase/supabase.ts';

// Supabase access to public.archive_games. Every method is a lazy single-value Observable.
@Service({ autoProvided: false })
export class ArchiveApi {
  private readonly sb = inject(Supabase).client;

  private run<T>(fn: (client: SupabaseClient) => Observable<T>): Observable<T> {
    const client = this.sb;
    return client ? defer(() => fn(client)) : throwError(() => UNAVAILABLE);
  }

  public games(): Observable<Game[]> {
    return this.run(c =>
      (query$(() => c.from('archive_games').select('*')) as Observable<ArchiveRow[]>).pipe(
        map(rows => rows.map(rowToGame)),
      ),
    );
  }
}
