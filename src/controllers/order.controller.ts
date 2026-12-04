import { Request, Response } from 'express';
import { prisma } from '../models/db';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/http-error';

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredText(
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

function optionalText(
  body: Record<string, unknown>,
  field: string,
  maxLength: number,
) {
  const value = body[field];
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.trim().length > maxLength) {
    throw new HttpError(400, `${field} must be ${maxLength} characters or fewer.`);
  }
  return value.trim() || null;
}

function orderId(req: Request) {
  const id = req.params.id;
  if (typeof id !== 'string' || !uuidPattern.test(id)) {
    throw new HttpError(400, 'A valid order ID is required.');
  }
  return id;
}

function parseItems(value: unknown) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 50) {
    throw new HttpError(400, 'Add between 1 and 50 items to your order.');
  }

  const quantities = new Map<string, number>();
  for (const item of value) {
    if (!isRecord(item)) {
      throw new HttpError(400, 'Each order item must include a product and quantity.');
    }
    const { productId, quantity } = item;
    if (
      typeof productId !== 'string' ||
      !uuidPattern.test(productId) ||
      typeof quantity !== 'number' ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 100
    ) {
      throw new HttpError(400, 'Order item details are invalid.');
    }

    const combinedQuantity = (quantities.get(productId) ?? 0) + quantity;
    if (combinedQuantity > 100) {
      throw new HttpError(400, 'The quantity for a product cannot exceed 100.');
    }
    quantities.set(productId, combinedQuantity);
  }
  return quantities;
}

export const getMyOrders = asyncHandler(async (req: Request, res: Response) => {
  const orders = await prisma.order.findMany({
    where: req.user!.role === 'ADMIN' ? {} : { userId: req.user!.id },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      status: true,
      subtotal: true,
      shippingFee: true,
      total: true,
      createdAt: true,
      items: {
        select: { productName: true, unitPrice: true, quantity: true },
      },
    },
  });
  res.json({ orders });
});

export const getMyOrder = asyncHandler(async (req: Request, res: Response) => {
  const order = await prisma.order.findFirst({
    where: {
      id: orderId(req),
      ...(req.user!.role === 'ADMIN' ? {} : { userId: req.user!.id }),
    },
    include: {
      items: {
        select: {
          id: true,
          productId: true,
          productName: true,
          unitPrice: true,
          quantity: true,
        },
      },
    },
  });
  if (!order) throw new HttpError(404, 'Order not found.');
  res.json({ order });
});

export const createOrder = asyncHandler(async (req: Request, res: Response) => {
  if (!isRecord(req.body)) {
    throw new HttpError(400, 'Order details are required.');
  }

  const quantities = parseItems(req.body.items);
  const shipping = {
    shippingName: requiredText(req.body, 'shippingName', 120),
    shippingPhone: requiredText(req.body, 'shippingPhone', 40),
    shippingLine1: requiredText(req.body, 'shippingLine1', 200),
    shippingLine2: optionalText(req.body, 'shippingLine2', 200),
    shippingCity: requiredText(req.body, 'shippingCity', 100),
    shippingState: requiredText(req.body, 'shippingState', 100),
    shippingPostalCode: requiredText(req.body, 'shippingPostalCode', 32),
    shippingCountry: requiredText(req.body, 'shippingCountry', 100),
  };

  const order = await prisma.$transaction(async (transaction) => {
    const products = await transaction.product.findMany({
      where: {
        id: { in: [...quantities.keys()] },
        isActive: true,
      },
      select: { id: true, name: true, price: true },
    });

    if (products.length !== quantities.size) {
      throw new HttpError(400, 'One or more selected products are unavailable.');
    }

    let subtotal = 0;
    for (const product of products) {
      const quantity = quantities.get(product.id)!;
      const stockUpdate = await transaction.product.updateMany({
        where: {
          id: product.id,
          isActive: true,
          stock: { gte: quantity },
        },
        data: { stock: { decrement: quantity } },
      });
      if (stockUpdate.count !== 1) {
        throw new HttpError(409, `${product.name} does not have enough stock.`);
      }
      subtotal += Number(product.price) * quantity;
    }

    const amount = subtotal.toFixed(2);
    return transaction.order.create({
      data: {
        userId: req.user!.id,
        ...shipping,
        subtotal: amount,
        shippingFee: '0.00',
        total: amount,
        items: {
          create: products.map((product) => ({
            productId: product.id,
            productName: product.name,
            unitPrice: product.price,
            quantity: quantities.get(product.id)!,
          })),
        },
      },
      include: { items: true },
    });
  });

  res.status(201).json({ order });
});

export const getAdminOrders = asyncHandler(
  async (_req: Request, res: Response) => {
    const orders = await prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, name: true, email: true } },
        items: {
          select: { productName: true, unitPrice: true, quantity: true },
        },
      },
    });
    res.json({ orders });
  },
);
