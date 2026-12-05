import { Request, Response } from 'express';
import { hash } from 'bcryptjs';
import type { OrderStatus, Role } from '../generated/prisma';
import { prisma } from '../models/db';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/http-error';

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BCRYPT_ROUNDS = 12;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPrismaError(error: unknown, code: string) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === code
  );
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

function parseEmail(value: unknown) {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  return email;
}

function parseRole(value: unknown): Role {
  if (value === 'ADMIN' || value === 'CUSTOMER') return value;
  throw new HttpError(400, 'Role must be either CUSTOMER or ADMIN.');
}

function parseCategory(body: unknown) {
  if (!isRecord(body)) throw new HttpError(400, 'Category details are required.');
  const name = requiredString(body, 'name', 120);
  const slug = requiredString(body, 'slug', 140).toLowerCase();
  if (!slugPattern.test(slug)) {
    throw new HttpError(
      400,
      'Slug can contain lowercase letters, numbers, and hyphens.',
    );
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
    throw new HttpError(
      400,
      'Slug can contain lowercase letters, numbers, and hyphens.',
    );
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
    throw new HttpError(
      400,
      'Choose whether the product is visible in the storefront.',
    );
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
    const [
      orders,
      pendingOrders,
      customers,
      products,
      activeProducts,
      lowStockProducts,
      categories,
      revenue,
      statusGroups,
      recentOrders,
      lowStockItems,
    ] = await Promise.all([
      prisma.order.count(),
      prisma.order.count({
        where: { status: { in: ['PENDING', 'CONFIRMED'] } },
      }),
      prisma.user.count({ where: { role: 'CUSTOMER' } }),
      prisma.product.count(),
      prisma.product.count({ where: { isActive: true } }),
      prisma.product.count({ where: { stock: { lte: 5 } } }),
      prisma.category.count(),
      prisma.order.aggregate({
        where: { status: { not: 'CANCELLED' } },
        _sum: { total: true },
      }),
      prisma.order.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      prisma.order.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          total: true,
          shippingFee: true,
          createdAt: true,
          user: { select: { id: true, name: true, email: true } },
          items: {
            select: {
              id: true,
              productId: true,
              productName: true,
              unitPrice: true,
              quantity: true,
              product: { select: { slug: true, images: true } },
            },
          },
        },
      }),
      prisma.product.findMany({
        where: { stock: { lte: 5 } },
        take: 5,
        orderBy: [{ stock: 'asc' }, { updatedAt: 'desc' }],
        select: {
          id: true,
          name: true,
          sku: true,
          stock: true,
          price: true,
          images: true,
          isActive: true,
        },
      }),
    ]);

    const ordersByStatus: Record<OrderStatus, number> = {
      PENDING: 0,
      CONFIRMED: 0,
      SHIPPED: 0,
      DELIVERED: 0,
      CANCELLED: 0,
    };
    for (const group of statusGroups) {
      ordersByStatus[group.status] = group._count._all;
    }

    res.json({
      stats: {
        orders,
        pendingOrders,
        customers,
        products,
        activeProducts,
        lowStockProducts,
        categories,
        revenue: revenue._sum.total?.toString() ?? '0.00',
      },
      ordersByStatus,
      recentOrders,
      lowStockItems,
    });
  },
);

export const getProducts = asyncHandler(
  async (_req: Request, res: Response) => {
    const products = await prisma.product.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        _count: { select: { orderItems: true } },
      },
    });
    res.json({ products });
  },
);

export const getProduct = asyncHandler(async (req: Request, res: Response) => {
  const product = await prisma.product.findUnique({
    where: { id: resourceId(req) },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      _count: { select: { orderItems: true } },
    },
  });
  if (!product) throw new HttpError(404, 'Product not found.');
  res.json({ product });
});

export const createProduct = asyncHandler(
  async (req: Request, res: Response) => {
    const data = parseProduct(req.body);
    try {
      const product = await prisma.product.create({
        data,
        include: {
          category: { select: { id: true, name: true, slug: true } },
          _count: { select: { orderItems: true } },
        },
      });
      res.status(201).json({ product });
    } catch (error) {
      if (isPrismaError(error, 'P2002')) {
        throw new HttpError(
          409,
          'A product with this slug or SKU already exists.',
        );
      }
      if (isPrismaError(error, 'P2003')) {
        throw new HttpError(400, 'Selected category does not exist.');
      }
      throw error;
    }
  },
);

export const updateProduct = asyncHandler(
  async (req: Request, res: Response) => {
    const id = resourceId(req);
    const data = parseProduct(req.body);
    try {
      const product = await prisma.product.update({
        where: { id },
        data,
        include: {
          category: { select: { id: true, name: true, slug: true } },
          _count: { select: { orderItems: true } },
        },
      });
      res.json({ product });
    } catch (error) {
      if (isPrismaError(error, 'P2025')) {
        throw new HttpError(404, 'Product not found.');
      }
      if (isPrismaError(error, 'P2002')) {
        throw new HttpError(
          409,
          'Another product already uses this slug or SKU.',
        );
      }
      if (isPrismaError(error, 'P2003')) {
        throw new HttpError(400, 'Selected category does not exist.');
      }
      throw error;
    }
  },
);

export const updateProductStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const id = resourceId(req);
    if (!isRecord(req.body) || typeof req.body.isActive !== 'boolean') {
      throw new HttpError(400, 'Choose whether the product should be visible.');
    }

    try {
      const product = await prisma.product.update({
        where: { id },
        data: { isActive: req.body.isActive },
        include: {
          category: { select: { id: true, name: true, slug: true } },
          _count: { select: { orderItems: true } },
        },
      });
      res.json({ product });
    } catch (error) {
      if (isPrismaError(error, 'P2025')) {
        throw new HttpError(404, 'Product not found.');
      }
      throw error;
    }
  },
);

export const deleteProduct = asyncHandler(
  async (req: Request, res: Response) => {
    const id = resourceId(req);
    const existing = await prisma.product.findUnique({
      where: { id },
      select: { id: true, _count: { select: { orderItems: true } } },
    });
    if (!existing) throw new HttpError(404, 'Product not found.');
    if (existing._count.orderItems > 0) {
      throw new HttpError(
        409,
        'This product appears in past orders and cannot be deleted. Hide it from the storefront instead.',
      );
    }

    await prisma.product.delete({ where: { id } });
    res.json({ success: true });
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

export const getCategory = asyncHandler(
  async (req: Request, res: Response) => {
    const category = await prisma.category.findUnique({
      where: { id: resourceId(req) },
      include: { _count: { select: { products: true } } },
    });
    if (!category) throw new HttpError(404, 'Category not found.');
    res.json({ category });
  },
);

export const createCategory = asyncHandler(
  async (req: Request, res: Response) => {
    const data = parseCategory(req.body);
    try {
      const category = await prisma.category.create({
        data,
        include: { _count: { select: { products: true } } },
      });
      res.status(201).json({ category });
    } catch (error) {
      if (isPrismaError(error, 'P2002')) {
        throw new HttpError(
          409,
          'A category with this name or slug already exists.',
        );
      }
      throw error;
    }
  },
);

export const updateCategory = asyncHandler(
  async (req: Request, res: Response) => {
    const id = resourceId(req);
    const data = parseCategory(req.body);
    try {
      const category = await prisma.category.update({
        where: { id },
        data,
        include: { _count: { select: { products: true } } },
      });
      res.json({ category });
    } catch (error) {
      if (isPrismaError(error, 'P2025')) {
        throw new HttpError(404, 'Category not found.');
      }
      if (isPrismaError(error, 'P2002')) {
        throw new HttpError(
          409,
          'Another category already uses this name or slug.',
        );
      }
      throw error;
    }
  },
);

export const deleteCategory = asyncHandler(
  async (req: Request, res: Response) => {
    const id = resourceId(req);
    const existing = await prisma.category.findUnique({
      where: { id },
      select: { id: true, _count: { select: { products: true } } },
    });
    if (!existing) throw new HttpError(404, 'Category not found.');
    if (existing._count.products > 0) {
      throw new HttpError(
        409,
        'Move or delete all products in this category before deleting it.',
      );
    }

    await prisma.category.delete({ where: { id } });
    res.json({ success: true });
  },
);

export const getCustomers = asyncHandler(
  async (_req: Request, res: Response) => {
    const [users, spendGroups] = await Promise.all([
      prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
          role: true,
          passwordHash: true,
          createdAt: true,
          _count: { select: { orders: true } },
        },
      }),
      prisma.order.groupBy({
        by: ['userId'],
        where: { status: { not: 'CANCELLED' } },
        _sum: { total: true },
      }),
    ]);

    const spendByUser = new Map<string, string>(
      spendGroups.map((entry) => [
        entry.userId,
        entry._sum.total?.toString() ?? '0.00',
      ]),
    );

    const customers = users.map(({ passwordHash, ...user }) => ({
      ...user,
      provider: passwordHash ? 'local' : 'google',
      totalSpent: spendByUser.get(user.id) ?? '0.00',
    }));

    res.json({ customers });
  },
);

export const createCustomer = asyncHandler(
  async (req: Request, res: Response) => {
    if (!isRecord(req.body)) {
      throw new HttpError(400, 'Customer details are required.');
    }

    const name = requiredString(req.body, 'name', 100);
    const email = parseEmail(req.body.email);
    const role =
      req.body.role === undefined ? 'CUSTOMER' : parseRole(req.body.role);

    let passwordHash: string | null = null;
    if (
      typeof req.body.password === 'string' &&
      req.body.password.length > 0
    ) {
      const password = req.body.password;
      if (password.length < 8) {
        throw new HttpError(
          400,
          'Password must be at least 8 characters long.',
        );
      }
      if (Buffer.byteLength(password, 'utf8') > 72) {
        throw new HttpError(400, 'Password must not exceed 72 UTF-8 bytes.');
      }
      passwordHash = await hash(password, BCRYPT_ROUNDS);
    }

    try {
      const created = await prisma.user.create({
        data: { name, email, role, passwordHash },
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
          role: true,
          createdAt: true,
          _count: { select: { orders: true } },
        },
      });
      res.status(201).json({
        customer: {
          ...created,
          provider: passwordHash ? 'local' : 'google',
          totalSpent: '0.00',
        },
      });
    } catch (error) {
      if (isPrismaError(error, 'P2002')) {
        throw new HttpError(409, 'An account with this email already exists.');
      }
      throw error;
    }
  },
);

export const updateCustomer = asyncHandler(
  async (req: Request, res: Response) => {
    const id = resourceId(req);
    if (!isRecord(req.body)) {
      throw new HttpError(400, 'Customer details are required.');
    }

    const name = requiredString(req.body, 'name', 100);
    const email = parseEmail(req.body.email);
    const role = parseRole(req.body.role);

    if (req.user?.id === id && role !== 'ADMIN') {
      throw new HttpError(
        400,
        'You cannot remove administrator access from your own account.',
      );
    }

    try {
      const updated = await prisma.user.update({
        where: { id },
        data: { name, email, role },
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
          role: true,
          passwordHash: true,
          createdAt: true,
          _count: { select: { orders: true } },
        },
      });

      const spend = await prisma.order.aggregate({
        where: { userId: id, status: { not: 'CANCELLED' } },
        _sum: { total: true },
      });

      const { passwordHash, ...safe } = updated;
      res.json({
        customer: {
          ...safe,
          provider: passwordHash ? 'local' : 'google',
          totalSpent: spend._sum.total?.toString() ?? '0.00',
        },
      });
    } catch (error) {
      if (isPrismaError(error, 'P2025')) {
        throw new HttpError(404, 'Customer account not found.');
      }
      if (isPrismaError(error, 'P2002')) {
        throw new HttpError(
          409,
          'Another account already uses this email address.',
        );
      }
      throw error;
    }
  },
);

export const deleteCustomer = asyncHandler(
  async (req: Request, res: Response) => {
    const id = resourceId(req);
    if (req.user?.id === id) {
      throw new HttpError(
        400,
        'You cannot delete your own active administrator account.',
      );
    }

    const existing = await prisma.user.findUnique({
      where: { id },
      select: { id: true, _count: { select: { orders: true } } },
    });
    if (!existing) throw new HttpError(404, 'Customer account not found.');
    if (existing._count.orders > 0) {
      throw new HttpError(
        409,
        'Accounts with order history cannot be deleted.',
      );
    }

    await prisma.user.delete({ where: { id } });
    res.json({ success: true });
  },
);
