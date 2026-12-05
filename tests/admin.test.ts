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
  deleteCategory,
  deleteCustomer,
  deleteProduct,
  getDashboard,
  updateCategory,
  updateCustomer,
  updateProductStatus,
} from '../src/controllers/admin.controller';
import {
  getStorefrontProduct,
  getStorefrontProducts,
} from '../src/controllers/product.controller';

const UUID_1 = '10000000-0000-4000-8000-000000000001';
const UUID_2 = '10000000-0000-4000-8000-000000000002';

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

function stubModel(model: any, methodName: string, impl: any) {
  const original = model[methodName];
  Object.defineProperty(model, methodName, {
    value: impl,
    configurable: true,
    writable: true,
  });
  return () => {
    Object.defineProperty(model, methodName, {
      value: original,
      configurable: true,
      writable: true,
    });
  };
}

describe('admin CRUD controllers', () => {
  const restores: Array<() => void> = [];

  afterEach(() => {
    while (restores.length > 0) {
      restores.pop()!();
    }
  });

  it('prevents deleting a product referenced by orders and deletes unused products', async () => {
    restores.push(
      stubModel(prisma.product, 'findUnique', async () => ({
        id: UUID_1,
        _count: { orderItems: 2 },
      })),
    );

    const errRes = createMockRes();
    const err: any = await invokeHandler(
      deleteProduct,
      { params: { id: UUID_1 } } as unknown as Request,
      errRes,
    );
    assert.equal(err?.statusCode, 409);

    let deletedId = '';
    restores.push(
      stubModel(prisma.product, 'findUnique', async () => ({
        id: UUID_2,
        _count: { orderItems: 0 },
      })),
      stubModel(prisma.product, 'delete', async ({ where }: any) => {
        deletedId = where.id;
        return { id: where.id };
      }),
    );

    const okRes = createMockRes();
    const okErr = await invokeHandler(
      deleteProduct,
      { params: { id: UUID_2 } } as unknown as Request,
      okRes,
    );
    assert.equal(okErr, undefined);
    assert.equal(deletedId, UUID_2);
    assert.equal(okRes.jsonBody.success, true);
  });

  it('toggles product visibility via updateProductStatus', async () => {
    restores.push(
      stubModel(prisma.product, 'update', async ({ data }: any) => ({
        id: UUID_1,
        isActive: data.isActive,
      })),
    );

    const mockRes = createMockRes();
    const err = await invokeHandler(
      updateProductStatus,
      { params: { id: UUID_1 }, body: { isActive: false } } as unknown as Request,
      mockRes,
    );
    assert.equal(err, undefined);
    assert.equal(mockRes.jsonBody.product.isActive, false);
  });

  it('updates categories and blocks deleting non-empty categories', async () => {
    restores.push(
      stubModel(prisma.category, 'update', async ({ data }: any) => ({
        id: UUID_1,
        ...data,
        _count: { products: 1 },
      })),
    );

    const updateRes = createMockRes();
    const updateErr = await invokeHandler(
      updateCategory,
      {
        params: { id: UUID_1 },
        body: { name: 'Lighting', slug: 'lighting', description: 'Warm lamps' },
      } as unknown as Request,
      updateRes,
    );
    assert.equal(updateErr, undefined);
    assert.equal(updateRes.jsonBody.category.name, 'Lighting');

    restores.push(
      stubModel(prisma.category, 'findUnique', async () => ({
        id: UUID_1,
        _count: { products: 3 },
      })),
    );

    const delRes = createMockRes();
    const delErr: any = await invokeHandler(
      deleteCategory,
      { params: { id: UUID_1 } } as unknown as Request,
      delRes,
    );
    assert.equal(delErr?.statusCode, 409);
  });

  it('guards self-demotion and self-deletion for admin customer operations', async () => {
    const adminUser = {
      id: UUID_1,
      email: 'admin@example.com',
      name: 'Admin',
      avatar: null,
      provider: 'local',
      role: 'ADMIN' as const,
    };

    const demoteRes = createMockRes();
    const demoteErr: any = await invokeHandler(
      updateCustomer,
      {
        params: { id: UUID_1 },
        body: { name: 'Admin', email: 'admin@example.com', role: 'CUSTOMER' },
        user: adminUser,
      } as unknown as Request,
      demoteRes,
    );
    assert.equal(demoteErr?.statusCode, 400);

    const selfDelRes = createMockRes();
    const selfDelErr: any = await invokeHandler(
      deleteCustomer,
      {
        params: { id: UUID_1 },
        user: adminUser,
      } as unknown as Request,
      selfDelRes,
    );
    assert.equal(selfDelErr?.statusCode, 400);

    restores.push(
      stubModel(prisma.user, 'findUnique', async () => ({
        id: UUID_2,
        _count: { orders: 1 },
      })),
    );
    const hasOrdersRes = createMockRes();
    const hasOrdersErr: any = await invokeHandler(
      deleteCustomer,
      {
        params: { id: UUID_2 },
        user: adminUser,
      } as unknown as Request,
      hasOrdersRes,
    );
    assert.equal(hasOrdersErr?.statusCode, 409);
  });

  it('returns structured dashboard stats, pipeline counts, and alerts', async () => {
    restores.push(
      stubModel(prisma.order, 'count', async () => 5),
      stubModel(prisma.user, 'count', async () => 3),
      stubModel(prisma.product, 'count', async () => 8),
      stubModel(prisma.category, 'count', async () => 5),
      stubModel(prisma.order, 'aggregate', async () => ({
        _sum: { total: '990.50' },
      })),
      stubModel(prisma.order, 'groupBy', async () => [
        { status: 'PENDING', _count: { _all: 2 } },
        { status: 'DELIVERED', _count: { _all: 3 } },
      ]),
      stubModel(prisma.order, 'findMany', async () => []),
      stubModel(prisma.product, 'findMany', async () => []),
    );

    const dashRes = createMockRes();
    const err = await invokeHandler(getDashboard, {} as Request, dashRes);
    assert.equal(err, undefined);
    assert.equal(dashRes.jsonBody.stats.revenue, '990.50');
    assert.equal(dashRes.jsonBody.ordersByStatus.PENDING, 2);
    assert.equal(dashRes.jsonBody.ordersByStatus.DELIVERED, 3);
    assert.equal(dashRes.jsonBody.ordersByStatus.CANCELLED, 0);
  });
});

describe('storefront product controllers', () => {
  const restores: Array<() => void> = [];

  afterEach(() => {
    while (restores.length > 0) {
      restores.pop()!();
    }
  });

  it('lists only active products for the storefront', async () => {
    const product = {
      id: UUID_1,
      slug: 'new-lamp',
      isActive: true,
      category: { name: 'Lighting' },
    };
    let query: any;
    restores.push(
      stubModel(prisma.product, 'findMany', async (args: any) => {
        query = args;
        return [product];
      }),
    );

    const mockRes = createMockRes();
    const err = await invokeHandler(getStorefrontProducts, {} as Request, mockRes);

    assert.equal(err, undefined);
    assert.deepEqual(query.where, { isActive: true });
    assert.deepEqual(mockRes.jsonBody.products, [product]);
  });

  it('returns an active product and related active products by slug', async () => {
    const product = {
      id: UUID_1,
      slug: 'new-lamp',
      categoryId: UUID_2,
      isActive: true,
      category: { name: 'Lighting' },
    };
    const related = [{ id: UUID_2, slug: 'another-lamp' }];
    let relatedQuery: any;
    restores.push(
      stubModel(prisma.product, 'findFirst', async (args: any) => {
        assert.deepEqual(args.where, { slug: 'new-lamp', isActive: true });
        return product;
      }),
      stubModel(prisma.product, 'findMany', async (args: any) => {
        relatedQuery = args;
        return related;
      }),
    );

    const mockRes = createMockRes();
    const err = await invokeHandler(
      getStorefrontProduct,
      { params: { slug: 'new-lamp' } } as unknown as Request,
      mockRes,
    );

    assert.equal(err, undefined);
    assert.deepEqual(relatedQuery.where, {
      isActive: true,
      categoryId: UUID_2,
      id: { not: UUID_1 },
    });
    assert.equal(mockRes.jsonBody.product, product);
    assert.deepEqual(mockRes.jsonBody.relatedProducts, related);
  });
});
