import { Response } from 'express';
import type { Role, User as PrismaUser } from '../generated/prisma';
import { UserModel } from '../models/user.model';
import { TokenService } from './token.service';

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  avatar: string | null;
  provider: string;
  role: Role;
}

export const AuthService = {
  /** Issue tokens for a given user and set refresh cookie. */
  issueTokensForUser(
    user: Pick<
      PrismaUser,
      'id' | 'email' | 'name' | 'avatarUrl' | 'passwordHash' | 'role'
    >,
    res: Response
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

  /** Refresh an access token from a valid refresh token. */
  async refresh(refreshToken: string) {
    const { userId } = TokenService.verifyRefreshToken(refreshToken);
    const user = await UserModel.findById(userId);
    if (!user) throw new Error('User not found');
    return user;
  },

  /** Clear the refresh cookie. */
  clearRefreshCookie(res: Response) {
    res.clearCookie('refreshToken', { path: '/' });
  },
};