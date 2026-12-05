import { Router } from 'express';
import { authenticateRRToken, requireManagerOrAdmin } from '../rr.middleware';
import { RRLogController } from './rr-log.controller';

const rrLogRouter = Router();

rrLogRouter.get('/', authenticateRRToken, requireManagerOrAdmin, RRLogController.getLogs);

export { rrLogRouter };
