import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../apps/api/src/prisma.service.js';
import { TransactionsService } from '../../apps/api/src/transactions.service.js';
import { TransfersService } from '../../apps/api/src/transfers.service.js';
import { WalletsService } from '../../apps/api/src/wallets.service.js';

async function main() {
  const db = new PrismaService();
  await db.$connect();
  const userIds: string[] = [];
  try {
    const user = await db.user.create({ data: { email: `idempotency-${randomUUID()}@test.local`, passwordHash: 'test-only' } });
    userIds.push(user.id);
    const [source, destination] = await Promise.all([
      db.wallet.create({ data: { userId: user.id, name: 'Source', type: 'cash', initialBalance: '100.00' } }),
      db.wallet.create({ data: { userId: user.id, name: 'Destination', type: 'cash', initialBalance: '50.00' } }),
    ]);
    const category = await db.category.create({ data: { userId: user.id, name: 'Food', type: 'EXPENSE' } });
    const transactions = new TransactionsService(db);
    const transfers = new TransfersService(db);
    const wallets = new WalletsService(db);
    const transactionKey = randomUUID();
    const transactionBody = {
      type: 'EXPENSE' as const,
      amount: '10.25',
      walletId: source.id,
      categoryId: category.id,
      transactionDate: '2026-11-17',
      note: 'same purchase request',
    };
    const [transaction, repeatedTransaction] = await Promise.all([
      transactions.create(user.id, transactionBody, transactionKey),
      transactions.create(user.id, transactionBody, transactionKey),
    ]);
    assert.equal(repeatedTransaction.id, transaction.id);
    await assert.rejects(
      () => transactions.create(user.id, { ...transactionBody, amount: '10.26' }, transactionKey),
      (error: unknown) => (error as { getStatus?: () => number }).getStatus?.() === 409,
    );

    const transferKey = randomUUID();
    const transferBody = {
      sourceWalletId: source.id,
      destinationWalletId: destination.id,
      amount: '20.50',
      transferDate: '2026-11-17',
      note: 'same transfer request',
    };
    const [transfer, repeatedTransfer] = await Promise.all([
      transfers.create(user.id, transferBody, transferKey),
      transfers.create(user.id, transferBody, transferKey),
    ]);
    assert.equal(repeatedTransfer.id, transfer.id);
    await assert.rejects(
      () => transfers.create(user.id, { ...transferBody, amount: '20.51' }, transferKey),
      (error: unknown) => (error as { getStatus?: () => number }).getStatus?.() === 409,
    );

    const balances = await wallets.list(user.id);
    assert.equal(balances.find((wallet) => wallet.id === source.id)?.currentBalance, '69.25');
    assert.equal(balances.find((wallet) => wallet.id === destination.id)?.currentBalance, '70.50');
    console.log('integration idempotency: PASS');
  } finally {
    for (const userId of userIds) {
      await db.transaction.deleteMany({ where: { userId } });
      await db.walletTransfer.deleteMany({ where: { userId } });
      await db.wallet.deleteMany({ where: { userId } });
      await db.category.deleteMany({ where: { userId } });
      await db.user.deleteMany({ where: { id: userId } });
    }
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
