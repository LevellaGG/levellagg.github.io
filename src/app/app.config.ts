import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';

// Angular 22 is zoneless by default: no zone.js, no extra provider needed.
export const appConfig: ApplicationConfig = {
  providers: [provideBrowserGlobalErrorListeners()],
};
