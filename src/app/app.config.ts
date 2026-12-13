import { provideHttpClient, withFetch } from '@angular/common/http';
import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideTranslateCompiler, provideTranslateLoader, provideTranslateService } from '@ngx-translate/core';
import { TranslateMessageFormatCompiler } from 'ngx-translate-messageformat-compiler';
import { ArchiveService } from './services/archive.service.ts';
import { ChooseStore } from './choose/choose.store.ts';
import { AuthService } from './services/auth.service.ts';
import { BundledTranslateLoader, LanguageService } from './services/language.service.ts';
import { RoundsService } from './services/rounds.service.ts';
import { SupabaseService } from './services/supabase.service.ts';
import { ViewStateService } from './services/view-state.service.ts';

// Angular 22 is zoneless by default: no zone.js, no extra provider needed.
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withFetch()),
    // ICU messages ({n, plural, ...}) are compiled by messageformat
    provideTranslateService({
      loader: provideTranslateLoader(BundledTranslateLoader),
      compiler: provideTranslateCompiler(TranslateMessageFormatCompiler),
      fallbackLang: 'en',
    }),
    LanguageService,
    // Resolve and load the language before the first render
    provideAppInitializer(() => inject(LanguageService).init()),
    SupabaseService,
    ViewStateService,
    AuthService,
    RoundsService,
    ArchiveService,
    ChooseStore,
  ],
};
