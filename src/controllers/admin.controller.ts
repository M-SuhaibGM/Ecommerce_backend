import { Request, Response } from 'express';
import { prisma } from '../models/db';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/http-error';

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(
  body: Record<string, unknown>,
  field: string,
  maxLength: number,
) {
  const value = body[field];
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.trim().length > maxLength
  ) {
    throw new HttpError(400, `A valid ${field} is required.`);
  }
  return value.trim();
}

function optionalDescription(body: Record<string, unknown>) {
  const value = body.description;
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.trim().length > 5000) {
    throw new HttpError(400, 'Description must be 5000 characters or fewer.');
  }
  return value.trim() || null;
}

function resourceId(req: Request) {
  const id = req.params.id;
  if (typeof id !== 'string' || !uuidPattern.test(id)) {
    throw new HttpError(400, 'A valid resource ID is required.');
  }
  return id;
}

function parseCategory(body: unknown) {
  if (!isRecord(body)) throw new HttpError(400, 'Category details are required.');
  const name = requiredString(body, 'name', 120);
  const slug = requiredString(body, 'slug', 140).toLowerCase();
  if (!slugPattern.test(slug)) {
    throw new HttpError(400, 'Slug can contain lowercase letters, numbers, and hyphens.');
  }
  return { name, slug, description: optionalDescription(body) };
}

function parseProduct(body: unknown) {
  if (!isRecord(body)) throw new HttpError(400, 'Product details are required.');

  const name = requiredString(body, 'name', 200);
  const slug = requiredString(body, 'slug', 220).toLowerCase();
  const categoryId = requiredString(body, 'categoryId', 36);
  const description = requiredString(body, 'description', 10000);
  const sku = requiredString(body, 'sku', 100);
  const { price, stock, images, isActive } = body;

  if (!slugPattern.test(slug)) {
    throw new HttpError(400, 'Slug can contain lowercase letters, numbers, and hyphens.');
  }
  if (!uuidPattern.test(categoryId)) {
    throw new HttpError(400, 'Choose a valid product category.');
  }
  if (
    typeof price !== 'number' ||
    !Number.isFinite(price) ||
    price < 0 ||
    price >= 100000000
  ) {
    throw new HttpError(400, 'Enter a valid product price.');
  }
  if (
    typeof stock !== 'number' ||
    !Number.isInteger(stock) ||
    stock < 0 ||
    stock > 1000000000
  ) {
    throw new HttpError(400, 'Enter a valid stock quantity.');
  }
  if (
    !Array.isArray(images) ||
    images.length > 20 ||
    images.some(
      (image) =>
        typeof image !== 'string' ||
        image.trim().length === 0 ||
        image.trim().length > 2048,
    )
  ) {
    throw new HttpError(400, 'Product images must be valid non-empty URLs.');
  }
  if (typeof isActive !== 'boolean') {
    throw new HttpError(400, 'Choose whether the product is visible in the storefront.');
  }

  return {
    name,
    slug,
    categoryId,
    description,
    sku,
    price: price.toFixed(2),
    stock,
    images: images.map((image) => image.trim()),
    isActive,
  };
}

export const getDashboard = asyncHandler(
  async (_req: Request, res: Response) => {
    const [orders, customers, products, categories, revenue] = await Promise.all([
      prisma.order.count(),
      prisma.user.count({ where: { role: 'CUSTOMER' } }),
      prisma.product.count(),
      prisma.category.count(),
      prisma.order.aggregate({ _sum: { total: true } }),
    ]);

    res.json({
      data: [
        { name: 'Orders', value: orders },
        { name: 'Customers', value: customers },
        { name: 'Products', value: products },
        { name: 'Categories', value: categories },
        { name: 'Revenue', value: revenue._sum.total?.toString() ?? '0.00' },
      ],
    });
  },
);

export const getProducts = asyncHandler(
  async (_req: Request, res: Response) => {
    const products = await prisma.product.findMany({
      orderBy: { createdAt: 'desc' },
      include: { category: { select: { id: true, name: true } } },
    });
    res.json({ products });
  },
);

export const getProduct = asyncHandler(async (req: Request, res: Response) => {
  const product = await prisma.product.findUnique({
    where: { id: resourceId(req) },
    include: { category: { select: { id: true, name: true } } },
  });
  if (!product) throw new HttpError(404, 'Product not found.');
  res.json({ product });
});

export const createProduct = asyncHandler(
  async (req: Request, res: Response) => {
    const product = await prisma.product.create({ data: parseProduct(req.body) });
    res.status(201).json({ product });
  },
);

export const updateProduct = asyncHandler(
  async (req: Request, res: Response) => {
    const product = await prisma.product.update({
      where: { id: resourceId(req) },
      data: parseProduct(req.body),
    });
    res.json({ product });
  },
);

export const getCategories = asyncHandler(
  async (_req: Request, res: Response) => {
    const categories = await prisma.category.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { products: true } } },
    });
    res.json({ categories });
  },
);

export const createCategory = asyncHandler(
  async (req: Request, res: Response) => {
    const category = await prisma.category.create({ data: parseCategory(req.body) });
    res.status(201).json({ category });
  },
);

export const getCustomers = asyncHandler(
  async (_req: Request, res: Response) => {
    const customers = await prisma.user.findMany({
      where: { role: 'CUSTOMER' },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        createdAt: true,
        _count: { select: { orders: true } },
      },
    });
    res.json({ customers });
  },
);
