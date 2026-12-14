import { provideHttpClient, withFetch } from '@angular/common/http';
import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideTranslateCompiler, provideTranslateLoader, provideTranslateService } from '@ngx-translate/core';
import { TranslateMessageFormatCompiler } from 'ngx-translate-messageformat-compiler';
import { ArchiveApi } from './archive/archive-api.ts';
import { ArchiveStore } from './archive/archive-store.ts';
import { ArchiveEditor } from './archive/admin/archive-editor.ts';
import { VotingStore } from './voting/voting-store.ts';
import { Auth } from './auth/auth.ts';
import { BundledTranslateLoader, Language } from './shared/language.ts';
import { RoundsApi } from './voting/round/rounds-api.ts';
import { PointsApi } from './voting/points/points-api.ts';
import { IgdbSearch } from './shared/igdb-search.ts';
import { Supabase } from './supabase/supabase.ts';
import { ViewState } from './layout/view-state.ts';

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
    Language,
    // Resolve and load the language before the first render
    provideAppInitializer(() => inject(Language).init()),
    Supabase,
    ViewState,
    Auth,
    RoundsApi,
    PointsApi,
    IgdbSearch,
    ArchiveApi,
    ArchiveStore,
    ArchiveEditor,
    VotingStore,
  ],
};
