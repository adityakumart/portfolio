import { Filter, Document } from 'mongodb';
import { RRDb } from '../common/rr-db.util';
import { RRLogService } from '../logs/rr-log.service';
import { IVehicle } from './rr-vehicle.model';
import { BookingStatus } from '../bookings/rr-booking.model';
import { RRBookingService } from '../bookings/rr-booking.service';
import { IMaintenanceReleaseSweepResult } from '@portfolio/shared-types';
import { safeRegex, escapeRegex } from '../../../common/utils/security/regex.util';

const BUSINESS_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60 * 1000;
const MAINTENANCE_BATCH_SETTING_KEY = 'maintenance_release_batch_last_run';

function formatBusinessDateYmd(date: Date, timeZone = BUSINESS_TIMEZONE): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Computes milliseconds from `now` until the next 00:01:00 AM IST (Asia/Kolkata).
 */
export function getMsUntilNextDailyMaintenanceRun(now = new Date()): number {
  const istShifted = new Date(now.getTime() + IST_OFFSET_MS);
  const todayRunUtcMs =
    Date.UTC(
      istShifted.getUTCFullYear(),
      istShifted.getUTCMonth(),
      istShifted.getUTCDate(),
      0,
      1,
      0,
      0,
    ) - IST_OFFSET_MS;

  const nextRunUtcMs =
    now.getTime() >= todayRunUtcMs
      ? todayRunUtcMs + 24 * 60 * 60 * 1000
      : todayRunUtcMs;

  return Math.max(1000, nextRunUtcMs - now.getTime());
}

function normalizeToBusinessDateYmd(
  value: string | null | undefined,
  timeZone = BUSINESS_TIMEZONE,
): string | null {
  if (!value || typeof value !== 'string') {
    return null;
  }
  const str = value.trim();
  if (!str) {
    return null;
  }

  const ymdMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return null;
  }

  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return null;
  }

  const parsed = new Date(str);
  if (isNaN(parsed.getTime())) {
    return null;
  }
  return formatBusinessDateYmd(parsed, timeZone);
}

export class RRVehicleService {
  private static maintenanceBatchDailyTimerId: NodeJS.Timeout | null = null;
  private static maintenanceBatchInitialTimerId: NodeJS.Timeout | null = null;
  private static isRunningMaintenanceBatch = false;
  private static isMaintenanceBatchStarted = false;
  private static lastMaintenanceBatchDateYmd: string | null = null;

  /**
   * Starts the daily background batch that runs once per day after 12:00 AM IST (00:01 IST)
   * to move In Service ('maintenance') vehicles back to 'available' when availableBy <= today.
   */
  static startMaintenanceReleaseBatch(): void {
    if (this.isMaintenanceBatchStarted) {
      return;
    }
    this.isMaintenanceBatchStarted = true;

    console.log('[RR Maintenance Batch] Initializing daily In-Service release scheduler (runs once after 12:00 AM IST)...');

    // Run once after startup only if today's post-midnight batch has not already completed
    this.maintenanceBatchInitialTimerId = setTimeout(() => {
      this.maintenanceBatchInitialTimerId = null;
      this.releaseDueMaintenanceVehicles().catch((err) =>
        console.error('[RR Maintenance Batch] Startup catch-up sweep error:', err),
      );
    }, 10000);

    this.scheduleNextDailyMaintenanceBatch();
  }

  private static scheduleNextDailyMaintenanceBatch(): void {
    if (!this.isMaintenanceBatchStarted) {
      return;
    }
    const delayMs = getMsUntilNextDailyMaintenanceRun();
    this.maintenanceBatchDailyTimerId = setTimeout(() => {
      this.maintenanceBatchDailyTimerId = null;
      this.releaseDueMaintenanceVehicles()
        .catch((err) =>
          console.error('[RR Maintenance Batch] Daily midnight sweep error:', err),
        )
        .finally(() => {
          this.scheduleNextDailyMaintenanceBatch();
        });
    }, delayMs);
  }

  static stopMaintenanceReleaseBatch(): void {
    this.isMaintenanceBatchStarted = false;
    this.lastMaintenanceBatchDateYmd = null;
    if (this.maintenanceBatchInitialTimerId) {
      clearTimeout(this.maintenanceBatchInitialTimerId);
      this.maintenanceBatchInitialTimerId = null;
    }
    if (this.maintenanceBatchDailyTimerId) {
      clearTimeout(this.maintenanceBatchDailyTimerId);
      this.maintenanceBatchDailyTimerId = null;
      console.log('[RR Maintenance Batch] Background scheduler halted.');
    }
  }

  /**
   * Checks all 'maintenance' (In Service) vehicles and marks any whose
   * availableBy / nextAvailableDate is today or earlier as 'available'.
   * Runs at most once per business day (Asia/Kolkata) unless `force` is true.
   */
  static async releaseDueMaintenanceVehicles(
    options: Date | { referenceDate?: Date; force?: boolean } = new Date(),
  ): Promise<IMaintenanceReleaseSweepResult> {
    const referenceDate =
      options instanceof Date ? options : options?.referenceDate ?? new Date();
    const force = options instanceof Date ? false : Boolean(options?.force);
    const todayYmd = formatBusinessDateYmd(referenceDate);

    if (!force && this.lastMaintenanceBatchDateYmd === todayYmd) {
      return { releasedCount: 0, releasedRegNos: [] };
    }

    if (this.isRunningMaintenanceBatch) {
      return { releasedCount: 0, releasedRegNos: [] };
    }

    this.isRunningMaintenanceBatch = true;
    try {
      const settingsCol =
        typeof RRDb.getSettingsCol === 'function' ? await RRDb.getSettingsCol() : null;

      if (!force && settingsCol) {
        const lastRunRecord = await settingsCol.findOne({
          key: MAINTENANCE_BATCH_SETTING_KEY,
        });
        if (lastRunRecord && lastRunRecord['lastRunDate'] === todayYmd) {
          this.lastMaintenanceBatchDateYmd = todayYmd;
          return { releasedCount: 0, releasedRegNos: [] };
        }
      }

      const col = await RRDb.getVehiclesCol();
      const nowIso = referenceDate.toISOString();

      const inServiceVehicles = await col
        .find({
          status: 'maintenance',
          isDeleted: { $ne: true },
        })
        .toArray();

      const releasedRegNos: string[] = [];

      for (const vehicle of inServiceVehicles) {
        const targetAvailDate = vehicle.availableBy || vehicle.nextAvailableDate;
        const targetYmd = normalizeToBusinessDateYmd(targetAvailDate);
        if (!targetYmd || targetYmd > todayYmd) {
          continue;
        }

        const updateResult = await col.updateOne(
          {
            regNo: vehicle.regNo,
            status: 'maintenance',
            isDeleted: { $ne: true },
          },
          {
            $set: {
              status: 'available',
              availableBy: null,
              nextAvailableDate: null,
              updatedAt: nowIso,
            },
          },
        );

        if (updateResult?.modifiedCount === 0) {
          continue;
        }

        releasedRegNos.push(vehicle.regNo);

        RRLogService.logActivity(
          `Auto-released vehicle ${vehicle.regNo} from In Service`,
          'system',
          'system',
          `Vehicle ${vehicle.manufacturer} ${vehicle.name} (${vehicle.regNo}) was automatically removed from In Service and marked Available because scheduled available date (${targetAvailDate}) reached or passed (${todayYmd}).`,
        ).catch((logErr) =>
          console.error('[AuditLog] Failed to log maintenance auto-release:', logErr),
        );
      }

      this.lastMaintenanceBatchDateYmd = todayYmd;
      if (settingsCol) {
        await settingsCol.updateOne(
          { key: MAINTENANCE_BATCH_SETTING_KEY },
          {
            $set: {
              key: MAINTENANCE_BATCH_SETTING_KEY,
              lastRunDate: todayYmd,
              lastRunAt: nowIso,
              releasedCount: releasedRegNos.length,
              releasedRegNos,
            },
          },
          { upsert: true },
        );
      }

      return {
        releasedCount: releasedRegNos.length,
        releasedRegNos,
      };
    } catch (err) {
      console.error(
        '[RRVehicleService.releaseDueMaintenanceVehicles] Error running maintenance release batch:',
        err,
      );
      return { releasedCount: 0, releasedRegNos: [] };
    } finally {
      this.isRunningMaintenanceBatch = false;
    }
  }

  /**
   * Fetches list of vehicles with filtering and optional autocomplete projection.
   */
  static async getVehicles(options: {
    search?: string;
    limit?: string | number;
    autocomplete?: string | boolean;
    fields?: string;
    includeDeleted?: string | boolean;
  }): Promise<IVehicle[] | Array<Record<string, unknown>>> {
    await this.releaseDueMaintenanceVehicles();
    await RRBookingService.activateDueAdvanceBookings().catch((err) =>
      console.error('[AdvanceActivationSweep] Failed during getVehicles:', err),
    );
    const col = await RRDb.getVehiclesCol();
    const filter: Filter<IVehicle> = {};

    if (options.includeDeleted !== 'true' && options.includeDeleted !== true) {
      filter.isDeleted = { $ne: true };
    }

    if (options.search && typeof options.search === 'string' && options.search.trim()) {
      const searchRegex = safeRegex(options.search.trim(), 'i');
      filter.$or = [
        { name: { $regex: searchRegex } },
        { manufacturer: { $regex: searchRegex } },
        { regNo: { $regex: searchRegex } },
      ];
    }

    const isAutocomplete = options.autocomplete === 'true' || options.autocomplete === true || options.fields === 'autocomplete';
    const projection = isAutocomplete
      ? { regNo: 1, name: 1, manufacturer: 1, _id: 0 }
      : undefined;

    let cursor = col
      .find(filter, projection ? { projection } : {})
      .sort({ manufacturer: 1, name: 1 });

    if (options.limit) {
      const limitNum = typeof options.limit === 'number' ? options.limit : parseInt(options.limit, 10);
      if (!isNaN(limitNum) && limitNum > 0) {
        cursor = cursor.limit(limitNum);
      }
    }

    const list = await cursor.toArray();

    if (isAutocomplete) {
      return list.map((v) => ({
        regNo: v.regNo,
        name: v.name,
        manufacturer: v.manufacturer,
        vehicleRegNo: v.regNo,
        vehicleName: v.name,
        vehicleManufacturer: v.manufacturer,
      }));
    }

    return list;
  }

  /**
   * Retrieves distinct vehicles from bookings collection for reservation autocomplete.
   */
  static async getBookingVehiclesAutocomplete(options: {
    search?: string;
    limit?: string | number;
    status?: string;
  }): Promise<Array<Record<string, unknown>>> {
    const col = await RRDb.getBookingsCol();

    const match: Filter<Document> = {
      vehicleRegNo: { $exists: true, $nin: [null, ''] },
      isDeleted: { $ne: true },
    };

    if (options.search && typeof options.search === 'string' && options.search.trim()) {
      const searchRegex = safeRegex(options.search.trim(), 'i');
      match.$or = [
        { vehicleRegNo: { $regex: searchRegex } },
        { vehicleName: { $regex: searchRegex } },
        { vehicleManufacturer: { $regex: searchRegex } },
      ];
    }

    if (options.status && typeof options.status === 'string' && options.status.trim()) {
      const statuses = options.status
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean) as BookingStatus[];
      if (statuses.length === 1) {
        match['status'] = statuses[0];
      } else if (statuses.length > 1) {
        match['status'] = { $in: statuses };
      }
    }

    const pipeline: Document[] = [
      { $match: match },
      {
        $group: {
          _id: { $toUpper: '$vehicleRegNo' },
          regNo: { $first: '$vehicleRegNo' },
          name: { $first: '$vehicleName' },
          manufacturer: { $first: '$vehicleManufacturer' },
        },
      },
      {
        $sort: { manufacturer: 1, name: 1, regNo: 1 },
      },
      {
        $project: {
          _id: 0,
          regNo: 1,
          name: { $ifNull: ['$name', ''] },
          manufacturer: { $ifNull: ['$manufacturer', ''] },
          vehicleRegNo: '$regNo',
          vehicleName: { $ifNull: ['$name', ''] },
          vehicleManufacturer: { $ifNull: ['$manufacturer', ''] },
        },
      },
    ];

    if (options.limit) {
      const limitNum = typeof options.limit === 'number' ? options.limit : parseInt(options.limit, 10);
      if (!isNaN(limitNum) && limitNum > 0) {
        pipeline.push({ $limit: limitNum });
      }
    }

    return await col.aggregate(pipeline).toArray();
  }

  /**
   * Fetches single vehicle by plate registration number.
   */
  static async getVehicleByRegNo(regNo: string): Promise<IVehicle | null> {
    const col = await RRDb.getVehiclesCol();
    return await col.findOne({ regNo, isDeleted: { $ne: true } });
  }

  /**
   * Registers a new vehicle into the fleet.
   */
  static async createVehicle(
    data: Omit<IVehicle, 'createdAt'>,
    performedBy = 'admin',
    performedRole = 'admin',
  ): Promise<IVehicle> {
    if (!data || typeof data !== 'object' || typeof data.regNo !== 'string' || !data.regNo.trim()) {
      throw new Error('Vehicle registration number (regNo) is required.');
    }

    const col = await RRDb.getVehiclesCol();

    const existing = await col.findOne({
      regNo: { $regex: new RegExp(`^${escapeRegex(data.regNo)}$`, 'i') },
    });

    if (existing) {
      if (existing.isDeleted) {
        await col.updateOne(
          { _id: existing._id },
          {
            $set: {
              ...data,
              regNo: data.regNo.toUpperCase().trim(),
              isDeleted: false,
              deletedAt: null,
              deletedBy: null,
              updatedAt: new Date().toISOString(),
            },
          },
        );
        const restored = (await col.findOne({ _id: existing._id }))!;
        RRLogService.logActivity(
          `Restored vehicle ${data.regNo}`,
          performedBy,
          performedRole,
          `Previously soft-deleted vehicle ${data.regNo} restored and updated.`,
        ).catch((logErr) => console.error('[AuditLog] Failed to log vehicle restore:', logErr));
        return restored;
      }
      throw new Error(`Vehicle with plate ${data.regNo} already exists.`);
    }

    const newVehicle: IVehicle = {
      ...data,
      regNo: data.regNo.toUpperCase().trim(),
      createdAt: new Date().toISOString(),
    };

    await col.insertOne(newVehicle);

    RRLogService.logActivity(
      `Added vehicle ${newVehicle.regNo}`,
      performedBy,
      performedRole,
      `Vehicle added: ${newVehicle.manufacturer} ${newVehicle.name} (${newVehicle.model}, ${newVehicle.fuelType}, Odometer: ${newVehicle.odometer} km)`,
    ).catch((logErr) => console.error('[AuditLog] Failed to log added vehicle:', logErr));

    return newVehicle;
  }

  /**
   * Updates an existing vehicle's attributes.
   */
  static async updateVehicle(
    regNo: string,
    updateData: Record<string, unknown>,
    performedBy = 'admin',
    performedRole = 'admin',
  ): Promise<IVehicle> {
    const safeUpdate = { ...(updateData || {}) };
    const col = await RRDb.getVehiclesCol();
    const vehicle = await col.findOne({ regNo });
    if (!vehicle || vehicle.isDeleted) {
      throw new Error('Vehicle not found or has been deleted');
    }

    const normalizedRole = String(performedRole || '').trim().toLowerCase();
    const isManagerOrAdmin = normalizedRole === 'admin' || normalizedRole === 'manager';
    const modifiesAvailabilityDate =
      Object.prototype.hasOwnProperty.call(safeUpdate, 'availableBy') ||
      Object.prototype.hasOwnProperty.call(safeUpdate, 'nextAvailableDate');
    const isManagedStatus =
      vehicle.status === 'maintenance' ||
      vehicle.status === 'contract' ||
      vehicle.status === 'in_contract';

    if (!isManagerOrAdmin && (modifiesAvailabilityDate || isManagedStatus)) {
      throw new Error(
        'Forbidden: Only Managers and Administrators can update vehicle availability dates or In Service / In Contract vehicles.',
      );
    }

    delete safeUpdate['_id'];
    delete safeUpdate['regNo'];
    delete safeUpdate['createdAt'];

    const modifiedFields = Object.keys(safeUpdate).filter((k) => k !== 'updatedAt');

    await col.updateOne(
      { regNo },
      {
        $set: {
          ...safeUpdate,
          updatedAt: new Date().toISOString(),
        },
      },
    );

    const updated = (await col.findOne({ regNo }))!;

    RRLogService.logActivity(
      `Modified vehicle ${regNo}`,
      performedBy,
      performedRole,
      `Vehicle ${vehicle.manufacturer} ${vehicle.name} updated: [${modifiedFields.join(', ') || 'details modified'}]`,
    ).catch((logErr) => console.error('[AuditLog] Failed to log modified vehicle:', logErr));

    return updated;
  }

  /**
   * Soft-deletes a vehicle from active fleet if not currently in a rental booking.
   */
  static async deleteVehicle(
    regNo: string,
    performedBy = 'admin',
    performedRole = 'admin',
  ): Promise<{ message: string }> {
    const col = await RRDb.getVehiclesCol();
    const vehicle = await col.findOne({ regNo });
    if (!vehicle || vehicle.isDeleted) {
      throw new Error('Vehicle not found');
    }

    if (['in_booking', 'rented'].includes(vehicle.status) || vehicle.bookingId) {
      throw new Error('Cannot delete vehicle while it is currently in an active booking or rented.');
    }

    await col.updateOne(
      { regNo },
      {
        $set: {
          isDeleted: true,
          deletedAt: new Date().toISOString(),
          deletedBy: performedBy,
          allowBooking: false,
          updatedAt: new Date().toISOString(),
        },
      },
    );

    RRLogService.logActivity(
      `Soft-deleted vehicle ${regNo}`,
      performedBy,
      performedRole,
      `Vehicle soft-deleted from fleet: ${vehicle.manufacturer} ${vehicle.name} (${vehicle.model})`,
    ).catch((logErr) => console.error('[AuditLog] Failed to log soft-deleted vehicle:', logErr));

    return { message: `Vehicle ${regNo} deleted successfully.` };
  }

  /**
   * Checks operational availability for a vehicle plate.
   */
  static async checkAvailability(
    regNo: string,
  ): Promise<{ regNo: string; isAvailable: boolean; status: string }> {
    await this.releaseDueMaintenanceVehicles();
    await RRBookingService.activateDueAdvanceBookings().catch((err) =>
      console.error('[AdvanceActivationSweep] Failed during checkAvailability:', err),
    );
    const col = await RRDb.getVehiclesCol();
    const vehicle = await col.findOne({ regNo, isDeleted: { $ne: true } });
    if (!vehicle) {
      throw new Error('Vehicle not found');
    }
    const isAvailable = vehicle.status === 'available';
    return { regNo, isAvailable, status: vehicle.status };
  }
}
