import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DEFAULT_RR_WHATSAPP_CONFIG, IRRWhatsAppConfig } from '@portfolio/shared-types';
import { toast } from '@spartan-ng/hel/sonner';
import {
  isWhatsAppAutoSendEnabled,
  notifyPostBookingWhatsApp,
  resolveActiveBookingTabWhatsAppActions,
  resolveCardWhatsAppActions,
  resolveDialogWhatsAppOptIn,
} from './whatsapp-card-actions.util';

describe('WhatsApp Dashboard Card Actions Resolver', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('pre-assigns default dashboardCards for active, reserved, and pending payment reminders', () => {
    expect(DEFAULT_RR_WHATSAPP_CONFIG.templates.active_reminder.dashboardCards).toEqual(['bookings']);
    expect(DEFAULT_RR_WHATSAPP_CONFIG.templates.reserve_intimation.dashboardCards).toEqual(['reserved']);
    expect(DEFAULT_RR_WHATSAPP_CONFIG.templates.pending_payment.dashboardCards).toEqual(['payments']);
    expect(DEFAULT_RR_WHATSAPP_CONFIG.templates.new_booking.dashboardCards).toEqual([]);
    expect(DEFAULT_RR_WHATSAPP_CONFIG.templates.reserve_booking.dashboardCards).toEqual([]);
    expect(DEFAULT_RR_WHATSAPP_CONFIG.templates.end_booking_invoice.dashboardCards).toEqual([]);
  });

  it('falls back to default card action when dashboardCards is empty', () => {
    const cfg: IRRWhatsAppConfig = JSON.parse(JSON.stringify(DEFAULT_RR_WHATSAPP_CONFIG));
    cfg.templates.active_reminder.dashboardCards = [];

    const actions = resolveCardWhatsAppActions(cfg, 'bookings', ['active_reminder']);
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

  it('resolves both return reminder and pending dues (deduplicated) for Active Rentals with pending amount', () => {
    const paidActions = resolveActiveBookingTabWhatsAppActions(DEFAULT_RR_WHATSAPP_CONFIG, {
      pendingAmount: '0',
    });
    expect(paidActions.map((a) => a.id)).toEqual(['active_reminder']);

    const dueActions = resolveActiveBookingTabWhatsAppActions(DEFAULT_RR_WHATSAPP_CONFIG, {
      pendingAmount: '1500',
    });
    expect(dueActions.map((a) => a.id)).toEqual(['active_reminder', 'pending_payment']);
  });

  it('suppresses post-booking WhatsApp toast when autoSendEnabled is false in preview', async () => {
    const toastSpy = vi.spyOn(toast, 'info').mockImplementation(() => '');
    const getWhatsAppPreview = vi.fn().mockResolvedValue({
      success: true,
      provider: 'meta_cloud',
      directWhatsAppUrl: 'https://api.whatsapp.com/send?phone=919876543210&text=hi',
      phone: '9876543210',
      customerName: 'Suresh Varma',
      autoSendEnabled: false,
    });

    await notifyPostBookingWhatsApp(
      { getWhatsAppPreview },
      { id: 'RRB-1001', renterFirstName: 'Suresh', renterSecondName: 'Varma', renterPhone: '9876543210' },
      'new_booking',
    );
    expect(toastSpy).not.toHaveBeenCalled();

    getWhatsAppPreview.mockResolvedValueOnce({
      success: true,
      provider: 'meta_cloud',
      directWhatsAppUrl: 'https://api.whatsapp.com/send?phone=919876543210&text=hi',
      phone: '9876543210',
      customerName: 'Suresh Varma',
      autoSendEnabled: true,
    });

    await notifyPostBookingWhatsApp(
      { getWhatsAppPreview },
      { id: 'RRB-1001', renterFirstName: 'Suresh', renterSecondName: 'Varma', renterPhone: '9876543210' },
      'new_booking',
    );
    expect(toastSpy).toHaveBeenCalledTimes(1);
  });

  it('resolves dialog WhatsApp opt-in state from Admin global rules and hides when disabled', async () => {
    const cfg: IRRWhatsAppConfig = JSON.parse(JSON.stringify(DEFAULT_RR_WHATSAPP_CONFIG));
    expect(isWhatsAppAutoSendEnabled(cfg, 'booking_updated')).toBe(true);

    cfg.generalSettings.sendAutomaticBookingUpdate = false;
    expect(isWhatsAppAutoSendEnabled(cfg, 'booking_updated')).toBe(false);

    const enabledOptIn = await resolveDialogWhatsAppOptIn(
      { getWhatsAppConfig: vi.fn().mockResolvedValue(DEFAULT_RR_WHATSAPP_CONFIG) },
      'booking_updated',
    );
    expect(enabledOptIn).toBe(true);

    const disabledOptIn = await resolveDialogWhatsAppOptIn(
      { getWhatsAppConfig: vi.fn().mockResolvedValue(cfg) },
      'booking_updated',
    );
    expect(disabledOptIn).toBe(false);

    const errorOptIn = await resolveDialogWhatsAppOptIn(
      { getWhatsAppConfig: vi.fn().mockRejectedValue(new Error('Network error')) },
      'new_booking',
    );
    expect(errorOptIn).toBe(false);
  });
});
