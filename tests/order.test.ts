import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { NextFunction, Request, Response } from 'express';

process.env.GOOGLE_CLIENT_ID ??= 'test-google-client-id';
process.env.GOOGLE_CLIENT_SECRET ??= 'test-google-client-secret';
process.env.SESSION_SECRET ??= 'test-session-secret-1234567890';
process.env.ACCESS_TOKEN_SECRET ??= 'test-access-secret-1234567890';
process.env.REFRESH_TOKEN_SECRET ??= 'test-refresh-secret-0987654321';
process.env.FRONTEND_URL ??= 'http://localhost:3000';
process.env.NODE_ENV ??= 'test';

import { prisma } from '../src/models/db';
import {
  cancelOrder,
  updateOrderAddress,
  updateOrderStatus,
} from '../src/controllers/order.controller';

const ORDER_UUID = '049f85da-e7fc-43ec-9056-ca4ec03019b0';
const PRODUCT_UUID = '00000000-0000-4000-8000-000000000001';
const originalTransaction = prisma.$transaction.bind(prisma);

function stubTransaction(impl: (fn: (tx: any) => Promise<any>) => Promise<any>) {
  Object.defineProperty(prisma, '$transaction', {
    value: impl,
    configurable: true,
    writable: true,
  });
}

function createMockRes() {
  let statusCode = 200;
  let jsonBody: unknown;
  let onDone: (() => void) | undefined;

  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(body: unknown) {
      jsonBody = body;
      onDone?.();
      return res;
    },
  } as unknown as Response;

  return {
    res,
    setOnDone(cb: () => void) {
      onDone = cb;
    },
    get statusCode() {
      return statusCode;
    },
    get jsonBody() {
      return jsonBody as any;
    },
  };
}

function invokeHandler(
  handler: (req: Request, res: Response, next: NextFunction) => unknown,
  req: Request,
  mockRes: ReturnType<typeof createMockRes>,
): Promise<unknown> {
  return new Promise((resolve) => {
    mockRes.setOnDone(() => resolve(undefined));
    handler(req, mockRes.res, ((err?: unknown) => resolve(err)) as NextFunction);
  });
}

describe('order cancellation & admin status updates', () => {
  afterEach(() => {
    Object.defineProperty(prisma, '$transaction', {
      value: originalTransaction,
      configurable: true,
      writable: true,
    });
  });

  it('cancels PENDING or CONFIRMED orders and restores product stock', async () => {
    const stockIncrements: Array<{ id: string; increment: number }> = [];
    const cancelledRecord = {
      id: ORDER_UUID,
      status: 'CANCELLED',
      items: [{ productId: PRODUCT_UUID, quantity: 2 }],
    };

    stubTransaction(async (fn) =>
      fn({
        order: {
          findFirst: async () => ({
            id: ORDER_UUID,
            status: 'CONFIRMED',
            items: [{ productId: PRODUCT_UUID, quantity: 2 }],
          }),
          updateMany: async () => ({ count: 1 }),
          findUnique: async () => cancelledRecord,
        },
        product: {
          update: async ({ where, data }: any) => {
            stockIncrements.push({
              id: where.id,
              increment: data.stock.increment,
            });
            return {};
          },
        },
      }),
    );

    const mockRes = createMockRes();
    const err = await invokeHandler(
      cancelOrder,
      {
        params: { id: ORDER_UUID },
        user: {
          id: 'user-1',
          email: 'u@example.com',
          name: 'User',
          avatar: null,
          provider: 'local',
          role: 'CUSTOMER',
        },
      } as unknown as Request,
      mockRes,
    );

    assert.equal(err, undefined);
    assert.equal(mockRes.jsonBody.order.status, 'CANCELLED');
    assert.deepEqual(stockIncrements, [{ id: PRODUCT_UUID, increment: 2 }]);
  });

  it('rejects cancelling SHIPPED or DELIVERED orders', async () => {
    for (const status of ['SHIPPED', 'DELIVERED'] as const) {
      stubTransaction(async (fn) =>
        fn({
          order: {
            findFirst: async () => ({
              id: ORDER_UUID,
              status,
              items: [{ productId: PRODUCT_UUID, quantity: 1 }],
            }),
          },
        }),
      );

      const mockRes = createMockRes();
      const err: any = await invokeHandler(
        cancelOrder,
        {
          params: { id: ORDER_UUID },
          user: {
            id: 'user-1',
            email: 'u@example.com',
            name: 'User',
            avatar: null,
            provider: 'local',
            role: 'CUSTOMER',
          },
        } as unknown as Request,
        mockRes,
      );

      assert.equal(err?.statusCode, 400);
      assert.match(err?.message, /shipped or delivered/i);
    }
  });

  it('allows admin to update order status and blocks cancelling shipped orders', async () => {
    let updatedTo: string | null = null;
    stubTransaction(async (fn) =>
      fn({
        order: {
          findUnique: async ({ include }: any) => {
            if (include?.user) {
              return { id: ORDER_UUID, status: updatedTo ?? 'SHIPPED', items: [] };
            }
            return {
              id: ORDER_UUID,
              status: 'CONFIRMED',
              items: [{ productId: PRODUCT_UUID, quantity: 1 }],
            };
          },
          updateMany: async ({ data }: any) => {
            updatedTo = data.status;
            return { count: 1 };
          },
        },
      }),
    );

    const mockRes = createMockRes();
    const err = await invokeHandler(
      updateOrderStatus,
      {
        params: { id: ORDER_UUID },
        body: { status: 'SHIPPED' },
        user: {
          id: 'admin-1',
          email: 'a@example.com',
          name: 'Admin',
          avatar: null,
          provider: 'local',
          role: 'ADMIN',
        },
      } as unknown as Request,
      mockRes,
    );

    assert.equal(err, undefined);
    assert.equal(mockRes.jsonBody.order.status, 'SHIPPED');

    stubTransaction(async (fn) =>
      fn({
        order: {
          findUnique: async () => ({
            id: ORDER_UUID,
            status: 'DELIVERED',
            items: [{ productId: PRODUCT_UUID, quantity: 1 }],
          }),
        },
      }),
    );

    const failRes = createMockRes();
    const cancelErr: any = await invokeHandler(
      updateOrderStatus,
      {
        params: { id: ORDER_UUID },
        body: { status: 'CANCELLED' },
      } as unknown as Request,
      failRes,
    );

    assert.equal(cancelErr?.statusCode, 400);
    assert.match(cancelErr?.message, /shipped or delivered/i);
  });

  it('updates the address for an unshipped customer order', async () => {
    let updateData: Record<string, unknown> | undefined;
    stubTransaction(async (fn) =>
      fn({
        order: {
          findFirst: async () => ({ id: ORDER_UUID, status: 'CONFIRMED' }),
          updateMany: async ({ where, data }: any) => {
            assert.deepEqual(where.status.in, ['PENDING', 'CONFIRMED']);
            updateData = data;
            return { count: 1 };
          },
          findUnique: async () => ({
            id: ORDER_UUID,
            status: 'CONFIRMED',
            shippingLine1: '15 New Street',
          }),
        },
      }),
    );

    const mockRes = createMockRes();
    const err = await invokeHandler(
      updateOrderAddress,
      {
        params: { id: ORDER_UUID },
        body: {
          shippingLine1: '15 New Street',
          shippingLine2: '',
          shippingCity: 'Lahore',
          shippingState: 'Punjab',
          shippingPostalCode: '54000',
          shippingCountry: 'Pakistan',
        },
        user: {
          id: 'user-1',
          email: 'u@example.com',
          name: 'User',
          avatar: null,
          provider: 'local',
          role: 'CUSTOMER',
        },
      } as unknown as Request,
      mockRes,
    );

    assert.equal(err, undefined);
    assert.equal(mockRes.jsonBody.order.shippingLine1, '15 New Street');
    assert.deepEqual(updateData, {
      shippingLine1: '15 New Street',
      shippingLine2: null,
      shippingCity: 'Lahore',
      shippingState: 'Punjab',
      shippingPostalCode: '54000',
      shippingCountry: 'Pakistan',
    });
  });

  it('does not allow changing the address after shipping', async () => {
    stubTransaction(async (fn) =>
      fn({
        order: {
          findFirst: async () => ({ id: ORDER_UUID, status: 'SHIPPED' }),
        },
      }),
    );

    const mockRes = createMockRes();
    const err: any = await invokeHandler(
      updateOrderAddress,
      {
        params: { id: ORDER_UUID },
        body: {
          shippingLine1: '15 New Street',
          shippingLine2: '',
          shippingCity: 'Lahore',
          shippingState: 'Punjab',
          shippingPostalCode: '54000',
          shippingCountry: 'Pakistan',
        },
        user: {
          id: 'user-1',
          email: 'u@example.com',
          name: 'User',
          avatar: null,
          provider: 'local',
          role: 'CUSTOMER',
        },
      } as unknown as Request,
      mockRes,
    );

    assert.equal(err?.statusCode, 400);
    assert.match(err?.message, /cannot be changed after the order has shipped/i);
  });
});
