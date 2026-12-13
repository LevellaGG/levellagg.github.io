import { DOCUMENT } from '@angular/common';
import { computed, inject, Service, signal } from '@angular/core';
import { TranslateLoader, TranslateService, TranslationObject } from '@ngx-translate/core';
import { Observable, of, tap } from 'rxjs';
import { Lang, LOCALES, resolveLang } from './lang.ts';
import { periodText } from '../archive/game/game-text.ts';
import { Game } from '../archive/game/game.ts';
import en from '../../i18n/en.json';
import ru from '../../i18n/ru.json';

const STORAGE_KEY = 'lang';
const DICTS: Record<Lang, TranslationObject> = { ru, en };

// Both dictionaries are part of the bundle: no request, no flash of raw keys
export class BundledTranslateLoader implements TranslateLoader {
  public getTranslation(lang: string): Observable<TranslationObject> {
    return of(DICTS[lang as Lang] ?? DICTS.en);
  }
}

@Service({ autoProvided: false })
export class Language {
  private readonly translate = inject(TranslateService);
  private readonly document = inject(DOCUMENT);
  private readonly current = signal<Lang>('en');

  // Changes only after translate.use() has emitted, so instant() already returns the new language
  public readonly lang = this.current.asReadonly();

  // Runs in an app initializer: the first render already uses the resolved language
  public init(): Observable<unknown> {
    const nav = this.document.defaultView?.navigator;
    const browser = nav?.languages?.length ? nav.languages : [nav?.language ?? ''];
    return this.switchTo(resolveLang(localStorage.getItem(STORAGE_KEY), browser));
  }

  public setLang(l: Lang): void {
    if (l === this.current()) return;
    localStorage.setItem(STORAGE_KEY, l);
    this.switchTo(l).subscribe();
  }

  // Reads the language signal, so calling it inside computed() makes that computed language-aware
  public t(key: string, params?: Record<string, unknown>): string {
    this.current();
    return this.translate.instant(key, params) as string;
  }

  public locale(): string {
    return LOCALES[this.current()];
  }

  private readonly months = computed(() => Array.from({ length: 12 }, (_, i) => this.t('months.' + (i + 1))));

  // Playthrough period in the current language (language-aware inside computed())
  public period(g: Game): string {
    return periodText(g, this.months(), this.t('period.now'));
  }

  private switchTo(l: Lang): Observable<unknown> {
    return this.translate.use(l).pipe(tap(() => {
      this.current.set(l);
      this.document.documentElement.lang = l;
    }));
  }
}
