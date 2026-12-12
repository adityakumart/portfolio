import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../common/utils/db/mongodb', () => ({
  connectToRRDatabase: vi.fn(),
}));

import { DEFAULT_RR_WHATSAPP_CONFIG } from '@portfolio/shared-types';
import { RRBookingService } from './rr-booking.service';
import { RRDb } from '../common/rr-db.util';
import { RRLogService } from '../logs/rr-log.service';
import { BillingService } from '../customers/billing.service';
import { RRWhatsAppService } from '../whatsapp/rr-whatsapp.service';

function createBookingPayload(pickupDateTime: string, returnDateTime: string) {
  return {
    vehicleRegNo: 'AP-05-AA-1234',
    vehicleName: 'Swift Dzire',
    vehicleManufacturer: 'Maruti Suzuki',
    vehicleModel: '2024',
    pickupDateTime,
    returnDateTime,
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
    guarPhone: '9876543211',
    guarAddress: 'Kakinada',
    travelPurpose: 'Trip',
    travelFrom: 'Hub',
    travelTo: 'Beach',
    totalKmLimit: '300',
    depositType: 'cash' as const,
    finalRentalAmount: '3000',
    amountPaid: '1000',
    pendingAmount: '2000',
    status: 'active' as const,
  };
}

describe('RRBookingService - WhatsApp dialog opt-in & update dispatch', () => {
  const futurePickup = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
  const futureReturn = new Date(Date.now() + 26 * 3600 * 1000).toISOString();

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(RRLogService, 'logActivity').mockResolvedValue(undefined as never);
    vi.spyOn(BillingService, 'recordCustomerBooking').mockResolvedValue(undefined as never);
  });

  it('strips sendWhatsAppNotification from persisted booking and skips dispatch when false on createBooking', async () => {
    const insertOne = vi.fn().mockResolvedValue({ acknowledged: true });
    vi.spyOn(RRDb, 'getBookingsCol').mockResolvedValue({
      findOne: vi.fn().mockResolvedValue(null),
      find: vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([]) }),
      countDocuments: vi.fn().mockResolvedValue(5),
      insertOne,
    } as never);
    vi.spyOn(RRDb, 'getVehiclesCol').mockResolvedValue({
      findOne: vi.fn().mockResolvedValue({
        regNo: 'AP-05-AA-1234',
        name: 'Swift Dzire',
        manufacturer: 'Maruti Suzuki',
        status: 'available',
      }),
      updateOne: vi.fn().mockResolvedValue({ acknowledged: true }),
    } as never);
    vi.spyOn(RRDb, 'getEmployeesCol').mockResolvedValue({
      findOne: vi.fn().mockResolvedValue({
        id: 'RRA001',
        firstName: 'Admin',
        lastName: 'User',
        role: 'admin',
      }),
    } as never);

    vi.spyOn(RRWhatsAppService, 'getConfig').mockResolvedValue(DEFAULT_RR_WHATSAPP_CONFIG);
    const sendSpy = vi
      .spyOn(RRWhatsAppService, 'sendBookingNotification')
      .mockResolvedValue({ success: true, provider: 'manual_only', message: 'ok', compiledText: '', directWhatsAppUrl: '' });

    const payload = {
      ...createBookingPayload(futurePickup, futureReturn),
      sendWhatsAppNotification: false,
    };
    const created = await RRBookingService.createBooking(payload, 'RRA001', 'admin');

    expect((created as unknown as Record<string, unknown>)['sendWhatsAppNotification']).toBeUndefined();
    expect(insertOne).toHaveBeenCalledTimes(1);
    await new Promise((r) => setTimeout(r, 15));
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it('dispatches booking_updated on updateBooking save when enabled and skips when sendWhatsAppNotification is false', async () => {
    const existingBooking = {
      ...createBookingPayload(futurePickup, futureReturn),
      id: 'RRB009',
      status: 'active' as const,
    };
    const updateOne = vi.fn().mockResolvedValue({ acknowledged: true });
    vi.spyOn(RRDb, 'getBookingsCol').mockResolvedValue({
      findOne: vi.fn().mockResolvedValue(existingBooking),
      find: vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([]) }),
      updateOne,
    } as never);
    vi.spyOn(RRDb, 'getVehiclesCol').mockResolvedValue({
      findOne: vi.fn().mockResolvedValue(null),
      updateOne: vi.fn().mockResolvedValue({ acknowledged: true }),
    } as never);
    vi.spyOn(RRDb, 'getEmployeesCol').mockResolvedValue({
      findOne: vi.fn().mockResolvedValue({ id: 'RRA001', firstName: 'Admin', lastName: 'User', role: 'admin' }),
    } as never);

    vi.spyOn(RRWhatsAppService, 'getConfig').mockResolvedValue(DEFAULT_RR_WHATSAPP_CONFIG);
    const sendSpy = vi
      .spyOn(RRWhatsAppService, 'sendBookingNotification')
      .mockResolvedValue({ success: true, provider: 'manual_only', message: 'ok', compiledText: '', directWhatsAppUrl: '' });

    await RRBookingService.updateBooking(
      'RRB009',
      { pendingAmount: '500', sendWhatsAppNotification: true },
      'RRA001',
      'admin',
    );
    await new Promise((r) => setTimeout(r, 15));
    expect(sendSpy).toHaveBeenCalledWith(
      'RRB009',
      'booking_updated',
      expect.objectContaining({ isAutomated: true }),
    );
    const setPayload = updateOne.mock.calls[0][1].$set as Record<string, unknown>;
    expect(setPayload['sendWhatsAppNotification']).toBeUndefined();

    sendSpy.mockClear();
    await RRBookingService.updateBooking(
      'RRB009',
      { pendingAmount: '250', sendWhatsAppNotification: false },
      'RRA001',
      'admin',
    );
    await new Promise((r) => setTimeout(r, 15));
    expect(sendSpy).not.toHaveBeenCalled();
  });
});
