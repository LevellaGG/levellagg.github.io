import { inject, Service } from '@angular/core';
import { defer, map, Observable, throwError } from 'rxjs';
import { Supabase, UNAVAILABLE } from '../supabase/supabase.ts';

// A game as stored in public.games / returned by the igdb-search function
export interface SearchGame {
  igdb_id: number;
  name: string;
  cover_url: string | null;
  release_year: number | null;
  platforms: string[] | null;
}

// Game search through the igdb-search Edge Function (signed-in users only).
// Used by the voting tab to propose games and by the archive admin to add them.
@Service({ autoProvided: false })
export class IgdbSearch {
  private readonly sb = inject(Supabase).client;

  public search(q: string): Observable<SearchGame[]> {
    const client = this.sb;
    if (!client) return throwError(() => UNAVAILABLE);
    return defer(() => client.functions.invoke('igdb-search', { body: { q } })).pipe(
      map(({ data, error }) => {
        if (error) {
          // functions.invoke sends the current session's access token by itself
          if ((error as { context?: { status?: number } }).context?.status === 401) throw { message: 'unauthorized' };
          throw error;
        }
        return ((data && data.games) || []) as SearchGame[];
      }),
    );
  }
}
