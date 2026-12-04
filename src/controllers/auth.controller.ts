import { Request, Response } from 'express';
import { AuthService } from '../services/auth.service';
import { asyncHandler } from '../utils/asyncHandler';
import { env } from '../config/env';
import { HttpError } from '../utils/http-error';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requestBody(value: unknown) {
  if (!isRecord(value)) throw new HttpError(400, 'Request details are required.');
  return value;
}

function emailValue(value: unknown) {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  return email;
}

function passwordValue(value: unknown) {
  if (typeof value !== 'string' || value.length < 8) {
    throw new HttpError(400, 'Password must be at least 8 characters long.');
  }
  if (Buffer.byteLength(value, 'utf8') > 72) {
    throw new HttpError(400, 'Password must not exceed 72 UTF-8 bytes.');
  }
  return value;
}

export const register = asyncHandler(async (req: Request, res: Response) => {
  const body = requestBody(req.body);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 100) {
    throw new HttpError(400, 'Name must be between 1 and 100 characters.');
  }

  const user = await AuthService.register({
    name,
    email: emailValue(body.email),
    password: passwordValue(body.password),
  });
  res.status(201).json(AuthService.issueTokensForUser(user, res));
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const body = requestBody(req.body);
  const user = await AuthService.login({
    email: emailValue(body.email),
    password: passwordValue(body.password),
  });
  res.json(AuthService.issueTokensForUser(user, res));
});

export const googleCallback = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user as any;

  // Issue access + refresh, set cookie
  const { accessToken } = AuthService.issueTokensForUser(user, res);

  // Redirect to frontend callback page with token in query
  // (For a production app, replace this with a one-time auth code exchange.)
  const redirectUrl = `${env.frontendUrl}/auth/callback?token=${accessToken}`;
  res.redirect(redirectUrl);
});

/** POST /api/auth/refresh */
export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const refreshToken = req.cookies?.refreshToken;
  if (!refreshToken) return res.status(401).json({ error: 'No refresh token' });

  try {
    const user = await AuthService.refresh(refreshToken);
    const { accessToken } = AuthService.issueTokensForUser(user, res);
    res.json({ accessToken });
  } catch {
    AuthService.clearRefreshCookie(res);
    res.status(401).json({ error: 'Invalid refresh token' });
  }
});

/** POST /api/auth/logout */
export const logout = asyncHandler(async (_req: Request, res: Response) => {
  AuthService.clearRefreshCookie(res);
  res.json({ success: true });
});