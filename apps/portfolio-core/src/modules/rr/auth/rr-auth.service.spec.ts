import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as bcrypt from 'bcrypt';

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
import { RRAuthService } from './rr-auth.service';
import { checkInactivityAndStatus, calculatePasswordPolicy } from './rr-auth.policy';
import { IEmployee } from '../employees/rr-employee.model';

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

describe('RRAuthPolicy & RRAuthService', () => {
  let mockCol: {
    findOne: ReturnType<typeof vi.fn>;
    updateOne: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockCol = {
      findOne: vi.fn(),
      updateOne: vi.fn().mockResolvedValue({ acknowledged: true }),
    };
    vi.mocked(RRDb.getEmployeesCol).mockResolvedValue(mockCol as never);
  });

  describe('checkInactivityAndStatus', () => {
    it('blocks pending_activation and deactivated accounts with 403', () => {
      expect(checkInactivityAndStatus({ status: 'pending_activation' }).status).toBe(403);
      expect(checkInactivityAndStatus({ status: 'deactivated' }).status).toBe(403);
      expect(checkInactivityAndStatus({ status: 'active', allowLogin: false }).status).toBe(403);
    });

    it('flags accounts inactive for more than 60 days for automatic deactivation', () => {
      const res = checkInactivityAndStatus({
        status: 'active',
        allowLogin: true,
        lastLoginAt: daysAgoIso(61),
      });
      expect(res.status).toBe(403);
      expect(res.isDeactivatedDueToInactivity).toBe(true);
    });

    it('permits active accounts logged in within 60 days', () => {
      const res = checkInactivityAndStatus({
        status: 'active',
        allowLogin: true,
        lastLoginAt: daysAgoIso(30),
      });
      expect(res.error).toBeUndefined();
    });
  });

  describe('calculatePasswordPolicy', () => {
    it('marks days 40-44 as buffer period (skippable) and day 45+ as expired (mandatory)', () => {
      const fresh = calculatePasswordPolicy({ passwordLastChangedAt: daysAgoIso(10) });
      expect(fresh.isBufferPeriod).toBe(false);
      expect(fresh.isExpired).toBe(false);

      const buffer = calculatePasswordPolicy({ passwordLastChangedAt: daysAgoIso(42) });
      expect(buffer.isBufferPeriod).toBe(true);
      expect(buffer.isExpired).toBe(false);
      expect(buffer.passwordExpiresInDays).toBe(3);

      const expired = calculatePasswordPolicy({ passwordLastChangedAt: daysAgoIso(45) });
      expect(expired.isBufferPeriod).toBe(false);
      expect(expired.isExpired).toBe(true);
      expect(expired.passwordExpiresInDays).toBe(0);
    });
  });

  describe('RRAuthService.login', () => {
    it('blocks pending_activation login and returns 403', async () => {
      mockCol.findOne.mockResolvedValue({
        id: 'RRA010',
        role: 'employee',
        dob: '1995-05-10',
        status: 'pending_activation',
        allowLogin: false,
      } satisfies Partial<IEmployee>);

      const res = await RRAuthService.login({ username: 'RRA010', password: '1995-05-10' });
      expect(res.status).toBe(403);
    });

    it('auto-deactivates active users inactive for >60 days on login attempt', async () => {
      mockCol.findOne.mockResolvedValue({
        id: 'RRA011',
        role: 'employee',
        dob: '1995-05-10',
        status: 'active',
        allowLogin: true,
        lastLoginAt: daysAgoIso(65),
      } satisfies Partial<IEmployee>);

      const res = await RRAuthService.login({ username: 'RRA011', password: '1995-05-10' });
      expect(res.status).toBe(403);
      expect(mockCol.updateOne).toHaveBeenCalledWith(
        { id: 'RRA011' },
        { $set: { status: 'deactivated', allowLogin: false } },
      );
    });

    it('supports first login with DOB in both YYYY-MM-DD and DD-MM-YYYY for admin accounts', async () => {
      const dobHash = await bcrypt.hash('1988-06-20', 10);
      mockCol.findOne.mockResolvedValue({
        id: 'RRA099',
        firstName: 'New',
        lastName: 'Admin',
        role: 'admin',
        dob: '1988-06-20',
        status: 'active',
        allowLogin: true,
        isFirstLogin: true,
        mustChangePassword: true,
        passwordHash: dobHash,
        lastLoginAt: daysAgoIso(0),
      } satisfies Partial<IEmployee>);

      const resIso = await RRAuthService.login({ username: 'RRA099', password: '1988-06-20' });
      expect(resIso.status).toBe(200);
      expect(resIso.data['mustChangePassword']).toBe(true);

      const resIndian = await RRAuthService.login({ username: 'RRA099', password: '20-06-1988' });
      expect(resIndian.status).toBe(200);
      expect(resIndian.data['isFirstLogin']).toBe(true);
    });
  });

  describe('RRAuthService.changePassword', () => {
    it('allows admin on first login to verify with DOB and forbids setting DOB as new password', async () => {
      const tempHash = await bcrypt.hash('Temp@1234', 10);
      mockCol.findOne.mockResolvedValue({
        id: 'RRA099',
        firstName: 'New',
        lastName: 'Admin',
        role: 'admin',
        dob: '1988-06-20',
        status: 'active',
        allowLogin: true,
        isFirstLogin: true,
        mustChangePassword: true,
        passwordHash: tempHash,
      } satisfies Partial<IEmployee>);

      const dobRejected = await RRAuthService.changePassword('RRA099', '20-06-1988', '20-06-1988');
      expect(dobRejected.status).toBe(400);

      const success = await RRAuthService.changePassword('RRA099', '20-06-1988', 'AdminNew@2026');
      expect(success.status).toBe(200);
      expect(mockCol.updateOne).toHaveBeenCalledWith(
        { id: 'RRA099' },
        {
          $set: expect.objectContaining({
            mustChangePassword: false,
            isFirstLogin: false,
            passwordLastChangedAt: expect.any(String),
          }),
        },
      );
    });
  });

  describe('RRAuthService.getPermissions', () => {
    it('persists deactivation when getPermissions detects >60 days inactivity', async () => {
      mockCol.findOne.mockResolvedValue({
        id: 'RRA012',
        role: 'employee',
        status: 'active',
        allowLogin: true,
        lastLoginAt: daysAgoIso(62),
      } satisfies Partial<IEmployee>);

      const res = await RRAuthService.getPermissions('RRA012');
      expect(res.status).toBe(403);
      expect(mockCol.updateOne).toHaveBeenCalledWith(
        { id: 'RRA012' },
        { $set: { status: 'deactivated', allowLogin: false } },
      );
    });
  });
});
