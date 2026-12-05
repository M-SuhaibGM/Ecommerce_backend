import { Router } from 'express';
import {
  createCategory,
  createProduct,
  getCategories,
  getCustomers,
  getDashboard,
  getProduct,
  getProducts,
  updateProduct,
} from '../controllers/admin.controller';
import {
  getAdminOrders,
  updateOrderStatus,
} from '../controllers/order.controller';
import { requireAdmin, requireAuth } from '../middleware/auth.middleware';

const router = Router();

router.use(requireAuth, requireAdmin);
router.get('/dashboard', getDashboard);
router.get('/orders', getAdminOrders);
router.patch('/orders/:id/status', updateOrderStatus);
router.get('/products', getProducts);
router.get('/products/:id', getProduct);
router.post('/products', createProduct);
router.patch('/products/:id', updateProduct);
router.get('/categories', getCategories);
router.post('/categories', createCategory);
router.get('/customers', getCustomers);

export default router;
