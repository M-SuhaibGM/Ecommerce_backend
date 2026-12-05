import { Router } from 'express';
import {
  cancelOrder,
  createOrder,
  getMyOrder,
  getMyOrders,
  updateOrderAddress,
} from '../controllers/order.controller';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();

router.use(requireAuth);
router.get('/', getMyOrders);
router.get('/:id', getMyOrder);
router.patch('/:id/address', updateOrderAddress);
router.post('/', createOrder);
router.post('/:id/cancel', cancelOrder);

export default router;
