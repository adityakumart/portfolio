import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import {
  buildRRRoute,
  matchesRRRoute,
  normalizeRRRoutePrefix,
} from '../../rr-route.token';

describe('RR Route Prefix Utilities', () => {
  it('normalizes default and standalone route prefixes', () => {
    expect(normalizeRRRoutePrefix('/user/rr')).toBe('/user/rr');
    expect(normalizeRRRoutePrefix('user/rr/')).toBe('/user/rr');
    expect(normalizeRRRoutePrefix('')).toBe('');
    expect(normalizeRRRoutePrefix('/')).toBe('');
  });

  it('builds prefixed routes for portfolio and root-based routes for portfolio-rr', () => {
    expect(buildRRRoute('/user/rr', '')).toBe('/user/rr');
    expect(buildRRRoute('/user/rr', 'home')).toBe('/user/rr/home');
    expect(buildRRRoute('/user/rr', '/dashboard')).toBe('/user/rr/dashboard');
    expect(buildRRRoute('/user/rr', 'invoice/tok123')).toBe('/user/rr/invoice/tok123');

    expect(buildRRRoute('', '')).toBe('/');
    expect(buildRRRoute('', 'home')).toBe('/home');
    expect(buildRRRoute('', '/login')).toBe('/login');
    expect(buildRRRoute('', '/dashboard')).toBe('/dashboard');
    expect(buildRRRoute('', 'booking/list')).toBe('/booking/list');
    expect(buildRRRoute('', 'invoice/tok123')).toBe('/invoice/tok123');
  });

  it('matches active RR sub-routes accurately without substring false positives', () => {
    expect(matchesRRRoute('', '/feedback', 'feedback')).toBe(true);
    expect(matchesRRRoute('', '/feedback/manage', 'feedback')).toBe(true);
    expect(matchesRRRoute('', '/feedback', 'feedback/manage')).toBe(false);
    expect(matchesRRRoute('', '/announcements?tab=1', 'announcements')).toBe(true);
    expect(matchesRRRoute('/user/rr', '/user/rr/employee/list', 'employee')).toBe(true);
    expect(matchesRRRoute('/user/rr', '/user/rr/dashboard', 'employee')).toBe(false);
  });
});
