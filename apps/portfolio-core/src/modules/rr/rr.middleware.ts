import { Request, Response, NextFunction } from 'express';
import * as jwt from 'jsonwebtoken';
import { getJwtSecret } from '../../common/config/security';
import { RRDb } from './common/rr-db.util';
import { checkInactivityAndStatus } from './auth/rr-auth.policy';
import { RRLogService } from './logs/rr-log.service';

export interface IRRRequestUser {
  id: string;
  empId?: string;
  name?: string;
  role?: string;
  email?: string;
  [key: string]: unknown;
}

export interface IRRRequest extends Request {
  userId?: string;
  userRole?: string;
  user?: IRRRequestUser;
}

export async function authenticateRRToken(
  req: IRRRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers['authorization'];
    if (!authHeader) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Authorization header is required.',
      });
      return;
    }

    const token = authHeader.split(' ')[1];
    if (!token) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Bearer token format is invalid.',
      });
      return;
    }

    const jwtSecret = getJwtSecret();
    const decoded = jwt.verify(token, jwtSecret) as { id: string; role?: string };
    
    // Instant Revocation & Real-time Role Sync:
    // Verify that the employee still exists, has not been deleted, and has not been deactivated.
    const empCol = await RRDb.getEmployeesCol();
    const emp = await empCol.findOne({ id: decoded.id, isDeleted: { $ne: true } });

    if (!emp) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Employee account does not exist or has been removed.',
      });
      return;
    }

    if (!emp.allowLogin || emp.status === 'deactivated' || emp.status === 'pending_activation') {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Account access has been revoked or is pending activation by an administrator.',
      });
      return;
    }

    const statusCheck = checkInactivityAndStatus(emp);
    if (statusCheck.error) {
      if (statusCheck.isDeactivatedDueToInactivity) {
        await empCol.updateOne(
          { id: emp.id },
          { $set: { status: 'deactivated', allowLogin: false } },
        );
        RRLogService.logActivity(
          'Account Deactivated',
          emp.id,
          emp.role,
          `Account automatically deactivated due to 60+ days of login inactivity.`,
        ).catch(() => {});
      }
      res.status(statusCheck.status || 403).json({
        error: 'Forbidden',
        message: statusCheck.error,
      });
      return;
    }

    req.userId = emp.id;
    // Always use the real-time role from database to prevent stale token privilege escalation
    req.userRole = emp.role;
    req.user = {
      id: emp.id,
      empId: emp.id,
      name: `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || emp.id,
      role: emp.role,
      email: emp.email,
    };
    next();
  } catch (error: unknown) {
    const err = error as Error;
    console.error('RR Authentication middleware error:', err);
    res.status(401).json({
      error: 'Unauthorized',
      message: err.message || 'Invalid or expired authorization token.',
    });
  }
}

export function requireAdmin(
  req: IRRRequest,
  res: Response,
  next: NextFunction
): void {
  if (req.userRole !== 'admin') {
    res.status(403).json({
      error: 'Forbidden',
      message: 'Access denied. Administrator privileges required.',
    });
    return;
  }
  next();
}

export function requireManagerOrAdmin(
  req: IRRRequest,
  res: Response,
  next: NextFunction
): void {
  if (req.userRole !== 'admin' && req.userRole !== 'manager') {
    res.status(403).json({
      error: 'Forbidden',
      message: 'Access denied. Manager or Administrator privileges required.',
    });
    return;
  }
  next();
}

