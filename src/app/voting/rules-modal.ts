import { Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ViewState } from '../layout/view-state.ts';
import { VotingStore } from './voting-store.ts';

// One rule card: the step's title and its short text (translation keys under voting.rules)
const RULES = ['bibki', 'propose', 'support', 'weight', 'remove', 'burn', 'play'] as const;

// "How the wheel works": the rules in short cards that fit the window; the host is the .modal-bg backdrop
@Component({
  selector: 'app-rules-modal',
  host: { class: 'modal-bg', '(click)': 'onBackdrop($event)' },
  imports: [TranslatePipe],
  templateUrl: './rules-modal.html',
})
export class RulesModal {
  protected readonly store = inject(VotingStore);
  private readonly vs = inject(ViewState);
  protected readonly rules = RULES;

  protected onBackdrop(e: Event): void {
    const t = e.target as Element;
    if (t === e.currentTarget || t.closest('.close-x')) this.vs.closeModal();
  }
}
