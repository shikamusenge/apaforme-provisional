import bcrypt from 'bcryptjs';
import { prisma } from './lib/prisma.js';
import { config } from './config.js';
import { toLanguage } from './utils/helpers.js';

export async function ensureAdmin() {
  const username = config.admin.username;
  let admin = await prisma.admin.findUnique({ where: { username } });

  if (!admin) {
    const passwordHash = await bcrypt.hash(config.admin.password, 10);
    admin = await prisma.admin.create({
      data: {
        username,
        passwordHash,
        name: 'Administrator',
        lang: toLanguage(config.admin.lang),
      },
    });
    console.log(`[seed] Created admin "${username}"`);
  }
  return admin;
}

async function main() {
  await ensureAdmin();

  const sampleExam = await prisma.exam.findFirst({ where: { title: 'RNP Provisional Test' } });
  if (!sampleExam) {
    await prisma.exam.create({
      data: {
        title: 'RNP Provisional Test',
        description: 'Official mock of the RNP provisional driving written test.',
        timerMinutes: 30,
        passPercent: 80,
        numQuestions: 40,
        shuffleQuestions: true,
        shuffleOptions: true,
        status: 'DRAFT',
      },
    });
    console.log('[seed] Created sample exam (DRAFT)');
  }

  console.log('[seed] Done.');
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('src/seed.ts')) {
  main()
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}

export default main;