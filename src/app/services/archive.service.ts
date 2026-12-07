import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { ArchiveData } from '../core/types.ts';

@Injectable()
export class ArchiveService {
  private readonly http = inject(HttpClient);
  private readonly state = signal<ArchiveData>({ settings: {}, games: [] });

  readonly data = this.state.asReadonly();

  // max of games[].updatedAt and settings.updatedAt ('' when none)
  readonly lastUpdated = computed(() => {
    const { games, settings } = this.state();
    return [...games.map(g => g.updatedAt), settings.updatedAt].reduce<string>(
      (max, v) => (v && v > max ? v : max),
      '',
    );
  });

  // On error `data` keeps its previous value and the error propagates
  load(): Observable<ArchiveData> {
    return this.http
      .get<ArchiveData>('data.json', { headers: { 'Cache-Control': 'no-cache' } })
      .pipe(tap(d => this.state.set(d)));
  }
}
