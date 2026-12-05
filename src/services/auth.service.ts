import { Response } from 'express';
import { compare, hash } from 'bcryptjs';
import type { Role, User as PrismaUser } from '../generated/prisma';
import { UserModel } from '../models/user.model';
import { TokenService } from './token.service';
import { HttpError } from '../utils/http-error';

const BCRYPT_ROUNDS = 12;

function isUniqueConstraintViolation(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  avatar: string | null;
  provider: string;
  role: Role;
}

export const AuthService = {
  async register(data: { email: string; password: string; name: string }) {
    const existingUser = await UserModel.findByEmail(data.email);
    if (existingUser) {
      throw new HttpError(409, 'An account with this email already exists.');
    }

    const passwordHash = await hash(data.password, BCRYPT_ROUNDS);
    try {
      return await UserModel.createLocal({
        email: data.email,
        passwordHash,
        name: data.name,
      });
    } catch (error: unknown) {
      if (isUniqueConstraintViolation(error)) {
        throw new HttpError(409, 'An account with this email already exists.');
      }
      throw error;
    }
  },

  async login(data: { email: string; password: string }) {
    const user = await UserModel.findByEmail(data.email);
    if (!user) {
      throw new HttpError(401, 'Invalid email or password.');
    }
    if (!user.passwordHash) {
      if (user.googleId) {
        throw new HttpError(
          401,
          'This account uses Google sign-in. Please continue with Google.',
        );
      }
      throw new HttpError(401, 'Invalid email or password.');
    }
    if (!(await compare(data.password, user.passwordHash))) {
      throw new HttpError(401, 'Invalid email or password.');
    }
    return user;
  },

  /** Issue tokens for a given user and set refresh cookie. */
  issueTokensForUser(
    user: Pick<
      PrismaUser,
      'id' | 'email' | 'name' | 'avatarUrl' | 'passwordHash' | 'role'
    >,
    res: Response,
  ): { accessToken: string; user: SafeUser } {
    const accessToken = TokenService.signAccessToken({
      userId: user.id,
      email: user.email,
    });
    const refreshToken = TokenService.signRefreshToken({ userId: user.id });

    res.cookie('refreshToken', refreshToken, TokenService.refreshCookieOptions());

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatar: user.avatarUrl,
        provider: user.passwordHash ? 'local' : 'google',
        role: user.role,
      },
    };
  },

  /** Handle Google login: find or create the user. */
  async handleGoogleLogin(profile: {
    googleId: string;
    email: string;
    name: string;
    avatarUrl?: string;
  }) {
    return UserModel.upsertFromGoogle(profile);
  },

  /** Exchange a one-time Google OAuth code for user + redirect destination. */
  async exchangeGoogleCode(code: string) {
    const entry = TokenService.consumeOAuthCode(code);
    if (!entry) {
      throw new HttpError(401, 'Google sign-in link has expired. Please try again.');
    }

    const user = await UserModel.findById(entry.userId);
    if (!user) {
      throw new HttpError(401, 'Account not found.');
    }

    return { user, next: entry.next };
  },

  /** Refresh an access token from a valid refresh token. */
  async refresh(refreshToken: string) {
    let userId: string;
    try {
      ({ userId } = TokenService.verifyRefreshToken(refreshToken));
    } catch {
      throw new HttpError(401, 'Invalid refresh token');
    }

    const user = await UserModel.findById(userId);
    if (!user) throw new HttpError(401, 'Invalid refresh token');
    return user;
  },

  /** Clear the refresh cookie. */
  clearRefreshCookie(res: Response) {
    res.clearCookie('refreshToken', TokenService.clearCookieOptions());
  },
};
