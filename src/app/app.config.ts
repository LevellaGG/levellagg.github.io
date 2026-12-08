import { provideHttpClient, withFetch } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { ArchiveService } from './services/archive.service.ts';
import { ChooseStore } from './choose/choose.store.ts';
import { AuthService } from './services/auth.service.ts';
import { RoundsService } from './services/rounds.service.ts';
import { SupabaseService } from './services/supabase.service.ts';
import { ViewStateService } from './services/view-state.service.ts';

// Angular 22 is zoneless by default: no zone.js, no extra provider needed.
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withFetch()),
    SupabaseService,
    ViewStateService,
    AuthService,
    RoundsService,
    ArchiveService,
    ChooseStore,
  ],
};
