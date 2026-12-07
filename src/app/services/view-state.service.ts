import { Injectable, signal } from '@angular/core';
import { Round, TallyRow } from '../core/types.ts';

export type Tab = 'games' | 'choose' | 'stats' | 'about';
export type ViewMode = 'cards' | 'list';
export type Modal = null | { kind: 'game'; id: string } | { kind: 'winner'; round: Round; game: TallyRow };

const RETURN_TAB_KEY = 'lg-return-tab';
const TABS: readonly string[] = ['games', 'choose', 'stats', 'about'];

@Injectable()
export class ViewStateService {
  readonly tab = signal<Tab>(this.restoreTab());
  readonly year = signal<number | 'all'>('all');
  readonly tags = signal<ReadonlySet<string>>(new Set<string>());
  readonly status = signal<string>('');
  readonly rec = signal<'' | 'yes' | 'no'>('');
  readonly q = signal<string>('');
  readonly view = signal<ViewMode>((localStorage.getItem('view') as ViewMode) || 'cards');
  readonly modal = signal<Modal>(null);

  // The Twitch login round-trip reloads the page: remember the tab to return to
  rememberTabForLogin(): void {
    sessionStorage.setItem(RETURN_TAB_KEY, this.tab());
  }

  setTab(t: Tab): void {
    this.tab.set(t);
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

  // Restore once and remove the key
  private restoreTab(): Tab {
    const saved = sessionStorage.getItem(RETURN_TAB_KEY);
    sessionStorage.removeItem(RETURN_TAB_KEY);
    return saved && TABS.includes(saved) ? (saved as Tab) : 'games';
  }
}
