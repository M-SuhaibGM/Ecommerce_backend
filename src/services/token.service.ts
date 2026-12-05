import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { CookieOptions } from 'express';
import { env } from '../config/env';

export interface JwtPayload {
  userId: string;
  email: string;
  tokenType?: 'access';
}

export interface RefreshTokenPayload {
  userId: string;
  tokenType?: 'refresh';
}

const DEFAULT_REFRESH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const OAUTH_CODE_TTL_MS = 2 * 60 * 1000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_OAUTH_CODES = 5000;

interface PendingOAuthCode {
  userId: string;
  next: string;
  expiresAt: number;
}

const pendingOAuthCodes = new Map<string, PendingOAuthCode>();

function parseDurationMs(value: string, fallbackMs: number): number {
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed) * 1000;
  }
  const match = /^(\d+)\s*(ms|s|m|h|d)$/i.exec(trimmed);
  if (!match) return fallbackMs;

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers: Record<string, number> = {
    ms: 1,
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return amount * (multipliers[unit] ?? 1000);
}

function getCookieBaseOptions(): Pick<
  CookieOptions,
  'httpOnly' | 'secure' | 'sameSite' | 'path'
> {
  const isHttpsFrontend = env.frontendUrl.startsWith('https://');
  const secure = env.nodeEnv === 'production' && isHttpsFrontend;
  let isCrossSite = false;
  try {
    const frontendOrigin = new URL(env.frontendUrl);
    const backendOrigin = new URL(env.googleCallbackUrl);
    isCrossSite = frontendOrigin.hostname !== backendOrigin.hostname;
  } catch {
    isCrossSite = secure;
  }

  return {
    httpOnly: true,
    secure,
    sameSite: secure && isCrossSite ? 'none' : 'lax',
    path: '/',
  };
}

function pruneExpiredOAuthCodes(now: number) {
  for (const [code, entry] of pendingOAuthCodes.entries()) {
    if (entry.expiresAt <= now) {
      pendingOAuthCodes.delete(code);
    }
  }
}

export function sanitizeRedirectPath(value: unknown): string {
  if (typeof value !== 'string') return '/';
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  return trimmed;
}

export const TokenService = {
  signAccessToken(payload: Omit<JwtPayload, 'tokenType'>): string {
    return jwt.sign(
      { userId: payload.userId, email: payload.email, tokenType: 'access' },
      env.accessTokenSecret,
      { expiresIn: env.accessTokenExpires as jwt.SignOptions['expiresIn'] },
    );
  },

  signRefreshToken(payload: { userId: string }): string {
    return jwt.sign(
      { userId: payload.userId, tokenType: 'refresh' },
      env.refreshTokenSecret,
      { expiresIn: env.refreshTokenExpires as jwt.SignOptions['expiresIn'] },
    );
  },

  verifyAccessToken(token: string): JwtPayload {
    const payload = jwt.verify(token, env.accessTokenSecret) as JwtPayload;
    if (
      !payload ||
      typeof payload.userId !== 'string' ||
      typeof payload.email !== 'string' ||
      (payload.tokenType && payload.tokenType !== 'access')
    ) {
      throw new Error('Invalid access token payload');
    }
    return payload;
  },

  verifyRefreshToken(token: string): RefreshTokenPayload {
    const payload = jwt.verify(
      token,
      env.refreshTokenSecret,
    ) as RefreshTokenPayload;
    if (
      !payload ||
      typeof payload.userId !== 'string' ||
      (payload.tokenType && payload.tokenType !== 'refresh')
    ) {
      throw new Error('Invalid refresh token payload');
    }
    return payload;
  },

  refreshCookieOptions(): CookieOptions {
    return {
      ...getCookieBaseOptions(),
      maxAge: parseDurationMs(
        env.refreshTokenExpires,
        DEFAULT_REFRESH_MAX_AGE_MS,
      ),
    };
  },

  clearCookieOptions(): CookieOptions {
    return getCookieBaseOptions();
  },

  signOAuthState(nextPath: unknown): string {
    const payload = Buffer.from(
      JSON.stringify({
        next: sanitizeRedirectPath(nextPath),
        nonce: crypto.randomBytes(16).toString('hex'),
        exp: Date.now() + OAUTH_STATE_TTL_MS,
      }),
      'utf8',
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', env.sessionSecret)
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  },

  verifyOAuthState(state: unknown): { next: string } | null {
    if (typeof state !== 'string') return null;
    const parts = state.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    if (!payload || !sig) return null;

    const expectedSig = crypto
      .createHmac('sha256', env.sessionSecret)
      .update(payload)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (
      sigBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return null;
    }

    try {
      const parsed = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as { next?: unknown; exp?: unknown };
      if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
        return null;
      }
      return { next: sanitizeRedirectPath(parsed.next) };
    } catch {
      return null;
    }
  },

  issueOAuthCode(userId: string, nextPath: string): string {
    const now = Date.now();
    pruneExpiredOAuthCodes(now);
    if (pendingOAuthCodes.size >= MAX_PENDING_OAUTH_CODES) {
      const oldestKey = pendingOAuthCodes.keys().next().value;
      if (oldestKey) pendingOAuthCodes.delete(oldestKey);
    }

    const code = crypto.randomBytes(32).toString('hex');
    pendingOAuthCodes.set(code, {
      userId,
      next: sanitizeRedirectPath(nextPath),
      expiresAt: now + OAUTH_CODE_TTL_MS,
    });
    return code;
  },

  consumeOAuthCode(code: string): { userId: string; next: string } | null {
    const now = Date.now();
    pruneExpiredOAuthCodes(now);
    const entry = pendingOAuthCodes.get(code);
    if (!entry) return null;
    pendingOAuthCodes.delete(code);
    if (entry.expiresAt <= now) return null;
    return { userId: entry.userId, next: entry.next };
  },
};
