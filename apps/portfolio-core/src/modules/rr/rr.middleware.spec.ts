import { describe, it, expect, vi } from 'vitest';
import { Response, NextFunction } from 'express';
import { IRRRequest, requireAdmin, requireManagerOrAdmin } from './rr.middleware';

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

describe('RR Role Middleware', () => {
  describe('requireAdmin', () => {
    it('allows admin role', () => {
      const req = { userRole: 'admin' } as IRRRequest;
      const res = createMockRes();
      const next = vi.fn() as unknown as NextFunction;

      requireAdmin(req, res, next);
      expect(next).toHaveBeenCalledTimes(1);
      expect(res.status).not.toHaveBeenCalled();
    });

    it('blocks manager and employee roles with 403', () => {
      for (const role of ['manager', 'employee']) {
        const req = { userRole: role } as IRRRequest;
        const res = createMockRes();
        const next = vi.fn() as unknown as NextFunction;

        requireAdmin(req, res, next);
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(403);
      }
    });
  });

  describe('requireManagerOrAdmin', () => {
    it('allows admin and manager roles', () => {
      for (const role of ['admin', 'manager']) {
        const req = { userRole: role } as IRRRequest;
        const res = createMockRes();
        const next = vi.fn() as unknown as NextFunction;

        requireManagerOrAdmin(req, res, next);
        expect(next).toHaveBeenCalledTimes(1);
        expect(res.status).not.toHaveBeenCalled();
      }
    });

    it('blocks employee role with 403', () => {
      const req = { userRole: 'employee' } as IRRRequest;
      const res = createMockRes();
      const next = vi.fn() as unknown as NextFunction;

      requireManagerOrAdmin(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
    });
  });
});
