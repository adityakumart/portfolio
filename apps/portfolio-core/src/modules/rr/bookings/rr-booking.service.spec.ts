import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../common/rr-db.util', () => ({
  RRDb: {
    getBookingsCol: vi.fn(),
    getVehiclesCol: vi.fn(),
    getEmployeesCol: vi.fn(),
  },
}));

vi.mock('../logs/rr-log.service', () => ({
  RRLogService: {
    logActivity: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../whatsapp/rr-whatsapp.service', () => ({
  RRWhatsAppService: {
    getConfig: vi.fn().mockResolvedValue({
      generalSettings: {
        sendAutomaticReserveConfirmation: false,
        sendAutomaticNewBooking: false,
        sendAutomaticEndBookingInvoice: false,
      },
    }),
    sendBookingNotification: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../customers/billing.service', () => ({
  BillingService: {
    recordCustomerBooking: vi.fn().mockResolvedValue(undefined),
  },
}));

import { RRBookingService } from './rr-booking.service';
import { RRDb } from '../common/rr-db.util';

function createBaseBookingPayload(pickupDateTime: string, returnDateTime: string) {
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

describe('RRBookingService - Role-based backdated booking enforcement', () => {
  const pastPickup = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const anotherPastPickup = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  const futurePickup = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
  const futureReturn = new Date(Date.now() + 26 * 3600 * 1000).toISOString();

  let mockBookingsCol: {
    findOne: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
    countDocuments: ReturnType<typeof vi.fn>;
    insertOne: ReturnType<typeof vi.fn>;
    updateOne: ReturnType<typeof vi.fn>;
  };
  let mockVehiclesCol: {
    findOne: ReturnType<typeof vi.fn>;
    updateOne: ReturnType<typeof vi.fn>;
  };
  let mockEmployeesCol: {
    findOne: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockBookingsCol = {
      findOne: vi.fn().mockResolvedValue(null),
      find: vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([]) }),
      countDocuments: vi.fn().mockResolvedValue(10),
      insertOne: vi.fn().mockResolvedValue({ acknowledged: true }),
      updateOne: vi.fn().mockResolvedValue({ acknowledged: true }),
    };

    mockVehiclesCol = {
      findOne: vi.fn().mockResolvedValue({
        regNo: 'AP-05-AA-1234',
        name: 'Swift Dzire',
        manufacturer: 'Maruti Suzuki',
        status: 'available',
      }),
      updateOne: vi.fn().mockResolvedValue({ acknowledged: true }),
    };

    mockEmployeesCol = {
      findOne: vi.fn().mockResolvedValue({
        id: 'RRA002',
        firstName: 'Desk',
        lastName: 'Agent',
        role: 'employee',
      }),
    };

    vi.mocked(RRDb.getBookingsCol).mockResolvedValue(mockBookingsCol as never);
    vi.mocked(RRDb.getVehiclesCol).mockResolvedValue(mockVehiclesCol as never);
    vi.mocked(RRDb.getEmployeesCol).mockResolvedValue(mockEmployeesCol as never);
  });

  describe('createBooking', () => {
    it('rejects backdated pickupDateTime for employee role', async () => {
      const payload = createBaseBookingPayload(pastPickup, futureReturn);

      await expect(
        RRBookingService.createBooking(payload, 'RRA002', 'employee'),
      ).rejects.toThrow(
        'Backdated bookings are allowed for Manager and Admin roles only. Employees cannot select dates in the past.',
      );
      expect(mockBookingsCol.insertOne).not.toHaveBeenCalled();
    });

    it('rejects invalid pickupDateTime format for employee role', async () => {
      const payload = createBaseBookingPayload('not-a-valid-date', futureReturn);

      await expect(
        RRBookingService.createBooking(payload, 'RRA002', 'employee'),
      ).rejects.toThrow('Invalid pickupDateTime format.');
      expect(mockBookingsCol.insertOne).not.toHaveBeenCalled();
    });

    it('allows current or future pickupDateTime for employee role', async () => {
      const payload = createBaseBookingPayload(futurePickup, futureReturn);

      const created = await RRBookingService.createBooking(payload, 'RRA002', 'employee');
      expect(created.id).toBe('RRB011');
      expect(mockBookingsCol.insertOne).toHaveBeenCalledTimes(1);
    });

    it('allows backdated pickupDateTime for manager and admin roles', async () => {
      const payload = createBaseBookingPayload(pastPickup, futureReturn);

      const managerCreated = await RRBookingService.createBooking(payload, 'RRA003', 'manager');
      expect(managerCreated.id).toBe('RRB011');

      const adminCreated = await RRBookingService.createBooking(payload, 'RRA001', 'admin');
      expect(adminCreated.id).toBe('RRB011');
      expect(mockBookingsCol.insertOne).toHaveBeenCalledTimes(2);
    });
  });

  describe('updateBooking', () => {
    beforeEach(() => {
      const existingBooking = {
        id: 'RRB101',
        vehicleRegNo: 'AP-05-AA-1234',
        pickupDateTime: pastPickup,
        returnDateTime: futureReturn,
        status: 'active',
        finalRentalAmount: '3000',
        amountPaid: '1000',
        renterFirstName: 'Suresh',
        renterSecondName: 'Varma',
      };
      mockBookingsCol.findOne.mockResolvedValue(existingBooking);
    });

    it('allows employee to modify non-date fields when existing past pickupDateTime is unchanged', async () => {
      const updated = await RRBookingService.updateBooking(
        'RRB101',
        { pickupDateTime: pastPickup, amountPaid: '1500' },
        'RRA002',
        'employee',
      );
      expect(updated).toBeTruthy();
      expect(mockBookingsCol.updateOne).toHaveBeenCalledTimes(1);
    });

    it('rejects employee changing pickupDateTime to a different past date', async () => {
      await expect(
        RRBookingService.updateBooking(
          'RRB101',
          { pickupDateTime: anotherPastPickup },
          'RRA002',
          'employee',
        ),
      ).rejects.toThrow(
        'Backdated bookings are allowed for Manager and Admin roles only. Employees cannot select dates in the past.',
      );
      expect(mockBookingsCol.updateOne).not.toHaveBeenCalled();
    });

    it('allows manager and admin to change pickupDateTime to a past date', async () => {
      await RRBookingService.updateBooking(
        'RRB101',
        { pickupDateTime: anotherPastPickup },
        'RRA003',
        'manager',
      );
      await RRBookingService.updateBooking(
        'RRB101',
        { pickupDateTime: anotherPastPickup },
        'RRA001',
        'admin',
      );
      expect(mockBookingsCol.updateOne).toHaveBeenCalledTimes(2);
    });
  });

  describe('getBookings - role-based historical log scoping', () => {
    let findMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      const toArrayMock = vi.fn().mockResolvedValue([]);
      const limitMock = vi.fn().mockReturnValue({ toArray: toArrayMock });
      const skipMock = vi.fn().mockReturnValue({ limit: limitMock });
      const sortMock = vi.fn().mockReturnValue({ skip: skipMock, limit: limitMock });
      findMock = vi.fn().mockReturnValue({ toArray: toArrayMock, sort: sortMock });
      mockBookingsCol.find = findMock;
      mockBookingsCol.countDocuments.mockResolvedValue(0);
    });

    it('returns unscoped historical bookings for admin and manager roles', async () => {
      await RRBookingService.getBookings(
        { status: 'completed,cancelled', page: 1, limit: 10 },
        'RRA001',
        'admin',
      );
      const adminQuery = findMock.mock.calls.at(-1)?.[0];
      expect(JSON.stringify(adminQuery)).not.toContain('bookedBy');
      expect(JSON.stringify(adminQuery)).not.toContain('endedBy');

      await RRBookingService.getBookings(
        { status: 'completed,cancelled', page: 1, limit: 10 },
        'RRA003',
        'manager',
      );
      const managerQuery = findMock.mock.calls.at(-1)?.[0];
      expect(JSON.stringify(managerQuery)).not.toContain('bookedBy');
      expect(JSON.stringify(managerQuery)).not.toContain('endedBy');
    });

    it('restricts historical bookings for employee to bookedBy or endedBy current user', async () => {
      await RRBookingService.getBookings(
        { status: 'completed,cancelled', page: 1, limit: 10 },
        'RRA002',
        'employee',
      );
      const employeeQuery = findMock.mock.calls.at(-1)?.[0] as { $and?: unknown[] };
      expect(employeeQuery.$and).toContainEqual({
        $or: [{ bookedBy: 'RRA002' }, { endedBy: 'RRA002' }],
      });

      await RRBookingService.getBookings(
        { history: 'true', page: 1, limit: 10 },
        'RRA002',
        'employee',
      );
      const employeeHistoryFlagQuery = findMock.mock.calls.at(-1)?.[0] as { $and?: unknown[] };
      expect(employeeHistoryFlagQuery.$and).toContainEqual({
        $or: [{ bookedBy: 'RRA002' }, { endedBy: 'RRA002' }],
      });
    });
  });
});
