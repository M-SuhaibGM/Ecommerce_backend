import { Request, Response } from 'express';
import type { OrderStatus } from '../generated/prisma';
import { prisma } from '../models/db';
import { asyncHandler } from '../utils/asyncHandler';
import { HttpError } from '../utils/http-error';

const VALID_ORDER_STATUSES: readonly OrderStatus[] = [
  'PENDING',
  'CONFIRMED',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
];

const CANCELLABLE_STATUSES: readonly OrderStatus[] = ['PENDING', 'CONFIRMED'];

const orderItemSelect = {
  id: true,
  productId: true,
  productName: true,
  unitPrice: true,
  quantity: true,
  product: {
    select: {
      slug: true,
      images: true,
    },
  },
};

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

function locationText(body: Record<string, unknown>, field: string) {
  const value = requiredText(body, field, 100);
  if (!/^[\p{L}\p{M}][\p{L}\p{M}\p{Zs}.'’-]*$/u.test(value)) {
    throw new HttpError(
      400,
      `${field} may contain letters, spaces, apostrophes, periods, and hyphens only.`,
    );
  }
  return value;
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

function addressText(
  body: Record<string, unknown>,
  field: string,
): string;
function addressText(
  body: Record<string, unknown>,
  field: string,
  optional: true,
): string | null;
function addressText(
  body: Record<string, unknown>,
  field: string,
  optional = false,
): string | null {
  const value = optional
    ? optionalText(body, field, 200)
    : requiredText(body, field, 200);
  if (
    value !== null &&
    !/^[\p{L}\p{M}\p{N}\p{Zs}.,#/'’&()-]+$/u.test(value)
  ) {
    throw new HttpError(400, `${field} contains unsupported characters.`);
  }
  return value;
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
      updatedAt: true,
      items: {
        select: orderItemSelect,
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
      user: { select: { id: true, name: true, email: true } },
      items: {
        select: orderItemSelect,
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
  const shippingName = requiredText(req.body, 'shippingName', 120);
  if (!/^[\p{L}\p{M}][\p{L}\p{M}\p{Zs}.'’-]*$/u.test(shippingName)) {
    throw new HttpError(
      400,
      'Full name may contain letters, spaces, apostrophes, periods, and hyphens only.',
    );
  }

  const shippingPhone = requiredText(req.body, 'shippingPhone', 13);
  if (!/^\+92\d{10}$/.test(shippingPhone)) {
    throw new HttpError(400, 'Phone must be +92 followed by exactly 10 digits.');
  }

  const shippingPostalCode = requiredText(req.body, 'shippingPostalCode', 5);
  if (!/^\d{5}$/.test(shippingPostalCode)) {
    throw new HttpError(400, 'Postal code must contain exactly 5 digits.');
  }

  const shipping = {
    shippingName,
    shippingPhone,
    shippingLine1: addressText(req.body, 'shippingLine1'),
    shippingLine2: addressText(req.body, 'shippingLine2', true),
    shippingCity: locationText(req.body, 'shippingCity'),
    shippingState: locationText(req.body, 'shippingState'),
    shippingPostalCode,
    shippingCountry: locationText(req.body, 'shippingCountry'),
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
      include: {
        items: { select: orderItemSelect },
      },
    });
  });

  res.status(201).json({ order });
});

export const cancelOrder = asyncHandler(async (req: Request, res: Response) => {
  const id = orderId(req);
  const isAdmin = req.user!.role === 'ADMIN';

  const order = await prisma.$transaction(async (transaction) => {
    const existing = await transaction.order.findFirst({
      where: {
        id,
        ...(isAdmin ? {} : { userId: req.user!.id }),
      },
      include: {
        items: { select: { productId: true, quantity: true } },
      },
    });

    if (!existing) {
      throw new HttpError(404, 'Order not found.');
    }
    if (existing.status === 'CANCELLED') {
      throw new HttpError(400, 'This order has already been cancelled.');
    }
    if (!CANCELLABLE_STATUSES.includes(existing.status)) {
      throw new HttpError(
        400,
        'Cannot cancel an order after it has been shipped or delivered.',
      );
    }

    const updated = await transaction.order.updateMany({
      where: {
        id: existing.id,
        status: { in: [...CANCELLABLE_STATUSES] },
      },
      data: { status: 'CANCELLED' },
    });
    if (updated.count !== 1) {
      throw new HttpError(409, 'Order status changed before it could be cancelled.');
    }

    for (const item of existing.items) {
      await transaction.product.update({
        where: { id: item.productId },
        data: { stock: { increment: item.quantity } },
      });
    }

    return transaction.order.findUnique({
      where: { id: existing.id },
      include: {
        user: { select: { id: true, name: true, email: true } },
        items: { select: orderItemSelect },
      },
    });
  });

  res.json({ order });
});

export const updateOrderAddress = asyncHandler(
  async (req: Request, res: Response) => {
    const id = orderId(req);
    if (!isRecord(req.body)) {
      throw new HttpError(400, 'Shipping address details are required.');
    }

    const shippingAddress = {
      shippingLine1: addressText(req.body, 'shippingLine1'),
      shippingLine2: addressText(req.body, 'shippingLine2', true),
      shippingCity: locationText(req.body, 'shippingCity'),
      shippingState: locationText(req.body, 'shippingState'),
      shippingPostalCode: requiredText(req.body, 'shippingPostalCode', 5),
      shippingCountry: locationText(req.body, 'shippingCountry'),
    };
    if (!/^\d{5}$/.test(shippingAddress.shippingPostalCode)) {
      throw new HttpError(400, 'Postal code must contain exactly 5 digits.');
    }

    const isAdmin = req.user!.role === 'ADMIN';
    const order = await prisma.$transaction(async (transaction) => {
      const existing = await transaction.order.findFirst({
        where: {
          id,
          ...(isAdmin ? {} : { userId: req.user!.id }),
        },
      });
      if (!existing) {
        throw new HttpError(404, 'Order not found.');
      }
      if (!CANCELLABLE_STATUSES.includes(existing.status)) {
        throw new HttpError(
          400,
          'Shipping address cannot be changed after the order has shipped.',
        );
      }

      const updated = await transaction.order.updateMany({
        where: {
          id: existing.id,
          status: { in: [...CANCELLABLE_STATUSES] },
        },
        data: shippingAddress,
      });
      if (updated.count !== 1) {
        throw new HttpError(
          409,
          'Order status changed before the shipping address could be updated. Please retry.',
        );
      }

      return transaction.order.findUnique({
        where: { id: existing.id },
        include: {
          user: { select: { id: true, name: true, email: true } },
          items: { select: orderItemSelect },
        },
      });
    });

    res.json({ order });
  },
);

export const getAdminOrders = asyncHandler(
  async (_req: Request, res: Response) => {
    const orders = await prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, name: true, email: true } },
        items: {
          select: orderItemSelect,
        },
      },
    });
    res.json({ orders });
  },
);

export const updateOrderStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const id = orderId(req);
    if (!isRecord(req.body)) {
      throw new HttpError(400, 'Order status details are required.');
    }

    const nextStatus = req.body.status;
    if (
      typeof nextStatus !== 'string' ||
      !VALID_ORDER_STATUSES.includes(nextStatus as OrderStatus)
    ) {
      throw new HttpError(400, 'Choose a valid order status.');
    }
    const status = nextStatus as OrderStatus;

    const order = await prisma.$transaction(async (transaction) => {
      const existing = await transaction.order.findUnique({
        where: { id },
        include: {
          items: { select: { productId: true, quantity: true } },
        },
      });
      if (!existing) {
        throw new HttpError(404, 'Order not found.');
      }

      if (existing.status !== status) {
        if (existing.status === 'CANCELLED') {
          throw new HttpError(
            400,
            'Cancelled orders cannot be moved to another status.',
          );
        }
        if (
          status === 'CANCELLED' &&
          !CANCELLABLE_STATUSES.includes(existing.status)
        ) {
          throw new HttpError(
            400,
            'Cannot cancel an order after it has been shipped or delivered.',
          );
        }

        const updated = await transaction.order.updateMany({
          where: { id: existing.id, status: existing.status },
          data: { status },
        });
        if (updated.count !== 1) {
          throw new HttpError(409, 'Order was updated concurrently. Please retry.');
        }

        if (status === 'CANCELLED') {
          for (const item of existing.items) {
            await transaction.product.update({
              where: { id: item.productId },
              data: { stock: { increment: item.quantity } },
            });
          }
        }
      }

      return transaction.order.findUnique({
        where: { id: existing.id },
        include: {
          user: { select: { id: true, name: true, email: true } },
          items: { select: orderItemSelect },
        },
      });
    });

    res.json({ order });
  },
);
