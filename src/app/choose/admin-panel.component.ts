import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, viewChild } from '@angular/core';
import { adminAction } from '../core/rounds-core.ts';
import { Round } from '../core/types.ts';
import { ChooseStore } from './choose.store.ts';

// Rendered on the real `.choose-admin` element
@Component({
  selector: 'div[app-admin-panel]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'choose-admin' },
  templateUrl: './admin-panel.component.html',
})
export class AdminPanelComponent {
  readonly round = input.required<Round | null>();
  readonly gameCount = input.required<number>();

  protected readonly store = inject(ChooseStore);
  private readonly titleInput = viewChild<ElementRef<HTMLInputElement>>('title');

  protected readonly action = computed(() => adminAction(this.round(), this.gameCount()));
  protected readonly locked = computed(() => this.store.busy() || this.store.spinning());

  protected open(): void {
    this.store.open(this.titleInput()?.nativeElement.value.trim() ?? '');
  }
}
