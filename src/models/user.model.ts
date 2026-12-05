import { prisma } from './db';

export interface GoogleProfileInput {
  googleId: string;
  email: string;
  name: string;
  avatarUrl?: string;
}

function isUniqueConstraintViolation(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

export const UserModel = {
  findById(id: string) {
    return prisma.user.findUnique({ where: { id } });
  },

  findByEmail(email: string) {
    return prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  },

  findByGoogleId(googleId: string) {
    return prisma.user.findUnique({ where: { googleId } });
  },

  createLocal(data: { email: string; passwordHash: string; name: string }) {
    return prisma.user.create({
      data: {
        email: data.email.trim().toLowerCase(),
        passwordHash: data.passwordHash,
        name: data.name,
      },
    });
  },

  async upsertFromGoogle(profile: GoogleProfileInput) {
    const email = profile.email.trim().toLowerCase();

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
    user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      return prisma.user.update({
        where: { id: user.id },
        data: {
          googleId: profile.googleId,
          avatarUrl: profile.avatarUrl ?? user.avatarUrl,
        },
      });
    }

    // 3. New user (handle concurrent callback race via P2002 retry)
    try {
      return await prisma.user.create({
        data: {
          email,
          name: profile.name,
          avatarUrl: profile.avatarUrl,
          googleId: profile.googleId,
        },
      });
    } catch (error: unknown) {
      if (!isUniqueConstraintViolation(error)) throw error;
      const existing =
        (await prisma.user.findUnique({ where: { googleId: profile.googleId } })) ??
        (await prisma.user.findUnique({ where: { email } }));
      if (!existing) throw error;
      if (existing.googleId === profile.googleId) return existing;
      return prisma.user.update({
        where: { id: existing.id },
        data: {
          googleId: profile.googleId,
          avatarUrl: profile.avatarUrl ?? existing.avatarUrl,
        },
      });
    }
  },
};
