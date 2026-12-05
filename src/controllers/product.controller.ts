import { Request, Response } from 'express';
import { prisma } from '../models/db';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/http-error';

export const getStorefrontProducts = asyncHandler(
  async (_req: Request, res: Response) => {
    const products = await prisma.product.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
      include: {
        category: { select: { name: true } },
      },
    });
    res.json({ products });
  },
);

export const getStorefrontProduct = asyncHandler(
  async (req: Request, res: Response) => {
    const slug = req.params.slug;
    if (typeof slug !== 'string' || !slug) {
      throw new HttpError(404, 'Product not found.');
    }

    const product = await prisma.product.findFirst({
      where: { slug, isActive: true },
      include: {
        category: { select: { name: true } },
      },
    });
    if (!product) throw new HttpError(404, 'Product not found.');

    const relatedProducts = await prisma.product.findMany({
      where: {
        isActive: true,
        categoryId: product.categoryId,
        id: { not: product.id },
      },
      take: 4,
      orderBy: { createdAt: 'desc' },
      include: {
        category: { select: { name: true } },
      },
    });
    res.json({ product, relatedProducts });
  },
);
