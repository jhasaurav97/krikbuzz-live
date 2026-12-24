import bcrypt from 'bcryptjs';
import { PrismaClient, UserRole } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME?.trim() || 'Krikbuzz Admin';

  if (!email || !password) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required to run the seed.');
  }

  if (password.length < 12) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters long.');
  }

  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.user.upsert({
    where: { email },
    update: { name, passwordHash, role: UserRole.ADMIN },
    create: { email, name, passwordHash, role: UserRole.ADMIN },
  });

  await prisma.match.upsert({
    where: { id: 'demo' },
    update: { title: 'Krikbuzz Demo Match' },
    create: { id: 'demo', title: 'Krikbuzz Demo Match' },
  });

  console.log(`Provisioned admin ${email} and ensured demo match demo.`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
