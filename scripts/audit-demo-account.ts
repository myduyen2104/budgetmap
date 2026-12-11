import { PrismaClient } from '@prisma/client';

const databaseUrl = process.env.DATABASE_AUDIT_URL;
if (!databaseUrl) throw new Error('DATABASE_AUDIT_URL is required. Use a read-only database role; this script never loads .env.');
if (!process.argv.includes('--confirm-read-only')) {
  throw new Error('Pass --confirm-read-only after verifying DATABASE_AUDIT_URL targets the intended environment.');
}

const database = new URL(databaseUrl);
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

async function main() {
  try {
    const account = await prisma.$transaction(async transaction => {
      await transaction.$executeRaw`SET TRANSACTION READ ONLY`;
      return transaction.user.findUnique({
        where: { username: 'budgetmap-demo' },
        select: { createdAt: true, _count: { select: { sessions: true } } },
      });
    });
    console.log(JSON.stringify({
      database: database.pathname.slice(1),
      demoAccountExists: Boolean(account),
      createdAt: account?.createdAt.toISOString() ?? null,
      sessionRecords: account?._count.sessions ?? 0,
    }));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
