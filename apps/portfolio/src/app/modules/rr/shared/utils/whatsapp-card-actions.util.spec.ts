import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import { DEFAULT_RR_WHATSAPP_CONFIG, IRRWhatsAppConfig } from '@portfolio/shared-types';
import { resolveCardWhatsAppActions } from './whatsapp-card-actions.util';

describe('WhatsApp Dashboard Card Actions Resolver', () => {
  it('falls back to default card action when dashboardCards is empty', () => {
    const actions = resolveCardWhatsAppActions(
      DEFAULT_RR_WHATSAPP_CONFIG,
      'bookings',
      ['active_reminder'],
    );
    expect(actions.map((a) => a.id)).toEqual(['active_reminder']);
  });

  it('returns templates explicitly assigned to the dashboard card in Admin config', () => {
    const cfg: IRRWhatsAppConfig = JSON.parse(JSON.stringify(DEFAULT_RR_WHATSAPP_CONFIG));
    cfg.templates.active_reminder.dashboardCards = ['bookings'];
    cfg.templates.pending_payment.dashboardCards = ['bookings', 'payments'];

    const bookingActions = resolveCardWhatsAppActions(cfg, 'bookings', ['active_reminder']);
    expect(bookingActions.map((a) => a.id)).toEqual(['active_reminder', 'pending_payment']);

    const paymentActions = resolveCardWhatsAppActions(cfg, 'payments', ['pending_payment']);
    expect(paymentActions.map((a) => a.id)).toEqual(['pending_payment']);
  });
});
