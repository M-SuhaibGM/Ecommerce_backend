import { describe, it, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response, NextFunction } from 'express';

// Ensure required env vars are set before importing modules that load env.ts
process.env.GOOGLE_CLIENT_ID ??= 'test-google-client-id';
process.env.GOOGLE_CLIENT_SECRET ??= 'test-google-client-secret';
process.env.SESSION_SECRET ??= 'test-session-secret-1234567890';
process.env.ACCESS_TOKEN_SECRET ??= 'test-access-secret-1234567890';
process.env.REFRESH_TOKEN_SECRET ??= 'test-refresh-secret-0987654321';
process.env.FRONTEND_URL ??= 'http://localhost:3000';
process.env.NODE_ENV ??= 'test';

import { TokenService, sanitizeRedirectPath } from '../src/services/token.service';
import { UserService } from '../src/services/user.service';
import { UserModel } from '../src/models/user.model';
import { requireAdmin, requireAuth } from '../src/middleware/auth.middleware';
import * as authController from '../src/controllers/auth.controller';
import { hash } from 'bcryptjs';

function createMockRes() {
  const cookies: Array<{ name: string; value: string; options: any }> = [];
  const clearedCookies: Array<{ name: string; options: any }> = [];
  let statusCode = 200;
  let jsonBody: unknown;
  let redirectUrl: string | undefined;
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
    cookie(name: string, value: string, options: any) {
      cookies.push({ name, value, options });
      return res;
    },
    clearCookie(name: string, options: any) {
      clearedCookies.push({ name, options });
      return res;
    },
    redirect(url: string) {
      redirectUrl = url;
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
    get redirectUrl() {
      return redirectUrl;
    },
    cookies,
    clearedCookies,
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

describe('TokenService', () => {
  it('enforces tokenType separation between access and refresh tokens', () => {
    const access = TokenService.signAccessToken({
      userId: 'u1',
      email: 'u1@example.com',
    });
    const refresh = TokenService.signRefreshToken({ userId: 'u1' });

    assert.equal(TokenService.verifyAccessToken(access).userId, 'u1');
    assert.equal(TokenService.verifyRefreshToken(refresh).userId, 'u1');

    assert.throws(() => TokenService.verifyAccessToken(refresh));
    assert.throws(() => TokenService.verifyRefreshToken(access));
  });

  it('signs and verifies OAuth state and sanitizes redirect paths', () => {
    const validState = TokenService.signOAuthState('/checkout?step=1');
    assert.deepEqual(TokenService.verifyOAuthState(validState), {
      next: '/checkout?step=1',
    });

    const evilState = TokenService.signOAuthState('//evil.com');
    assert.deepEqual(TokenService.verifyOAuthState(evilState), { next: '/' });

    assert.equal(TokenService.verifyOAuthState(`${validState}tampered`), null);
    assert.equal(sanitizeRedirectPath('https://evil.com'), '/');
    assert.equal(sanitizeRedirectPath('//evil.com'), '/');
    assert.equal(sanitizeRedirectPath('/orders'), '/orders');
  });

  it('issues single-use OAuth exchange codes', () => {
    const code = TokenService.issueOAuthCode('user-42', '/admin');
    assert.deepEqual(TokenService.consumeOAuthCode(code), {
      userId: 'user-42',
      next: '/admin',
    });
    assert.equal(TokenService.consumeOAuthCode(code), null);
  });

  it('keeps clearCookieOptions aligned with refreshCookieOptions', () => {
    const setOpts = TokenService.refreshCookieOptions();
    const clearOpts = TokenService.clearCookieOptions();
    assert.equal(setOpts.httpOnly, true);
    assert.equal(setOpts.secure, true);
    assert.equal(setOpts.sameSite, 'none');
    assert.equal(setOpts.path, '/');
    assert.equal(clearOpts.httpOnly, setOpts.httpOnly);
    assert.equal(clearOpts.secure, setOpts.secure);
    assert.equal(clearOpts.sameSite, setOpts.sameSite);
    assert.equal(clearOpts.path, setOpts.path);
  });
});

describe('auth middleware', () => {
  beforeEach(() => {
    mock.restoreAll();
  });

  it('rejects missing or invalid authorization headers with 401', async () => {
    const mockRes = createMockRes();
    let nextCalled = false;
    await requireAuth(
      { headers: {} } as Request,
      mockRes.res,
      () => {
        nextCalled = true;
      },
    );
    assert.equal(nextCalled, false);
    assert.equal(mockRes.statusCode, 401);
  });

  it('accepts case-insensitive Bearer token and sets req.user', async () => {
    mock.method(UserService, 'getSafeUser', async (id: string) => ({
      id,
      email: 'admin@example.com',
      name: 'Admin',
      avatar: null,
      provider: 'local',
      role: 'ADMIN' as const,
      createdAt: new Date(),
    }));

    const token = TokenService.signAccessToken({
      userId: 'u-admin',
      email: 'admin@example.com',
    });
    const req = {
      headers: { authorization: `bearer ${token}` },
    } as Request;
    const mockRes = createMockRes();
    let nextErr: unknown = undefined;

    await requireAuth(req, mockRes.res, (err?: unknown) => {
      nextErr = err;
    });

    assert.equal(nextErr, undefined);
    assert.equal(req.user?.id, 'u-admin');
    assert.equal(req.user?.role, 'ADMIN');

    const adminRes = createMockRes();
    let adminNext = false;
    requireAdmin(req, adminRes.res, () => {
      adminNext = true;
    });
    assert.equal(adminNext, true);
  });

  it('forwards DB errors to next(err) instead of returning 401', async () => {
    const dbError = new Error('Connection terminated');
    mock.method(UserService, 'getSafeUser', async () => {
      throw dbError;
    });

    const token = TokenService.signAccessToken({
      userId: 'u-1',
      email: 'u1@example.com',
    });
    const req = {
      headers: { authorization: `Bearer ${token}` },
    } as Request;
    const mockRes = createMockRes();
    let capturedErr: unknown;

    await requireAuth(req, mockRes.res, (err?: unknown) => {
      capturedErr = err;
    });

    assert.equal(capturedErr, dbError);
    assert.equal(mockRes.statusCode, 200);
  });

  it('returns 403 from requireAdmin for CUSTOMER role', () => {
    const mockRes = createMockRes();
    let nextCalled = false;
    requireAdmin(
      {
        user: {
          id: 'u1',
          email: 'c@example.com',
          name: 'Cust',
          avatar: null,
          provider: 'local',
          role: 'CUSTOMER',
        },
      } as Request,
      mockRes.res,
      () => {
        nextCalled = true;
      },
    );
    assert.equal(nextCalled, false);
    assert.equal(mockRes.statusCode, 403);
  });
});

describe('auth controller', () => {
  beforeEach(() => {
    mock.restoreAll();
  });

  it('returns helpful 401 when Google-only user attempts password login', async () => {
    mock.method(UserModel, 'findByEmail', async () => ({
      id: 'u-google',
      email: 'g@example.com',
      passwordHash: null,
      googleId: 'google-123',
      name: 'Google User',
      avatarUrl: null,
      role: 'CUSTOMER' as const,
      createdAt: new Date(),
    }));

    const mockRes = createMockRes();
    let nextErr: any;
    await new Promise<void>((resolve) => {
      authController.login(
        {
          body: { email: 'g@example.com', password: 'Password1!' },
        } as Request,
        mockRes.res,
        ((err?: unknown) => {
          nextErr = err;
          resolve();
        }) as NextFunction,
      );
    });

    assert.equal(nextErr?.statusCode, 401);
    assert.match(nextErr?.message, /Google sign-in/i);
  });

  it('logs in local user and sets refresh cookie', async () => {
    const passwordHash = await hash('Password1!', 4);
    mock.method(UserModel, 'findByEmail', async () => ({
      id: 'u-local',
      email: 'local@example.com',
      passwordHash,
      googleId: null,
      name: 'Local User',
      avatarUrl: null,
      role: 'CUSTOMER' as const,
      createdAt: new Date(),
    }));

    const mockRes = createMockRes();
    await invokeHandler(
      authController.login,
      {
        body: { email: 'LOCAL@example.com', password: 'Password1!' },
      } as Request,
      mockRes,
    );

    assert.equal(mockRes.statusCode, 200);
    assert.ok(mockRes.jsonBody.accessToken);
    assert.equal(mockRes.jsonBody.user.email, 'local@example.com');
    assert.equal(mockRes.cookies.length, 1);
    assert.equal(mockRes.cookies[0].name, 'refreshToken');
  });

  it('clears refresh cookie on invalid refresh token, but preserves cookie on DB failure', async () => {
    const invalidRes = createMockRes();
    await invokeHandler(
      authController.refresh,
      { cookies: { refreshToken: 'not-a-jwt' } } as unknown as Request,
      invalidRes,
    );
    assert.equal(invalidRes.statusCode, 401);
    assert.equal(invalidRes.clearedCookies.length, 1);

    const dbErr = new Error('DB timeout');
    mock.method(UserModel, 'findById', async () => {
      throw dbErr;
    });
    const validRefresh = TokenService.signRefreshToken({ userId: 'u-1' });
    const dbFailRes = createMockRes();
    const forwardedErr = await invokeHandler(
      authController.refresh,
      { cookies: { refreshToken: validRefresh } } as unknown as Request,
      dbFailRes,
    );

    assert.equal(forwardedErr, dbErr);
    assert.equal(dbFailRes.clearedCookies.length, 0);
  });

  it('exchanges Google OAuth one-time code once and rejects reuse', async () => {
    const userRecord = {
      id: 'u-google-2',
      email: 'g2@example.com',
      passwordHash: null,
      googleId: 'g-id-2',
      name: 'Google Two',
      avatarUrl: 'https://example.com/a.png',
      role: 'CUSTOMER' as const,
      createdAt: new Date(),
    };
    mock.method(UserModel, 'findById', async () => userRecord);

    const state = TokenService.signOAuthState('/orders');
    const cbRes = createMockRes();
    await invokeHandler(
      authController.googleCallback,
      {
        query: { state },
        user: userRecord,
      } as unknown as Request,
      cbRes,
    );

    assert.ok(cbRes.redirectUrl?.startsWith('http://localhost:3000/auth/callback?code='));
    const code = new URL(cbRes.redirectUrl!).searchParams.get('code')!;

    const exchangeRes = createMockRes();
    await invokeHandler(
      authController.exchangeGoogleCode,
      { body: { code } } as Request,
      exchangeRes,
    );

    assert.equal(exchangeRes.statusCode, 200);
    assert.ok(exchangeRes.jsonBody.accessToken);
    assert.equal(exchangeRes.jsonBody.user.id, 'u-google-2');
    assert.equal(exchangeRes.jsonBody.next, '/orders');

    const replayRes = createMockRes();
    const replayErr: any = await invokeHandler(
      authController.exchangeGoogleCode,
      { body: { code } } as Request,
      replayRes,
    );
    assert.equal(replayErr?.statusCode, 401);
  });
});
