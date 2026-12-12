import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../common/utils/db/mongodb', () => ({
  connectToDatabase: vi.fn(),
  getDatabase: vi.fn(),
}));
vi.mock('../../../common/config/security', () => ({
  getJwtSecret: () => 'unit-test-jwt-secret',
}));

import { DEFAULT_RR_WHATSAPP_CONFIG, IBooking } from '@portfolio/shared-types';
import { RRNotificationSchedulerService } from './rr-notification-scheduler.service';
import { RRWhatsAppService } from './rr-whatsapp.service';
import { RRDb } from '../common/rr-db.util';

function makeBooking(overrides: Partial<IBooking>): IBooking {
  return {
    id: 'RRB-BASE',
    vehicleRegNo: 'AP-05-AA-1234',
    vehicleName: 'Swift Dzire',
    vehicleManufacturer: 'Maruti Suzuki',
    vehicleModel: '2024',
    pickupDateTime: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
    returnDateTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    durationDays: '2',
    durationHours: '0',
    totalRentalAmount: '4000',
    extraKmPrice: '12',
    extraHourPrice: '150',
    renterFirstName: 'Test',
    renterSecondName: 'User',
    renterFatherName: 'Father',
    renterAadhar: '123456789012',
    renterDL: 'AP0520200001234',
    renterPhone: '9876543210',
    renterAddress: 'Kakinada',
    guarFirstName: 'G',
    guarSecondName: 'User',
    guarFatherName: 'GFather',
    guarAadhar: '987654321098',
    guarPhone: '9123456780',
    guarAddress: 'Kakinada',
    depositType: 'cash',
    finalRentalAmount: '4000',
    amountPaid: '4000',
    pendingAmount: '0',
    status: 'active',
    ...overrides,
  };
}

describe('RR Notification Scheduler Service', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('dispatches 4h active reminder, 12h & 4h reserve intimations, and 4h pending dues cadence accurately', async () => {
    const now = Date.now();
    const activeDue4h = makeBooking({
      id: 'RRB-ACTIVE-4H',
      status: 'active',
      returnDateTime: new Date(now + 3.5 * 3600 * 1000).toISOString(),
      pendingAmount: '0',
    });
    const reserved12h = makeBooking({
      id: 'RRB-RES-12H',
      status: 'reserved',
      pickupDateTime: new Date(now + 11.5 * 3600 * 1000).toISOString(),
      returnDateTime: new Date(now + 35.5 * 3600 * 1000).toISOString(),
    });
    const reserved4h = makeBooking({
      id: 'RRB-RES-4H',
      status: 'reserved',
      pickupDateTime: new Date(now + 3.5 * 3600 * 1000).toISOString(),
      returnDateTime: new Date(now + 27.5 * 3600 * 1000).toISOString(),
      notifications: {
        reserveIntimation12hSentAt: new Date(now - 8 * 3600 * 1000).toISOString(),
      },
    });
    const pendingDue = makeBooking({
      id: 'RRB-PENDING-4H',
      status: 'active',
      returnDateTime: new Date(now + 10 * 3600 * 1000).toISOString(),
      pendingAmount: '1200',
      notifications: {
        lastPendingReminderSentAt: new Date(now - 4.2 * 3600 * 1000).toISOString(),
      },
    });
    const pendingPastReturn = makeBooking({
      id: 'RRB-PENDING-PAST',
      status: 'active',
      returnDateTime: new Date(now - 2 * 3600 * 1000).toISOString(),
      pendingAmount: '900',
    });
    const pendingJustStarted = makeBooking({
      id: 'RRB-PENDING-NEW',
      status: 'active',
      pickupDateTime: new Date(now - 30 * 60 * 1000).toISOString(),
      returnDateTime: new Date(now + 24 * 3600 * 1000).toISOString(),
      pendingAmount: '1500',
    });

    const findMock = vi.fn((query: Record<string, unknown>) => {
      let rows: IBooking[] = [];
      if (query['status'] === 'active' && query['notifications.returnReminder4hSentAt']) {
        rows = [activeDue4h];
      } else if (query['status'] === 'reserved') {
        rows = [reserved12h, reserved4h];
      } else if (query['status'] === 'active' && query['pendingAmount']) {
        rows = [pendingDue, pendingPastReturn, pendingJustStarted];
      }
      return { toArray: vi.fn().mockResolvedValue(rows) };
    });

    vi.spyOn(RRDb, 'getBookingsCol').mockResolvedValue({ find: findMock } as never);
    vi.spyOn(RRWhatsAppService, 'getConfig').mockResolvedValue(DEFAULT_RR_WHATSAPP_CONFIG);
    const sendSpy = vi
      .spyOn(RRWhatsAppService, 'sendBookingNotification')
      .mockResolvedValue({
        success: true,
        provider: 'manual_only',
        message: 'ok',
        compiledText: 'msg',
        directWhatsAppUrl: 'https://api.whatsapp.com/send?phone=919876543210&text=msg',
      });

    const stats = await RRNotificationSchedulerService.runAutomatedNotificationSweep();

    expect(stats).toEqual({
      activeRemindersSent: 1,
      reserve12hSent: 1,
      reserve4hSent: 1,
      pendingRemindersSent: 1,
    });

    expect(sendSpy).toHaveBeenCalledWith(
      'RRB-ACTIVE-4H',
      'active_reminder',
      expect.objectContaining({ isAutomated: true, automatedSlot: '4h_return' }),
    );
    expect(sendSpy).toHaveBeenCalledWith(
      'RRB-RES-12H',
      'reserve_intimation',
      expect.objectContaining({ isAutomated: true, automatedSlot: '12h_reserve' }),
    );
    expect(sendSpy).toHaveBeenCalledWith(
      'RRB-RES-4H',
      'reserve_intimation',
      expect.objectContaining({ isAutomated: true, automatedSlot: '4h_reserve' }),
    );
    expect(sendSpy).toHaveBeenCalledWith(
      'RRB-PENDING-4H',
      'pending_payment',
      expect.objectContaining({ isAutomated: true, automatedSlot: '4h_pending' }),
    );
    expect(sendSpy).not.toHaveBeenCalledWith('RRB-PENDING-PAST', expect.anything(), expect.anything());
    expect(sendSpy).not.toHaveBeenCalledWith('RRB-PENDING-NEW', expect.anything(), expect.anything());
  });
});
