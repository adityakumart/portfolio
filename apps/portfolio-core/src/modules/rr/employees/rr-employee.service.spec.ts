import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Response } from 'express';
import { IRRRequest } from '../rr.middleware';

vi.mock('../common/rr-db.util', () => ({
  RRDb: {
    getEmployeesCol: vi.fn(),
  },
}));

vi.mock('../logs/rr-log.service', () => ({
  RRLogService: {
    logActivity: vi.fn().mockResolvedValue(undefined),
  },
}));

import { RRDb } from '../common/rr-db.util';
import { RREmployeeForbiddenError, RREmployeeService } from './rr-employee.service';
import { RREmployeeController } from './rr-employee.controller';
import { IEmployee } from './rr-employee.model';

const SAMPLE_EMPLOYEES: IEmployee[] = [
  {
    id: 'RRA001',
    firstName: 'Admin',
    lastName: 'Operator',
    dob: '1988-06-20',
    phone: '9800000001',
    email: 'admin@fleetops.local',
    aadhar: '112233445566',
    dl: 'DL-ADMIN-001',
    address: 'HQ Office',
    allowLogin: true,
    status: 'active',
    role: 'admin',
    createdAt: '2023-01-01T00:00:00.000Z',
  },
  {
    id: 'RRA002',
    firstName: 'Desk',
    lastName: 'Agent',
    dob: '1990-05-15',
    phone: '9800000002',
    email: 'agent@fleetops.local',
    aadhar: '998877665544',
    dl: 'DL-AGENT-002',
    address: 'Desk 1',
    allowLogin: true,
    status: 'active',
    role: 'employee',
    createdAt: '2023-02-15T00:00:00.000Z',
  },
  {
    id: 'RRA004',
    firstName: 'Operations',
    lastName: 'Manager',
    dob: '1989-08-22',
    phone: '9800000004',
    email: 'manager@fleetops.local',
    aadhar: '445566778899',
    dl: 'DL-MGR-004',
    address: 'Operations Desk',
    allowLogin: true,
    status: 'active',
    role: 'manager',
    createdAt: '2024-04-01T00:00:00.000Z',
  },
];

function createMockRes() {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
}

describe('RREmployeeService & RREmployeeController - Role-Scoped Staff Registry', () => {
  let mockCol: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    insertOne: ReturnType<typeof vi.fn>;
    updateOne: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockCol = {
      find: vi.fn().mockImplementation((filter: Record<string, unknown> = {}) => {
        const filtered = SAMPLE_EMPLOYEES.filter((emp) => {
          const roleFilter = filter['role'] as { $in?: string[] } | undefined;
          if (roleFilter?.$in) {
            return roleFilter.$in.includes(emp.role);
          }
          return true;
        });
        return {
          toArray: vi.fn().mockResolvedValue(filtered),
        };
      }),
      findOne: vi.fn().mockImplementation(async (query: Record<string, unknown>) => {
        if (query['firstName']) return null;
        if (query['id']) {
          return SAMPLE_EMPLOYEES.find((e) => e.id === query['id']) || null;
        }
        return null;
      }),
      insertOne: vi.fn().mockResolvedValue({ acknowledged: true }),
      updateOne: vi.fn().mockResolvedValue({ acknowledged: true }),
      updateMany: vi.fn().mockResolvedValue({ modifiedCount: 0 }),
    };

    vi.mocked(RRDb.getEmployeesCol).mockResolvedValue(mockCol as never);
  });

  describe('getEmployees', () => {
    it('returns admin, manager, and employee accounts when requesterRole is admin', async () => {
      const result = await RREmployeeService.getEmployees(false, 'admin');

      expect(mockCol.find).toHaveBeenCalledWith({ isDeleted: { $ne: true } });
      expect(result.map((e) => e.role)).toEqual(['admin', 'employee', 'manager']);
    });

    it('returns only manager and employee accounts (excluding admin) when requesterRole is manager', async () => {
      const result = await RREmployeeService.getEmployees(false, 'manager');

      expect(mockCol.find).toHaveBeenCalledWith({
        isDeleted: { $ne: true },
        role: { $in: ['manager', 'employee'] },
      });
      expect(result.map((e) => e.id)).toEqual(['RRA002', 'RRA004']);
      expect(result.some((e) => e.role === 'admin')).toBe(false);
    });
  });

  describe('manager admin-account mutation guards', () => {
    const baseNewStaff = {
      firstName: 'Junior',
      lastName: 'Agent',
      dob: '1997-01-01',
      phone: '9800000010',
      email: 'junior@fleetops.local',
      aadhar: '123412341234',
      dl: 'DL12345678901234',
      address: 'Branch 1',
      allowLogin: false,
      status: 'pending_activation' as const,
    };

    it('blocks manager from registering an admin account', async () => {
      await expect(
        RREmployeeService.createEmployee(
          { ...baseNewStaff, role: 'admin' },
          'RRA004',
          'manager',
        ),
      ).rejects.toThrow(RREmployeeForbiddenError);
      expect(mockCol.insertOne).not.toHaveBeenCalled();
    });

    it('allows manager to register employee or manager accounts', async () => {
      const created = await RREmployeeService.createEmployee(
        { ...baseNewStaff, role: 'employee' },
        'RRA004',
        'manager',
      );
      expect(created.role).toBe('employee');
      expect(mockCol.insertOne).toHaveBeenCalledTimes(1);
    });

    it('blocks manager from activating, resetting password, updating, or deleting an admin account', async () => {
      await expect(
        RREmployeeService.activateEmployee('RRA001', 'RRA004', 'manager'),
      ).rejects.toThrow(RREmployeeForbiddenError);

      await expect(
        RREmployeeService.resetPassword('RRA001', 'Temp@123', 'RRA004', 'manager'),
      ).rejects.toThrow(RREmployeeForbiddenError);

      await expect(
        RREmployeeService.updateEmployee('RRA001', { phone: '9800000099' }, 'RRA004', 'manager'),
      ).rejects.toThrow(RREmployeeForbiddenError);

      await expect(
        RREmployeeService.deleteEmployee('RRA001', 'RRA004', 'manager'),
      ).rejects.toThrow(RREmployeeForbiddenError);
    });

    it('blocks manager from promoting an employee or manager to admin', async () => {
      await expect(
        RREmployeeService.updateEmployee('RRA002', { role: 'admin' }, 'RRA004', 'manager'),
      ).rejects.toThrow(RREmployeeForbiddenError);
      expect(mockCol.updateOne).not.toHaveBeenCalled();
    });
  });

  describe('RREmployeeController integration', () => {
    it('forwards req.userRole in getEmployees', async () => {
      const req = { query: {}, userRole: 'manager' } as unknown as IRRRequest;
      const res = createMockRes();

      await RREmployeeController.getEmployees(req, res);

      expect(res.json).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ id: 'RRA002', role: 'employee' }),
          expect.objectContaining({ id: 'RRA004', role: 'manager' }),
        ]),
      );
      const payload = res.json.mock.calls[0][0] as IEmployee[];
      expect(payload.some((emp) => emp.role === 'admin')).toBe(false);
    });

    it('returns 403 Forbidden when manager tries to update an admin record', async () => {
      const req = {
        params: { id: 'RRA001' },
        body: { phone: '9999999999' },
        userId: 'RRA004',
        userRole: 'manager',
      } as unknown as IRRRequest;
      const res = createMockRes();

      await RREmployeeController.updateEmployee(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: 'Forbidden' }),
      );
    });
  });

  describe('user activation, password lifecycle, and inactivity sweep', () => {
    const baseStaffPayload = {
      firstName: 'Policy',
      lastName: 'User',
      dob: '1994-03-10',
      phone: '9800000099',
      email: 'policy@fleetops.local',
      aadhar: '111122223333',
      dl: 'DL11112222333344',
      address: 'Hub 2',
      allowLogin: true,
      status: 'active' as const,
    };

    it('creates all new users in pending_activation with mandatory first-login password setup regardless of role', async () => {
      for (const role of ['employee', 'manager', 'admin'] as const) {
        const created = await RREmployeeService.createEmployee(
          { ...baseStaffPayload, role },
          'RRA001',
          'admin',
        );
        expect(created.status).toBe('pending_activation');
        expect(created.allowLogin).toBe(false);
        expect(created.isFirstLogin).toBe(true);
        expect(created.mustChangePassword).toBe(true);
        expect(created.passwordLastChangedAt).toBeNull();
        expect(created.lastLoginAt).toBeNull();
      }
    });

    it('runs 60-day inactivity sweep including legacy active accounts with null lastLoginAt', async () => {
      await RREmployeeService.getEmployees(false, 'admin');

      expect(mockCol.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'active',
          isDeleted: { $ne: true },
          $or: expect.arrayContaining([
            { lastLoginAt: { $lt: expect.any(String) } },
          ]),
        }),
        { $set: { status: 'deactivated', allowLogin: false } },
      );
    });

    it('reactivates deactivated user and enforces first-login password setup again', async () => {
      const deactivatedUser: IEmployee = {
        ...SAMPLE_EMPLOYEES[1],
        id: 'RRA005',
        status: 'deactivated',
        allowLogin: false,
        isFirstLogin: false,
        mustChangePassword: false,
      };
      mockCol.findOne.mockResolvedValueOnce(deactivatedUser).mockResolvedValueOnce({
        ...deactivatedUser,
        status: 'active',
        allowLogin: true,
        mustChangePassword: true,
        isFirstLogin: true,
        passwordLastChangedAt: null,
      });

      const updated = await RREmployeeService.activateEmployee('RRA005', 'RRA001', 'admin');

      expect(mockCol.updateOne).toHaveBeenCalledWith(
        { id: 'RRA005' },
        {
          $set: expect.objectContaining({
            status: 'active',
            allowLogin: true,
            mustChangePassword: true,
            isFirstLogin: true,
            passwordLastChangedAt: null,
          }),
        },
      );
      expect(updated.status).toBe('active');
      expect(updated.mustChangePassword).toBe(true);
    });

    it('preserves pending_activation status when editing profile fields with allowLogin false', async () => {
      const pendingUser: IEmployee = {
        ...SAMPLE_EMPLOYEES[1],
        id: 'RRA006',
        status: 'pending_activation',
        allowLogin: false,
      };
      mockCol.findOne.mockResolvedValueOnce(pendingUser).mockResolvedValueOnce(pendingUser);

      await RREmployeeService.updateEmployee(
        'RRA006',
        { phone: '9811112222', allowLogin: false },
        'RRA001',
        'admin',
      );

      expect(mockCol.updateOne).toHaveBeenCalledWith(
        { id: 'RRA006' },
        {
          $set: expect.objectContaining({
            phone: '9811112222',
            allowLogin: false,
            status: 'pending_activation',
          }),
        },
      );
    });

    it('resets password and flags mustChangePassword and isFirstLogin for next login', async () => {
      const result = await RREmployeeService.resetPassword('RRA002', 'Temp#1234', 'RRA001', 'admin');

      expect(result.temporaryPassword).toBe('Temp#1234');
      expect(mockCol.updateOne).toHaveBeenCalledWith(
        { id: 'RRA002' },
        {
          $set: expect.objectContaining({
            mustChangePassword: true,
            isFirstLogin: true,
            passwordLastChangedAt: null,
          }),
        },
      );
    });
  });
});
