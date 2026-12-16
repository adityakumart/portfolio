import { Router } from 'express';
import { authenticateRRToken, requireManagerOrAdmin } from '../rr.middleware';
import { RREmployeeController } from './rr-employee.controller';

const rrEmployeeRouter = Router();

rrEmployeeRouter.get('/', authenticateRRToken, requireManagerOrAdmin, RREmployeeController.getEmployees);
rrEmployeeRouter.post('/', authenticateRRToken, requireManagerOrAdmin, RREmployeeController.createEmployee);
rrEmployeeRouter.put('/:id/activate', authenticateRRToken, requireManagerOrAdmin, RREmployeeController.activateEmployee);
rrEmployeeRouter.post('/:id/reset-password', authenticateRRToken, requireManagerOrAdmin, RREmployeeController.resetPassword);
rrEmployeeRouter.put('/:id', authenticateRRToken, requireManagerOrAdmin, RREmployeeController.updateEmployee);
rrEmployeeRouter.delete('/:id', authenticateRRToken, requireManagerOrAdmin, RREmployeeController.deleteEmployee);

export { rrEmployeeRouter };
