import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LANGS } from '../core/lang.ts';
import { LanguageService } from '../services/language.service.ts';

@Component({
  selector: 'app-lang-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  host: { role: 'group', '[attr.aria-label]': "language.t('lang.label')" },
  template: `
    @for (l of langs; track l) {
      <button class="lang-btn" [class.active]="language.lang() === l" [attr.aria-pressed]="language.lang() === l"
        (click)="language.setLang(l)">{{ 'lang.' + l | translate }}</button>
    }`,
})
export class LangSwitchComponent {
  protected readonly language = inject(LanguageService);
  protected readonly langs = LANGS;
}
