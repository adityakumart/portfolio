import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../common/rr-db.util', () => ({
  RRDb: {
    getVehiclesCol: vi.fn(),
    getBookingsCol: vi.fn(),
    getSettingsCol: vi.fn(),
  },
}));

vi.mock('../logs/rr-log.service', () => ({
  RRLogService: {
    logActivity: vi.fn().mockResolvedValue(undefined),
  },
}));

import {
  RRVehicleService,
  getMsUntilNextDailyMaintenanceRun,
} from './rr-vehicle.service';
import { RRDb } from '../common/rr-db.util';
import { RRLogService } from '../logs/rr-log.service';

describe('RRVehicleService - Maintenance Release Batch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    RRVehicleService.stopMaintenanceReleaseBatch();
  });

  it('releases maintenance vehicles whose availableBy is today or earlier and keeps future ones in service', async () => {
    const referenceDate = new Date('2026-12-05T10:00:00.000Z'); // 2026-12-05 15:30 IST

    const maintenanceVehicles = [
      {
        regNo: 'AP-05-DUE-TODAY',
        manufacturer: 'Mahindra',
        name: 'Scorpio N',
        status: 'maintenance',
        availableBy: '2026-12-05',
      },
      {
        regNo: 'AP-05-DUE-PAST',
        manufacturer: 'Tata',
        name: 'Harrier',
        status: 'maintenance',
        availableBy: '2026-12-03',
      },
      {
        regNo: 'AP-05-DUE-DMY',
        manufacturer: 'Hyundai',
        name: 'Creta',
        status: 'maintenance',
        nextAvailableDate: '04-12-2026',
      },
      {
        regNo: 'AP-05-FUTURE',
        manufacturer: 'Toyota',
        name: 'Innova',
        status: 'maintenance',
        availableBy: '2026-12-10',
      },
      {
        regNo: 'AP-05-NODATE',
        manufacturer: 'Maruti',
        name: 'Ertiga',
        status: 'maintenance',
        availableBy: null,
      },
    ];

    const settingsFindOneMock = vi.fn().mockResolvedValue(null);
    const settingsUpdateOneMock = vi.fn().mockResolvedValue({ acknowledged: true });
    vi.mocked(RRDb.getSettingsCol).mockResolvedValue({
      findOne: settingsFindOneMock,
      updateOne: settingsUpdateOneMock,
    } as never);

    const updateOneMock = vi.fn().mockResolvedValue({ modifiedCount: 1 });
    const toArrayMock = vi.fn().mockResolvedValue(maintenanceVehicles);
    const findMock = vi.fn().mockReturnValue({ toArray: toArrayMock });

    vi.mocked(RRDb.getVehiclesCol).mockResolvedValue({
      find: findMock,
      updateOne: updateOneMock,
    } as never);

    const result = await RRVehicleService.releaseDueMaintenanceVehicles(referenceDate);

    expect(findMock).toHaveBeenCalledWith({
      status: 'maintenance',
      isDeleted: { $ne: true },
    });

    expect(result).toEqual({
      releasedCount: 3,
      releasedRegNos: ['AP-05-DUE-TODAY', 'AP-05-DUE-PAST', 'AP-05-DUE-DMY'],
    });

    expect(updateOneMock).toHaveBeenCalledTimes(3);
    expect(updateOneMock).toHaveBeenNthCalledWith(
      1,
      {
        regNo: 'AP-05-DUE-TODAY',
        status: 'maintenance',
        isDeleted: { $ne: true },
      },
      {
        $set: {
          status: 'available',
          availableBy: null,
          nextAvailableDate: null,
          updatedAt: referenceDate.toISOString(),
        },
      },
    );

    expect(settingsUpdateOneMock).toHaveBeenCalledWith(
      { key: 'maintenance_release_batch_last_run' },
      {
        $set: expect.objectContaining({
          key: 'maintenance_release_batch_last_run',
          lastRunDate: '2026-12-05',
          releasedCount: 3,
          releasedRegNos: ['AP-05-DUE-TODAY', 'AP-05-DUE-PAST', 'AP-05-DUE-DMY'],
        }),
      },
      { upsert: true },
    );

    expect(RRLogService.logActivity).toHaveBeenCalledTimes(3);
    expect(RRLogService.logActivity).toHaveBeenCalledWith(
      'Auto-released vehicle AP-05-DUE-TODAY from In Service',
      'system',
      'system',
      expect.stringContaining('AP-05-DUE-TODAY'),
    );
  });

  it('runs only once per day after midnight IST unless forced or the next day arrives', async () => {
    const day1Morning = new Date('2026-12-05T19:00:00.000Z'); // 2026-12-06 00:30 IST
    const day1Evening = new Date('2026-12-06T12:00:00.000Z'); // 2026-12-06 17:30 IST
    const day2AfterMidnight = new Date('2026-12-06T18:35:00.000Z'); // 2026-12-07 00:05 IST

    let persistedRecord: Record<string, unknown> | null = null;
    vi.mocked(RRDb.getSettingsCol).mockResolvedValue({
      findOne: vi.fn().mockImplementation(async () => persistedRecord),
      updateOne: vi.fn().mockImplementation(async (_filter, update) => {
        persistedRecord = (update as { $set: Record<string, unknown> }).$set;
        return { acknowledged: true };
      }),
    } as never);

    const findMock = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([]),
    });
    vi.mocked(RRDb.getVehiclesCol).mockResolvedValue({
      find: findMock,
      updateOne: vi.fn(),
    } as never);

    // 1st run on 2026-12-06 -> executes DB scan
    await RRVehicleService.releaseDueMaintenanceVehicles({ referenceDate: day1Morning });
    expect(findMock).toHaveBeenCalledTimes(1);

    // 2nd run same day (in-memory short-circuit) -> zero DB scans
    await RRVehicleService.releaseDueMaintenanceVehicles({ referenceDate: day1Evening });
    expect(findMock).toHaveBeenCalledTimes(1);

    // Simulated cold instance restart on same day -> checks persisted settings doc, skips vehicle scan
    RRVehicleService.stopMaintenanceReleaseBatch();
    await RRVehicleService.releaseDueMaintenanceVehicles({ referenceDate: day1Evening });
    expect(findMock).toHaveBeenCalledTimes(1);

    // Forced run same day -> runs vehicle scan
    await RRVehicleService.releaseDueMaintenanceVehicles({
      referenceDate: day1Evening,
      force: true,
    });
    expect(findMock).toHaveBeenCalledTimes(2);

    // Next day after 12:00 AM IST -> runs automatically once for 2026-12-07
    await RRVehicleService.releaseDueMaintenanceVehicles({
      referenceDate: day2AfterMidnight,
    });
    expect(findMock).toHaveBeenCalledTimes(3);
  });

  it('schedules daily maintenance batch for next 00:01 AM IST', () => {
    // 2026-12-06 00:00:30 IST (18:30:30 UTC on Dec 5) -> 30 seconds until 00:01:00 IST
    const justBefore = new Date('2026-12-05T18:30:30.000Z');
    expect(getMsUntilNextDailyMaintenanceRun(justBefore)).toBe(30 * 1000);

    // 2026-12-06 00:02:00 IST (18:32:00 UTC on Dec 5) -> 23h 59m until next 00:01:00 IST
    const justAfter = new Date('2026-12-05T18:32:00.000Z');
    expect(getMsUntilNextDailyMaintenanceRun(justAfter)).toBe((24 * 60 - 1) * 60 * 1000);
  });

  it('runs maintenance release sweep before getVehicles and checkAvailability', async () => {
    const releaseSpy = vi
      .spyOn(RRVehicleService, 'releaseDueMaintenanceVehicles')
      .mockResolvedValue({ releasedCount: 0, releasedRegNos: [] });

    const sortMock = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([]),
    });
    const findMock = vi.fn().mockReturnValue({ sort: sortMock });
    const findOneMock = vi.fn().mockResolvedValue({
      regNo: 'AP-05-CC-9012',
      status: 'available',
    });

    vi.mocked(RRDb.getVehiclesCol).mockResolvedValue({
      find: findMock,
      findOne: findOneMock,
    } as never);

    await RRVehicleService.getVehicles({});
    expect(releaseSpy).toHaveBeenCalledTimes(1);

    const avail = await RRVehicleService.checkAvailability('AP-05-CC-9012');
    expect(releaseSpy).toHaveBeenCalledTimes(2);
    expect(avail).toEqual({
      regNo: 'AP-05-CC-9012',
      isAvailable: true,
      status: 'available',
    });
  });
});

describe('RRVehicleService - Role Guard for Availability Updates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects employee from updating availability dates or In Service / In Contract vehicles', async () => {
    const findOneMock = vi
      .fn()
      .mockResolvedValueOnce({
        regNo: 'AP-05-CC-9012',
        manufacturer: 'Mahindra',
        name: 'Scorpio N',
        status: 'maintenance',
      })
      .mockResolvedValueOnce({
        regNo: 'AP-05-DD-3456',
        manufacturer: 'Honda',
        name: 'City',
        status: 'contract',
      })
      .mockResolvedValueOnce({
        regNo: 'AP-05-AA-1234',
        manufacturer: 'Maruti',
        name: 'Swift Dzire',
        status: 'available',
      });
    const updateOneMock = vi.fn();

    vi.mocked(RRDb.getVehiclesCol).mockResolvedValue({
      findOne: findOneMock,
      updateOne: updateOneMock,
    } as never);

    await expect(
      RRVehicleService.updateVehicle(
        'AP-05-CC-9012',
        { availableBy: '2026-12-20', nextAvailableDate: '2026-12-20' },
        'RRA002',
        'employee',
      ),
    ).rejects.toThrow(/Forbidden/i);

    await expect(
      RRVehicleService.updateVehicle(
        'AP-05-DD-3456',
        { status: 'available', availableBy: null, nextAvailableDate: null },
        'RRA002',
        'employee',
      ),
    ).rejects.toThrow(/Forbidden/i);

    await expect(
      RRVehicleService.updateVehicle(
        'AP-05-AA-1234',
        { availableBy: '2026-12-25' },
        'RRA002',
        'employee',
      ),
    ).rejects.toThrow(/Forbidden/i);

    expect(updateOneMock).not.toHaveBeenCalled();
  });

  it('allows manager and admin to update In Service and In Contract availability dates, and allows employee end-booking vehicle release', async () => {
    const maintenanceVehicle = {
      regNo: 'AP-05-CC-9012',
      manufacturer: 'Mahindra',
      name: 'Scorpio N',
      status: 'maintenance',
    };
    const contractVehicle = {
      regNo: 'AP-05-DD-3456',
      manufacturer: 'Honda',
      name: 'City',
      status: 'contract',
    };
    const bookedVehicle = {
      regNo: 'AP-05-AA-1234',
      manufacturer: 'Maruti',
      name: 'Swift Dzire',
      status: 'in_booking',
    };

    const findOneMock = vi
      .fn()
      .mockResolvedValueOnce(maintenanceVehicle)
      .mockResolvedValueOnce({ ...maintenanceVehicle, availableBy: '2026-12-22' })
      .mockResolvedValueOnce(contractVehicle)
      .mockResolvedValueOnce({ ...contractVehicle, availableBy: '2026-12-30' })
      .mockResolvedValueOnce(bookedVehicle)
      .mockResolvedValueOnce({ ...bookedVehicle, status: 'available', odometer: '36000', bookingId: null });
    const updateOneMock = vi.fn().mockResolvedValue({ modifiedCount: 1 });

    vi.mocked(RRDb.getVehiclesCol).mockResolvedValue({
      findOne: findOneMock,
      updateOne: updateOneMock,
    } as never);

    const mgrUpdated = await RRVehicleService.updateVehicle(
      'AP-05-CC-9012',
      { availableBy: '2026-12-22', nextAvailableDate: '2026-12-22' },
      'RRA004',
      'manager',
    );
    expect(mgrUpdated.availableBy).toBe('2026-12-22');

    const adminUpdated = await RRVehicleService.updateVehicle(
      'AP-05-DD-3456',
      { availableBy: '2026-12-30', nextAvailableDate: '2026-12-30' },
      'RRA001',
      'admin',
    );
    expect(adminUpdated.availableBy).toBe('2026-12-30');

    const empEnded = await RRVehicleService.updateVehicle(
      'AP-05-AA-1234',
      { odometer: '36000', status: 'available', bookingId: null },
      'RRA002',
      'employee',
    );
    expect(empEnded.status).toBe('available');
    expect(updateOneMock).toHaveBeenCalledTimes(3);
  });
});
