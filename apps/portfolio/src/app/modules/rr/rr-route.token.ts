import { InjectionToken } from '@angular/core';

/**
 * Configurable route prefix for RoadReady (`rr`) routes.
 * - Defaults to `'/user/rr'` when embedded inside the `portfolio` application.
 * - Overridden to `''` in standalone RoadReady apps (`portfolio-rr`, `extension-rr`).
 */
export const RR_ROUTE_PREFIX = new InjectionToken<string>('RR_ROUTE_PREFIX', {
  providedIn: 'root',
  factory: () => '/user/rr',
});

export function normalizeRRRoutePrefix(prefix: string): string {
  const trimmed = (prefix || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return '';
  }
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

export function buildRRRoute(prefix: string, subPath = ''): string {
  const normalizedPrefix = normalizeRRRoutePrefix(prefix);
  const cleanSubPath = (subPath || '').trim().replace(/^\/+/, '');
  if (!cleanSubPath) {
    return normalizedPrefix || '/';
  }
  return `${normalizedPrefix}/${cleanSubPath}`;
}

export function matchesRRRoute(prefix: string, currentUrl: string, subPath: string): boolean {
  const cleanUrl = (currentUrl || '').split('?')[0].split('#')[0];
  const target = buildRRRoute(prefix, subPath);
  if (target === '/') {
    return cleanUrl === '/' || cleanUrl === '';
  }
  return cleanUrl === target || cleanUrl.startsWith(`${target}/`);
}
