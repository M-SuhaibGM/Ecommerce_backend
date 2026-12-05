import { Router } from 'express';
import {
  createCategory,
  createCustomer,
  createProduct,
  deleteCategory,
  deleteCustomer,
  deleteProduct,
  getCategories,
  getCategory,
  getCustomers,
  getDashboard,
  getProduct,
  getProducts,
  updateCategory,
  updateCustomer,
  updateProduct,
  updateProductStatus,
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
router.patch('/products/:id/status', updateProductStatus);
router.delete('/products/:id', deleteProduct);

router.get('/categories', getCategories);
router.get('/categories/:id', getCategory);
router.post('/categories', createCategory);
router.patch('/categories/:id', updateCategory);
router.delete('/categories/:id', deleteCategory);

router.get('/customers', getCustomers);
router.post('/customers', createCustomer);
router.patch('/customers/:id', updateCustomer);
router.delete('/customers/:id', deleteCustomer);

export default router;
