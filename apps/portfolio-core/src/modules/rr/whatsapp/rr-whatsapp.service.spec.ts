import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as jwt from 'jsonwebtoken';

vi.mock('../../../common/utils/db/mongodb', () => ({
  connectToDatabase: vi.fn(),
  getDatabase: vi.fn(),
}));
vi.mock('../../../common/config/security', () => ({
  getJwtSecret: () => 'unit-test-jwt-secret',
}));

import { DEFAULT_RR_WHATSAPP_CONFIG, IBooking } from '@portfolio/shared-types';
import {
  buildWhatsAppDirectUrl,
  extractBookingPlaceholders,
  interpolateTemplate,
  sanitizeWhatsAppPhone,
} from './rr-template-interpolator.util';
import { RRWhatsAppService } from './rr-whatsapp.service';
import { RRDb } from '../common/rr-db.util';
import { getJwtSecret } from '../../../common/config/security';

const MOCK_BOOKING: IBooking = {
  id: 'RRB-1001',
  vehicleRegNo: 'AP-05-AA-1234',
  vehicleName: 'Swift Dzire',
  vehicleManufacturer: 'Maruti Suzuki',
  vehicleModel: '2024',
  pickupDateTime: new Date(Date.now() + 10 * 3600 * 1000).toISOString(),
  returnDateTime: new Date(Date.now() + 34 * 3600 * 1000).toISOString(),
  durationDays: '1',
  durationHours: '0',
  totalRentalAmount: '3000',
  extraKmPrice: '12',
  extraHourPrice: '150',
  renterFirstName: 'Suresh',
  renterSecondName: 'Varma',
  renterFatherName: 'Raju Varma',
  renterAadhar: '123456789012',
  renterDL: 'AP0520200001234',
  renterPhone: '9876543210',
  renterAddress: 'Kakinada',
  guarFirstName: 'Kiran',
  guarSecondName: 'Kumar',
  guarFatherName: 'Rao',
  guarAadhar: '987654321098',
  guarPhone: '9123456780',
  guarAddress: 'Kakinada',
  depositType: 'cash',
  finalRentalAmount: '3000',
  amountPaid: '1500',
  pendingAmount: '1500',
  status: 'reserved',
};

describe('RR WhatsApp Template Interpolator & Service', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('sanitizes 10-digit phone numbers with country code prefix and builds wa.me URL', () => {
    expect(sanitizeWhatsAppPhone('98765-43210', '+91')).toBe('919876543210');
    expect(sanitizeWhatsAppPhone('+91 9876543210', '+91')).toBe('919876543210');
    const url = buildWhatsAppDirectUrl('9876543210', 'Hello RoadReady!', '+91');
    expect(url).toBe('https://api.whatsapp.com/send?phone=919876543210&text=Hello%20RoadReady!');
  });

  it('interpolates booking placeholders and company metadata accurately', () => {
    const vars = extractBookingPlaceholders(
      MOCK_BOOKING,
      DEFAULT_RR_WHATSAPP_CONFIG,
      'https://roadready.test/user/rr/invoice/tok123',
    );
    const msg = interpolateTemplate(
      'Hi {{customerName}}, #{{bookingId}} ({{vehicleRegNo}}) due ₹{{pendingAmount}} link {{invoiceLink}}',
      vars,
    );
    expect(msg).toBe(
      'Hi Suresh Varma, #RRB-1001 (AP-05-AA-1234) due ₹1500 link https://roadready.test/user/rr/invoice/tok123',
    );
  });

  it('normalizes referer/origin URLs for 24h invoice tokens and detects expired tokens', () => {
    const tokenInfo = RRWhatsAppService.generate24HrInvoiceToken(
      'RRB-1001',
      '9876543210',
      'https://fleet.example.com/user/rr/dashboard?tab=active',
    );
    expect(tokenInfo.fullUrl).toMatch(
      /^https:\/\/fleet\.example\.com\/user\/rr\/invoice\/.+/,
    );

    const validResult = RRWhatsAppService.verifyInvoiceToken(tokenInfo.token);
    expect(validResult.valid).toBe(true);
    expect(validResult.bookingId).toBe('RRB-1001');

    const standaloneToken = RRWhatsAppService.generate24HrInvoiceToken(
      'RRB-1001',
      '9876543210',
      'https://royal-rentals.vercel.app',
      '',
    );
    expect(standaloneToken.fullUrl).toMatch(
      /^https:\/\/royal-rentals\.vercel\.app\/invoice\/.+/,
    );

    const sanitizedFallbackToken = RRWhatsAppService.generate24HrInvoiceToken(
      'RRB-1001',
      '9876543210',
      'https://fleet.example.com',
      'https://evil.example.com',
    );
    expect(sanitizedFallbackToken.fullUrl).toMatch(
      /^https:\/\/fleet\.example\.com\/user\/rr\/invoice\/.+/,
    );

    const expiredToken = jwt.sign(
      {
        bookingId: 'RRB-1001',
        phone: '9876543210',
        type: 'rr_invoice',
        exp: Math.floor(Date.now() / 1000) - 60,
      },
      getJwtSecret(),
    );
    const expiredResult = RRWhatsAppService.verifyInvoiceToken(expiredToken);
    expect(expiredResult.valid).toBe(false);
    expect(expiredResult.isExpired).toBe(true);
  });

  it('keeps manual reserve_intimation and active_reminder sends isolated from automated scheduler slots', async () => {
    const updateOne = vi.fn().mockResolvedValue({ modifiedCount: 1 });
    const insertOne = vi.fn().mockResolvedValue({ insertedId: 'log-1' });

    vi.spyOn(RRDb, 'getBookingsCol').mockResolvedValue({
      findOne: vi.fn().mockResolvedValue(MOCK_BOOKING),
      updateOne,
    } as never);
    vi.spyOn(RRDb, 'getLogsCol').mockResolvedValue({ insertOne } as never);
    vi.spyOn(RRWhatsAppService, 'getConfig').mockResolvedValue(DEFAULT_RR_WHATSAPP_CONFIG);
    vi.spyOn(RRWhatsAppService, 'dispatchViaGateway').mockResolvedValue({
      success: true,
      provider: 'manual_only',
      messageId: 'manual_1',
    });

    await RRWhatsAppService.sendBookingNotification('RRB-1001', 'reserve_intimation', {
      isAutomated: false,
      sentBy: 'RRA002',
      sentByName: 'Desk Agent',
    });

    expect(updateOne).toHaveBeenCalledTimes(1);
    const manualSet = updateOne.mock.calls[0][1].$set as Record<string, unknown>;
    expect(manualSet['notifications.reserveIntimation12hSentAt']).toBeUndefined();
    expect(manualSet['notifications.reserveIntimation4hSentAt']).toBeUndefined();
    expect(manualSet['notifications.lastManualNotificationType']).toBe('reserve_intimation');

    await RRWhatsAppService.sendBookingNotification('RRB-1001', 'reserve_intimation', {
      isAutomated: true,
      automatedSlot: '12h_reserve',
      sentByName: 'Scheduler',
    });

    const autoSet = updateOne.mock.calls[1][1].$set as Record<string, unknown>;
    expect(autoSet['notifications.reserveIntimation12hSentAt']).toBeTruthy();
    expect(autoSet['notifications.reserveIntimation4hSentAt']).toBeUndefined();
  });

  it('does not mark automated slots as sent when gateway dispatch fails', async () => {
    const updateOne = vi.fn().mockResolvedValue({ modifiedCount: 1 });
    const insertOne = vi.fn().mockResolvedValue({ insertedId: 'log-2' });

    vi.spyOn(RRDb, 'getBookingsCol').mockResolvedValue({
      findOne: vi.fn().mockResolvedValue({ ...MOCK_BOOKING, status: 'active' }),
      updateOne,
    } as never);
    vi.spyOn(RRDb, 'getLogsCol').mockResolvedValue({ insertOne } as never);
    vi.spyOn(RRWhatsAppService, 'getConfig').mockResolvedValue(DEFAULT_RR_WHATSAPP_CONFIG);
    vi.spyOn(RRWhatsAppService, 'dispatchViaGateway').mockResolvedValue({
      success: false,
      provider: 'meta_cloud',
      error: 'Network timeout',
    });

    const result = await RRWhatsAppService.sendBookingNotification('RRB-1001', 'active_reminder', {
      isAutomated: true,
      automatedSlot: '4h_return',
    });

    expect(result.success).toBe(false);
    expect(updateOne).not.toHaveBeenCalled();
  });

  it('checks both template.enabled and generalSettings auto flags in isAutoTriggerEnabled', () => {
    const cfg: typeof DEFAULT_RR_WHATSAPP_CONFIG = JSON.parse(JSON.stringify(DEFAULT_RR_WHATSAPP_CONFIG));
    expect(RRWhatsAppService.isAutoTriggerEnabled(cfg, 'new_booking')).toBe(true);

    cfg.generalSettings.sendAutomaticNewBooking = false;
    expect(RRWhatsAppService.isAutoTriggerEnabled(cfg, 'new_booking')).toBe(false);

    cfg.generalSettings.sendAutomaticNewBooking = true;
    cfg.templates.new_booking.enabled = false;
    expect(RRWhatsAppService.isAutoTriggerEnabled(cfg, 'new_booking')).toBe(false);
  });

  it('backfills undefined dashboardCards on legacy configs while preserving explicit empty arrays', async () => {
    const legacyCfg = JSON.parse(JSON.stringify(DEFAULT_RR_WHATSAPP_CONFIG));
    delete legacyCfg.templates.active_reminder.dashboardCards;
    legacyCfg.templates.pending_payment.dashboardCards = [];

    const updateOne = vi.fn().mockResolvedValue({ modifiedCount: 1 });
    vi.spyOn(RRDb, 'getSettingsCol').mockResolvedValue({
      findOne: vi.fn().mockResolvedValue(legacyCfg),
      updateOne,
    } as never);

    const loaded = await RRWhatsAppService.getConfig();
    expect(loaded.templates.active_reminder.dashboardCards).toEqual(['bookings']);
    expect(loaded.templates.pending_payment.dashboardCards).toEqual([]);
    expect(updateOne).toHaveBeenCalledTimes(1);
  });

  it('supports booking_updated template defaults, legacy generalSettings backfill, and saveConfig global-off sync', async () => {
    expect(DEFAULT_RR_WHATSAPP_CONFIG.templates.booking_updated).toBeDefined();
    expect(DEFAULT_RR_WHATSAPP_CONFIG.generalSettings.sendAutomaticBookingUpdate).toBe(true);

    const legacyCfg = JSON.parse(JSON.stringify(DEFAULT_RR_WHATSAPP_CONFIG));
    delete legacyCfg.generalSettings.sendAutomaticBookingUpdate;
    delete legacyCfg.templates.booking_updated;

    const updateOne = vi.fn().mockResolvedValue({ modifiedCount: 1 });
    vi.spyOn(RRDb, 'getSettingsCol').mockResolvedValue({
      findOne: vi.fn().mockResolvedValue(legacyCfg),
      updateOne,
    } as never);

    const loaded = await RRWhatsAppService.getConfig();
    expect(loaded.generalSettings.sendAutomaticBookingUpdate).toBe(true);
    expect(loaded.templates.booking_updated).toBeDefined();
    expect(RRWhatsAppService.isAutoTriggerEnabled(loaded, 'booking_updated')).toBe(true);

    const saved = await RRWhatsAppService.saveConfig(
      {
        generalSettings: {
          ...loaded.generalSettings,
          sendAutomaticBookingUpdate: false,
        },
      },
      'RRA001',
    );
    expect(saved.generalSettings.sendAutomaticBookingUpdate).toBe(false);
    expect(saved.templates.booking_updated.enabled).toBe(false);
    expect(RRWhatsAppService.isAutoTriggerEnabled(saved, 'booking_updated')).toBe(false);
  });
});
