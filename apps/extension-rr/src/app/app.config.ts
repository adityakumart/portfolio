import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import { provideRouter, withHashLocation } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { RR_ROUTE_PREFIX } from '@portfolio/feature-rr';
import { appRoutes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: RR_ROUTE_PREFIX, useValue: '' },
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    // Hash routing is required for Chrome extensions
    provideRouter(appRoutes, withHashLocation()),
    provideHttpClient(),
  ],
};
