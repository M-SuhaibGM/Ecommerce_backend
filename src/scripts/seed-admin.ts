import { hash } from 'bcryptjs';
import { prisma } from '../models/db';

const BCRYPT_ROUNDS = 12;

async function main() {
  try {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Set ADMIN_EMAIL to a valid email address.');
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      const admin = await prisma.user.update({
        where: { id: existingUser.id },
        data: { role: 'ADMIN' },
      });
      console.info(`Promoted existing account to admin: ${admin.email}`);
      return;
    }

    const password = process.env.ADMIN_PASSWORD;
    if (password && password.length < 12) {
      throw new Error('ADMIN_PASSWORD must be at least 12 characters long.');
    }
    if (password && Buffer.byteLength(password, 'utf8') > 72) {
      throw new Error('ADMIN_PASSWORD must not exceed 72 UTF-8 bytes.');
    }

    const passwordHash = password ? await hash(password, BCRYPT_ROUNDS) : null;
    const name = process.env.ADMIN_NAME?.trim() || 'Store Admin';
    const admin = await prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
        role: 'ADMIN',
      },
    });
    console.info(
      password
        ? `Created admin account: ${admin.email}`
        : `Created Google-login admin account: ${admin.email}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Admin seed failed:', error);
  process.exitCode = 1;
});
