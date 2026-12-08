import { Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';
import { Round, TallyRow } from '../core/types.ts';

export type Tab = 'archive' | 'vote' | 'stats' | 'about';
export type ViewMode = 'cards' | 'list';
export type Modal = null | { kind: 'game'; id: string } | { kind: 'winner'; round: Round; game: TallyRow };

const TABS: readonly Tab[] = ['archive', 'vote', 'stats', 'about'];

@Injectable()
export class ViewStateService {
  readonly tab = signal<Tab>(this.tabFromUrl());
  readonly year = signal<number | 'all'>('all');
  readonly tags = signal<ReadonlySet<string>>(new Set<string>());
  readonly status = signal<string>('');
  readonly rec = signal<'' | 'yes' | 'no'>('');
  readonly q = signal<string>('');
  readonly view = signal<ViewMode>((localStorage.getItem('view') as ViewMode) || 'cards');
  readonly modal = signal<Modal>(null);

  constructor() {
    // Back/forward: follow the URL without adding a history entry
    fromEvent(window, 'popstate')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.tab.set(this.tabFromUrl()));
  }

  // Pushes a history entry only when the tab actually changes
  setTab(t: Tab): void {
    if (t === this.tab()) return;
    this.tab.set(t);
    const url = new URL(location.href);
    url.searchParams.set('tab', t);
    history.pushState(null, '', url);
  }

  toggleTag(t: string): void {
    const next = new Set(this.tags());
    if (!next.delete(t)) next.add(t);
    this.tags.set(next);
  }

  toggleStatus(s: string): void {
    this.status.update(cur => (cur === s ? '' : s));
  }

  toggleRec(r: 'yes' | 'no'): void {
    this.rec.update(cur => (cur === r ? '' : r));
  }

  setView(v: ViewMode): void {
    this.view.set(v);
    localStorage.setItem('view', v);
  }

  closeModal(): void {
    this.modal.set(null);
  }

  // Missing or unknown ?tab= means the archive tab
  private tabFromUrl(): Tab {
    const saved = new URLSearchParams(location.search).get('tab');
    return saved && (TABS as readonly string[]).includes(saved) ? (saved as Tab) : 'archive';
  }
}
