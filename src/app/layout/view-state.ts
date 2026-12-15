import { Service, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';
import { Round, TallyRow } from '../voting/round/round.ts';

export type Tab = 'archive' | 'vote' | 'stats' | 'about';
export type ViewMode = 'cards' | 'list';
export type Modal = null | { kind: 'game'; id: string } | { kind: 'winner'; round: Round; game: TallyRow } | { kind: 'rules' };

// The tabs a URL can open. Stats and About are hidden for now (their components stay): a link to them opens the archive.
const TABS: readonly Tab[] = ['archive', 'vote'];

@Service({ autoProvided: false })
export class ViewState {
  public readonly tab = signal<Tab>(this.tabFromUrl());
  public readonly year = signal<number | 'all'>('all');
  public readonly tags = signal<ReadonlySet<string>>(new Set<string>());
  public readonly status = signal<string>('');
  public readonly rec = signal<'' | 'yes' | 'no'>('');
  public readonly q = signal<string>('');
  public readonly view = signal<ViewMode>((localStorage.getItem('view') as ViewMode) || 'cards');
  public readonly modal = signal<Modal>(null);

  public constructor() {
    // Back/forward: follow the URL without adding a history entry
    fromEvent(window, 'popstate')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.tab.set(this.tabFromUrl()));
  }

  // Pushes a history entry only when the tab actually changes
  public setTab(t: Tab): void {
    if (t === this.tab()) return;
    this.tab.set(t);
    const url = new URL(location.href);
    url.searchParams.set('tab', t);
    history.pushState(null, '', url);
  }

  public toggleTag(t: string): void {
    const next = new Set(this.tags());
    if (!next.delete(t)) next.add(t);
    this.tags.set(next);
  }

  public toggleStatus(s: string): void {
    this.status.update(cur => (cur === s ? '' : s));
  }

  public toggleRec(r: 'yes' | 'no'): void {
    this.rec.update(cur => (cur === r ? '' : r));
  }

  public setView(v: ViewMode): void {
    this.view.set(v);
    localStorage.setItem('view', v);
  }

  public closeModal(): void {
    this.modal.set(null);
  }

  // Missing or unknown ?tab= means the archive tab
  private tabFromUrl(): Tab {
    const saved = new URLSearchParams(location.search).get('tab');
    return saved && (TABS as readonly string[]).includes(saved) ? (saved as Tab) : 'archive';
  }
}
