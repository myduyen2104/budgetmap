import { Prisma, TransactionType } from '@prisma/client';
import { moneyToMinorUnits, minorUnitsToMoney, walletBalance } from '../../../packages/shared/src/finance.js';
import { PrismaService } from './prisma.service.js';

const zero = () => new Prisma.Decimal(0);

export async function walletSummaries(db: PrismaService, userId: string, includeArchived = false) {
  const [wallets, transactions, outgoingTransfers, incomingTransfers] = await Promise.all([
    db.wallet.findMany({
      where: { userId, ...(includeArchived ? {} : { archivedAt: null }) },
      orderBy: { name: 'asc' },
    }),
    db.transaction.groupBy({
      by: ['walletId', 'type'],
      where: { userId, deletedAt: null },
      _sum: { amount: true },
    }),
    db.walletTransfer.groupBy({
      by: ['sourceWalletId'],
      where: { userId, deletedAt: null },
      _sum: { amount: true },
    }),
    db.walletTransfer.groupBy({
      by: ['destinationWalletId'],
      where: { userId, deletedAt: null },
      _sum: { amount: true },
    }),
  ]);

  const transactionTotals = new Map<string, { income: Prisma.Decimal; expense: Prisma.Decimal }>();
  for (const row of transactions) {
    const totals = transactionTotals.get(row.walletId) ?? { income: zero(), expense: zero() };
    if (row.type === TransactionType.INCOME) totals.income = totals.income.plus(row._sum.amount ?? zero());
    else totals.expense = totals.expense.plus(row._sum.amount ?? zero());
    transactionTotals.set(row.walletId, totals);
  }

  const outgoingByWallet = new Map(outgoingTransfers.map((row) => [row.sourceWalletId, row._sum.amount ?? zero()]));
  const incomingByWallet = new Map(incomingTransfers.map((row) => [row.destinationWalletId, row._sum.amount ?? zero()]));

  return wallets.map((wallet) => {
    const totals = transactionTotals.get(wallet.id) ?? { income: zero(), expense: zero() };
    const outgoing = outgoingByWallet.get(wallet.id) ?? zero();
    const incoming = incomingByWallet.get(wallet.id) ?? zero();
    const currentBalance = walletBalance(
      moneyToMinorUnits(wallet.initialBalance.toFixed(2)),
      moneyToMinorUnits(totals.income.toFixed(2)),
      moneyToMinorUnits(totals.expense.toFixed(2)),
      moneyToMinorUnits(incoming.toFixed(2)),
      moneyToMinorUnits(outgoing.toFixed(2)),
    );

    return {
      ...wallet,
      initialBalance: wallet.initialBalance.toFixed(2),
      currentBalance: minorUnitsToMoney(currentBalance),
      totalIncome: totals.income.toFixed(2),
      totalExpense: totals.expense.toFixed(2),
      incomingTransferAmount: incoming.toFixed(2),
      outgoingTransferAmount: outgoing.toFixed(2),
    };
  });
}
