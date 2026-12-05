import { Router } from 'express';
import { authenticateRRToken, requireManagerOrAdmin } from '../rr.middleware';
import { RRCustomerController } from './rr-customer.controller';

const rrCustomerRouter = Router();

// Protect all customer routes with RR JWT authentication
rrCustomerRouter.use(authenticateRRToken);

// Billing membership discount check (must precede :id param)
rrCustomerRouter.get('/billing/discount', RRCustomerController.checkDiscount);

// Autocomplete lookup returning only id and name (must precede :id param)
rrCustomerRouter.get('/autocomplete', RRCustomerController.getCustomersAutocomplete);

// Customer CRUD operations
rrCustomerRouter.post('/', requireManagerOrAdmin, RRCustomerController.createCustomer);
rrCustomerRouter.get('/', RRCustomerController.getCustomers);
rrCustomerRouter.get('/:id', RRCustomerController.getCustomerById);
rrCustomerRouter.put('/:id', requireManagerOrAdmin, RRCustomerController.updateCustomer);
rrCustomerRouter.delete('/:id', requireManagerOrAdmin, RRCustomerController.deleteCustomer);

export { rrCustomerRouter };
