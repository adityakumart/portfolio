import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Response } from 'express';

vi.mock('../common/rr-db.util', () => ({
  RRDb: {
    getLogsCol: vi.fn(),
    getVehiclesCol: vi.fn(),
    getBookingsCol: vi.fn(),
  },
}));

import { RRLogService } from './rr-log.service';
import { RRLogController } from './rr-log.controller';
import { RRDb } from '../common/rr-db.util';
import { IRRRequest } from '../rr.middleware';

describe('RRLogService & RRLogController - Full Audit Log Retrieval', () => {
  const sampleLogs = [
    {
      _id: 'log-1',
      action: 'logged in',
      performedBy: 'Admin Operator (RRA001)',
      role: 'admin',
      user: 'Admin Operator (RRA001)',
      time: '2026-01-01T08:00:00.000Z',
      timestamp: new Date('2026-01-01T08:00:00.000Z'),
      details: 'Administrator logged in',
    },
    {
      _id: 'log-2',
      action: 'updated vehicle',
      performedBy: 'Fleet Manager (RRA003)',
      role: 'manager',
      user: 'Fleet Manager (RRA003)',
      time: '2026-06-15T10:00:00.000Z',
      timestamp: new Date('2026-06-15T10:00:00.000Z'),
      details: 'Updated vehicle maintenance status',
    },
    {
      _id: 'log-3',
      action: 'started booking',
      performedBy: 'Desk Agent (RRA002)',
      role: 'employee',
      user: 'Desk Agent (RRA002)',
      time: '2026-10-01T07:30:00.000Z',
      timestamp: new Date('2026-10-01T07:30:00.000Z'),
      details: 'Started rental booking for Swift Dzire',
    },
  ];

  let findMock: ReturnType<typeof vi.fn>;
  let sortMock: ReturnType<typeof vi.fn>;
  let skipMock: ReturnType<typeof vi.fn>;
  let limitMock: ReturnType<typeof vi.fn>;
  let toArrayMock: ReturnType<typeof vi.fn>;
  let countDocumentsMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    toArrayMock = vi.fn().mockResolvedValue(sampleLogs);
    limitMock = vi.fn().mockReturnValue({ toArray: toArrayMock });
    skipMock = vi.fn().mockReturnValue({ limit: limitMock });
    sortMock = vi.fn().mockReturnValue({ skip: skipMock, limit: limitMock, toArray: toArrayMock });
    findMock = vi.fn().mockReturnValue({ sort: sortMock, toArray: toArrayMock });
    countDocumentsMock = vi.fn().mockResolvedValue(sampleLogs.length);

    vi.mocked(RRDb.getLogsCol).mockResolvedValue({
      find: findMock,
      countDocuments: countDocumentsMock,
    } as never);
  });

  it('returns all audit logs across admin, manager, and employee roles when unfiltered', async () => {
    const result = await RRLogService.getLogs({ page: 1, limit: 15 });

    expect(findMock).toHaveBeenCalledWith({});
    expect(skipMock).toHaveBeenCalledWith(0);
    expect(limitMock).toHaveBeenCalledWith(15);
    expect(result).toEqual({
      logs: sampleLogs,
      total: 3,
      page: 1,
      limit: 15,
      totalPages: 1,
    });
  });

  it('returns all matching audit logs without a 1000-record cap when all is true', async () => {
    const result = await RRLogService.getLogs({ all: 'true' });

    expect(findMock).toHaveBeenCalledWith({});
    expect(limitMock).not.toHaveBeenCalled();
    expect(Array.isArray(result)).toBe(true);
    expect(result).toHaveLength(3);
  });

  it('combines date range filters and search query with $and without overwriting $or', async () => {
    await RRLogService.getLogs({
      from: '2026-01-01',
      to: '2026-12-31',
      search: 'booking',
      page: 1,
      limit: 15,
    });

    const queryArg = findMock.mock.calls.at(-1)?.[0] as { $and?: unknown[] };
    expect(Array.isArray(queryArg.$and)).toBe(true);
    expect(queryArg.$and).toHaveLength(2);
  });

  it('forwards all=1 and pagination options in RRLogController.getLogs for manager requests', async () => {
    const req = {
      userId: 'RRA004',
      userRole: 'manager',
      query: { all: '1', search: 'vehicle' },
    } as unknown as IRRRequest;
    const jsonMock = vi.fn();
    const res = {
      json: jsonMock,
      status: vi.fn().mockReturnThis(),
    } as unknown as Response;

    await RRLogController.getLogs(req, res);

    expect(findMock).toHaveBeenCalled();
    expect(jsonMock).toHaveBeenCalledWith(sampleLogs);
  });
});
