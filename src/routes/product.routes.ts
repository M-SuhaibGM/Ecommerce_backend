import { Router } from 'express';
import {
  getStorefrontProduct,
  getStorefrontProducts,
} from '../controllers/product.controller';

const router = Router();

router.get('/', getStorefrontProducts);
router.get('/:slug', getStorefrontProduct);

export default router;
