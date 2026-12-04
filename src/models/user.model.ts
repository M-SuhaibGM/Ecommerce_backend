import { prisma } from './db';

export interface GoogleProfileInput {
  googleId: string;
  email: string;
  name: string;
  avatarUrl?: string;
}

export const UserModel = {
  findById(id: string) {
    return prisma.user.findUnique({ where: { id } });
  },

  findByEmail(email: string) {
    return prisma.user.findUnique({ where: { email } });
  },

  findByGoogleId(googleId: string) {
    return prisma.user.findUnique({ where: { googleId } });
  },

  createLocal(data: { email: string; passwordHash: string; name: string }) {
    return prisma.user.create({
      data: {
        email: data.email,
        passwordHash: data.passwordHash,
        name: data.name,
      },
    });
  },

  async upsertFromGoogle(profile: GoogleProfileInput) {
    // 1. Existing Google account
    let user = await prisma.user.findUnique({
      where: { googleId: profile.googleId },
    });
    if (user) {
      if (!profile.avatarUrl || user.avatarUrl === profile.avatarUrl) return user;
      return prisma.user.update({
        where: { id: user.id },
        data: { avatarUrl: profile.avatarUrl },
      });
    }

    // 2. Same email exists → link
    user = await prisma.user.findUnique({ where: { email: profile.email } });
    if (user) {
      return prisma.user.update({
        where: { id: user.id },
        data: {
          googleId: profile.googleId,
          avatarUrl: profile.avatarUrl ?? user.avatarUrl,
        },
      });
    }

    // 3. New user
    return prisma.user.create({
      data: {
        email: profile.email,
        name: profile.name,
        avatarUrl: profile.avatarUrl,
        googleId: profile.googleId,
      },
    });
  },
};