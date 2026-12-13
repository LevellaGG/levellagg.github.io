import { Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LANGS } from './lang.ts';
import { Language } from './language.ts';

@Component({
  selector: 'app-lang-switch',
  imports: [TranslatePipe],
  host: { role: 'group', '[attr.aria-label]': "language.t('lang.label')" },
  template: `
    @for (l of langs; track l) {
      <button class="lang-btn" [class.active]="language.lang() === l" [attr.aria-pressed]="language.lang() === l"
        (click)="language.setLang(l)">{{ 'lang.' + l | translate }}</button>
    }`,
})
export class LangSwitch {
  protected readonly language = inject(Language);
  protected readonly langs = LANGS;
}
