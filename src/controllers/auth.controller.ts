import { NextFunction, Request, Response } from 'express';
import passport from 'passport';
import type { User as PrismaUser } from '../generated/prisma';
import { AuthService } from '../services/auth.service';
import { TokenService } from '../services/token.service';
import { asyncHandler } from '../utils/asyncHandler';
import { env } from '../config/env';
import { HttpError } from '../utils/http-error';

type AuthenticatedPassportUser = Pick<
  PrismaUser,
  'id' | 'email' | 'name' | 'avatarUrl' | 'passwordHash' | 'role'
>;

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

function registrationPasswordValue(value: unknown) {
  const password = passwordValue(value);
  if (
    !/[A-Z]/.test(password) ||
    !/\d/.test(password) ||
    !/[^A-Za-z0-9\s]/.test(password)
  ) {
    throw new HttpError(
      400,
      'Password must include at least 8 characters, one uppercase letter, one number, and one special character.',
    );
  }
  return password;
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
    password: registrationPasswordValue(body.password),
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

export const googleStart = (req: Request, res: Response, next: NextFunction) => {
  const state = TokenService.signOAuthState(req.query.next);
  passport.authenticate('google', {
    scope: ['profile', 'email'],
    session: false,
    state,
  })(req, res, next);
};

export const googleCallback = asyncHandler(async (req: Request, res: Response) => {
  const verifiedState = TokenService.verifyOAuthState(req.query.state);
  const user = req.user as AuthenticatedPassportUser | undefined;
  if (!verifiedState || !user) {
    return res.redirect(`${env.frontendUrl}/login?error=google_auth_failed`);
  }

  // Set refresh cookie on the redirect and issue a one-time code for the frontend.
  AuthService.issueTokensForUser(user, res);
  const code = TokenService.issueOAuthCode(user.id, verifiedState.next);
  res.redirect(
    `${env.frontendUrl}/auth/callback?code=${encodeURIComponent(code)}`,
  );
});

/** POST /api/auth/google/exchange */
export const exchangeGoogleCode = asyncHandler(
  async (req: Request, res: Response) => {
    const body = requestBody(req.body);
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!code) {
      throw new HttpError(400, 'Google sign-in code is required.');
    }

    const { user, next } = await AuthService.exchangeGoogleCode(code);
    const session = AuthService.issueTokensForUser(user, res);
    res.json({ ...session, next });
  },
);

/** POST /api/auth/refresh */
export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const refreshToken = req.cookies?.refreshToken;
  if (typeof refreshToken !== 'string' || !refreshToken) {
    return res.status(401).json({ error: 'No refresh token' });
  }

  try {
    const user = await AuthService.refresh(refreshToken);
    const { accessToken } = AuthService.issueTokensForUser(user, res);
    res.json({ accessToken });
  } catch (error) {
    if (error instanceof HttpError && error.statusCode === 401) {
      AuthService.clearRefreshCookie(res);
      return res.status(401).json({ error: 'Invalid refresh token' });
    }
    throw error;
  }
});

/** POST /api/auth/logout */
export const logout = asyncHandler(async (_req: Request, res: Response) => {
  AuthService.clearRefreshCookie(res);
  res.json({ success: true });
});
