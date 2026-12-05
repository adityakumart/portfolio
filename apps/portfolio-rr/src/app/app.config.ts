import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideSpartanHlm } from '@spartan-ng/hel/utils';
import { provideHlmDatePickerConfig } from '@spartan-ng/hel/date-picker';
import { RR_ROUTE_PREFIX } from '@portfolio/feature-rr';
import { errorInterceptor } from '@portfolio/interceptors';
import { provideNetworkToast } from '../../../portfolio/src/app/shared/components/network-toast/network-toast.provider';
import {
  formatToIndianDate,
  parseIndianDate,
} from '../../../portfolio/src/app/shared/pipes/indian-date.pipe';
import { appRoutes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideSpartanHlm(),
    provideNetworkToast(),
    provideHlmDatePickerConfig<Date>({
      formatDate: (date: Date) => formatToIndianDate(date),
      formatInputDate: (date: Date) => formatToIndianDate(date),
      parseDate: (value: string) => parseIndianDate(value),
      autoCloseOnSelect: true,
    }),
    { provide: RR_ROUTE_PREFIX, useValue: '' },
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideRouter(appRoutes),
    provideHttpClient(withFetch(), withInterceptors([errorInterceptor])),
    provideAnimationsAsync(),
  ],
};
