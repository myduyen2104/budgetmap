import assert from 'node:assert/strict';
import { PrismaService } from '../../apps/api/src/prisma.service.js';
import { InsightsService } from '../../apps/api/src/insights.service.js';
import { MonthlyPlansService } from '../../apps/api/src/monthly-plans.service.js';
import { TransactionsService } from '../../apps/api/src/transactions.service.js';
import { addMonths, businessDate } from '../../apps/api/src/analytics-domain.js';

async function main() {
  const db = new PrismaService();
  await db.$connect();
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const users: string[] = [];
  try {
    const user = await db.user.create({ data: { email: `analytics-${stamp}@test.local`, passwordHash: 'test-only' } });
    const otherUser = await db.user.create({ data: { email: `analytics-other-${stamp}@test.local`, passwordHash: 'test-only' } });
    const emptyUser = await db.user.create({ data: { email: `analytics-empty-${stamp}@test.local`, passwordHash: 'test-only' } });
    const noCurrentSpendingUser = await db.user.create({ data: { email: `analytics-no-current-${stamp}@test.local`, passwordHash: 'test-only' } });
    users.push(user.id, otherUser.id, emptyUser.id, noCurrentSpendingUser.id);
    const wallet = await db.wallet.create({ data: { userId: user.id, name: 'Main', type: 'cash', initialBalance: '100.00' } });
    const secondaryWallet = await db.wallet.create({ data: { userId: user.id, name: 'Bank', type: 'bank', initialBalance: '0.00' } });
    const otherWallet = await db.wallet.create({ data: { userId: otherUser.id, name: 'Other', type: 'cash', initialBalance: '0.00' } });
    const noCurrentSpendingWallet = await db.wallet.create({ data: { userId: noCurrentSpendingUser.id, name: 'Prior month only', type: 'cash', initialBalance: '0.00' } });
    const incomeCategory = await db.category.create({ data: { userId: user.id, name: 'Salary', type: 'INCOME' } });
    const food = await db.category.create({ data: { userId: user.id, name: 'Food', type: 'EXPENSE', icon: 'fi-rr-utensils', color: '#45a38b' } });
    const shopping = await db.category.create({ data: { userId: user.id, name: 'Shopping', type: 'EXPENSE', icon: 'fi-rr-shopping-bag', color: '#e39b61' } });
    const health = await db.category.create({ data: { userId: user.id, name: 'Health', type: 'EXPENSE' } });
    const travel = await db.category.create({ data: { userId: user.id, name: 'Travel', type: 'EXPENSE' } });
    const housing = await db.category.create({ data: { userId: user.id, name: 'Housing', type: 'EXPENSE' } });
    const otherCategory = await db.category.create({ data: { userId: otherUser.id, name: 'Other expense', type: 'EXPENSE' } });
    const noCurrentSpendingCategory = await db.category.create({ data: { userId: noCurrentSpendingUser.id, name: 'Prior expense', type: 'EXPENSE' } });
    const plans = new MonthlyPlansService(db);
    const transactions = new TransactionsService(db);
    const insights = new InsightsService(db, plans);
    Object.defineProperty(insights, 'analyticsToday', { value: () => '2026-11-15' });

    const anchorMonth = '2026-10';
    const [anchorYear, anchorMonthNumber] = anchorMonth.split('-').map(Number);
    const date = (month: string, day: string) => `${month}-${day}`;
    const priorMonth = '2026-09';
    const nextMonth = '2026-11';
    const anchorDate = (day: string) => date(anchorMonth, day);
    const priorDate = (day: string) => date(priorMonth, day);
    const nextDate = (day: string) => date(nextMonth, day);
    await plans.put(user.id, anchorYear, anchorMonthNumber, { plannedIncome: '20000.00', carryOver: '0.00', plannedSaving: '500.00' });
    await plans.allocations(user.id, anchorYear, anchorMonthNumber, { allocations: [
      { categoryId: food.id, plannedAmount: '4500.00' },
      { categoryId: shopping.id, plannedAmount: '2000.00' },
      { categoryId: health.id, plannedAmount: '250.00' },
      { categoryId: travel.id, plannedAmount: '500.00' },
      { categoryId: housing.id, plannedAmount: '5000.00' },
    ] });

    await transactions.create(user.id, { type: 'INCOME', amount: '6000.00', walletId: wallet.id, categoryId: incomeCategory.id, transactionDate: date(anchorMonth, '01') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '1000.00', walletId: wallet.id, categoryId: food.id, transactionDate: date(anchorMonth, '01') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '1000.00', walletId: secondaryWallet.id, categoryId: shopping.id, transactionDate: date(anchorMonth, '10') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '1.00', walletId: wallet.id, categoryId: food.id, transactionDate: date(anchorMonth, '12') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '1.00', walletId: wallet.id, categoryId: food.id, transactionDate: date(anchorMonth, '20') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '200.00', walletId: wallet.id, categoryId: health.id, transactionDate: date(anchorMonth, '03') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '450.00', walletId: wallet.id, categoryId: travel.id, transactionDate: date(anchorMonth, '05') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '3000.00', walletId: wallet.id, categoryId: food.id, transactionDate: date(anchorMonth, '31') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '4000.00', walletId: wallet.id, categoryId: housing.id, transactionDate: date(anchorMonth, '31') });
    await transactions.create(user.id, { type: 'INCOME', amount: '3000.00', walletId: wallet.id, categoryId: incomeCategory.id, transactionDate: date(priorMonth, '02') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '1000.25', walletId: wallet.id, categoryId: food.id, transactionDate: date(priorMonth, '01') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '2000.00', walletId: wallet.id, categoryId: food.id, transactionDate: date(priorMonth, '25') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '500.00', walletId: wallet.id, categoryId: shopping.id, transactionDate: date(priorMonth, '30') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '300.00', walletId: wallet.id, categoryId: health.id, transactionDate: date(priorMonth, '03') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '500.00', walletId: wallet.id, categoryId: travel.id, transactionDate: date(priorMonth, '04') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '6000.00', walletId: wallet.id, categoryId: housing.id, transactionDate: date(priorMonth, '05') });
    const deleted = await transactions.create(user.id, { type: 'EXPENSE', amount: '99999.99', walletId: wallet.id, categoryId: shopping.id, transactionDate: priorDate('11') });
    await transactions.remove(user.id, deleted.id);
    await transactions.create(user.id, { type: 'INCOME', amount: '5000.00', walletId: wallet.id, categoryId: incomeCategory.id, transactionDate: nextDate('03') });
    await transactions.create(user.id, { type: 'EXPENSE', amount: '110.75', walletId: wallet.id, categoryId: shopping.id, transactionDate: nextDate('05') });
    await transactions.create(otherUser.id, { type: 'EXPENSE', amount: '888888.00', walletId: otherWallet.id, categoryId: otherCategory.id, transactionDate: anchorDate('03') });

    await db.walletTransfer.create({ data: { userId: user.id, sourceWalletId: wallet.id, destinationWalletId: secondaryWallet.id, amount: '12345.00', transferDate: new Date(`${anchorDate('12')}T00:00:00.000Z`) } });
    await db.category.update({ where: { id: food.id }, data: { archivedAt: new Date(`${nextDate('01')}T00:00:00.000Z`) } });

    const samePeriod = await insights.analyticsComparison(user.id, anchorMonth, priorMonth, 'same_period', undefined, '2026-11-15');
    assert.equal(samePeriod.monthA.dayCount, 30);
    assert.equal(samePeriod.monthB.dayCount, 30);
    assert.equal(samePeriod.currentExpense, '2652.00');
    assert.equal(samePeriod.previousExpense, '10300.25');
    assert.equal(samePeriod.direction, 'A_LOWER');
    assert.equal(samePeriod.categories.find((row) => row.categoryId === food.id)?.archived, true);

    const fullMonth = await insights.analyticsComparison(user.id, anchorMonth, priorMonth, 'full_month', undefined, '2026-11-15');
    assert.equal(fullMonth.currentExpense, '9652.00');
    assert.equal(fullMonth.previousExpense, '10300.25');
    assert.equal(fullMonth.transactionCountA, 8);
    assert.equal(fullMonth.topIncreasing[0].categoryId, food.id);
    assert.equal(fullMonth.topIncreasing[0].difference, '1001.75');
    assert.equal(fullMonth.topDecreasing[0].categoryId, housing.id);
    assert.equal(fullMonth.topDecreasing[0].difference, '-2000.00');

    const walletOnly = await insights.analyticsComparison(user.id, anchorMonth, priorMonth, 'full_month', secondaryWallet.id, '2026-11-15');
    assert.equal(walletOnly.currentExpense, '1000.00');
    assert.equal(walletOnly.previousExpense, '0.00');
    await assert.rejects(() => insights.analyticsComparison(user.id, anchorMonth, priorMonth, 'full_month', otherWallet.id, '2026-11-15'));

    const trend = await insights.trends(user.id, 3);
    assert.deepEqual(trend.items.map((item) => item.month), [priorMonth, anchorMonth, nextMonth]);
    assert.equal(trend.items[0].expense, '10300.25');
    assert.equal(trend.items[1].netCashFlow, '-3652.00');
    assert.equal(trend.items[2].expense, '110.75');

    const daily = await insights.dailySpending(user.id, anchorMonth);
    assert.equal(daily.totalExpense, '9652.00');
    assert.equal(daily.daysWithExpense, 7);
    assert.equal(daily.daysWithoutRecordedExpense, 24);
    assert.equal(daily.days.find((day) => day.date === anchorDate('31'))?.amount, '7000.00');
    assert.equal(daily.days.find((day) => day.date === anchorDate('31'))?.state, 'recorded');
    assert.equal(daily.days.find((day) => day.date === anchorDate('31'))?.highSpending, true);
    assert.equal(daily.days.find((day) => day.date === anchorDate('12'))?.highSpending, false);

    const distribution = await insights.categoryDistribution(user.id, anchorMonth);
    assert.equal(distribution.totalExpense, '9652.00');
    assert.equal(distribution.items[0].categoryId, food.id);
    assert.equal(distribution.items[0].percentage, '41.5');

    const details = await insights.drilldownTransactions(user.id, anchorDate('01'), anchorDate('31'), [food.id], undefined, 1, 1);
    assert.equal(details.total, 4);
    assert.equal(details.items.length, 1);
    assert.equal(details.pageSize, 1);
    assert.equal(details.items[0].category, 'Food');
    assert.equal(details.items[0].archivedCategory, true);

    const wrapped = await insights.wrapped(user.id, anchorMonth);
    assert.equal(wrapped.summary.totalIncome, '6000.00');
    assert.equal(wrapped.summary.totalExpense, '9652.00');
    assert.equal(wrapped.summary.netCashFlow, '-3652.00');
    assert.equal(wrapped.summary.transactionCount, 9);
    assert.equal(wrapped.peakDay?.date, anchorDate('31'));
    assert.equal(wrapped.peakDay?.topTransactions[0].amount, '4000.00');
    assert.equal(wrapped.categories.top[0].categoryId, food.id);
    assert.equal(wrapped.badges.find((badge) => badge.id === 'within-budget')?.achieved, true);
    assert.equal(wrapped.savings.actualSavingsAvailable, false);
    assert.match(wrapped.insight, /Housing \(2000\.00\)/);

    const completedMap = await insights.financialMap(user.id, anchorMonth);
    assert.equal(completedMap.hasPlan, true);
    assert.equal(completedMap.transactionCount, 9);
    assert.equal(completedMap.remainingCashFlow, '-3652.00');
    assert.equal('savingProgress' in completedMap, false);
    const emptyMap = await insights.financialMap(emptyUser.id, anchorMonth);
    assert.equal(emptyMap.hasPlan, false);
    assert.equal(emptyMap.transactionCount, 0);
    assert.equal(emptyMap.overspendPercentage, null);
    const currentMonth = businessDate().slice(0, 7);
    const previousMonth = addMonths(currentMonth, -1);
    await transactions.create(noCurrentSpendingUser.id, { type: 'EXPENSE', amount: '100.00', walletId: noCurrentSpendingWallet.id, categoryId: noCurrentSpendingCategory.id, transactionDate: `${previousMonth}-01` });
    const unrecordedCurrentPeriod = await insights.analyticsComparison(noCurrentSpendingUser.id, currentMonth, previousMonth, 'same_period');
    assert.equal(unrecordedCurrentPeriod.transactionCountA, 0);
    assert.equal(unrecordedCurrentPeriod.transactionCountB, 1);
    assert.equal(unrecordedCurrentPeriod.currentExpense, '0.00');
    assert.equal(unrecordedCurrentPeriod.previousExpense, '100.00');
    await plans.put(user.id, 2026, 8, { plannedIncome: '0.00', carryOver: '0.00', plannedSaving: '0.00' });
    const plannedWithoutActivity = await insights.financialMap(user.id, '2026-08');
    assert.equal(plannedWithoutActivity.hasPlan, true);
    assert.equal(plannedWithoutActivity.transactionCount, 0);
    assert.equal(plannedWithoutActivity.overspendPercentage, null);
    assert.equal((await insights.simulate(user.id, '2026-08', '100.00')).goalDelayDays, null);

    const currentDate = businessDate();
    await transactions.create(user.id, { type: 'EXPENSE', amount: '1.00', walletId: wallet.id, categoryId: shopping.id, transactionDate: currentDate });
    const futureWrapped = await insights.wrapped(user.id, addMonths(currentDate.slice(0, 7), 1));
    assert.equal(futureWrapped.period.future, true);
    assert.equal(futureWrapped.summary.expenseDifference, null);
    assert.equal(futureWrapped.summary.expenseDifferencePercentage, null);
    assert.equal(futureWrapped.strongestCategoryChange, null);
    assert.equal(futureWrapped.badges.find((badge) => badge.id === 'lower-category-spend')?.achieved, false);
    assert.match(futureWrapped.insight, /chưa có dữ liệu để so sánh/);

    const changingExpense = await transactions.create(user.id, { type: 'EXPENSE', amount: '20.00', walletId: wallet.id, categoryId: shopping.id, transactionDate: anchorDate('03') });
    assert.equal((await insights.wrapped(user.id, anchorMonth)).summary.totalExpense, '9672.00');
    await transactions.update(user.id, changingExpense.id, { type: 'EXPENSE', amount: '25.50', walletId: wallet.id, categoryId: shopping.id, transactionDate: anchorDate('03') });
    assert.equal((await insights.wrapped(user.id, anchorMonth)).summary.totalExpense, '9677.50');
    await transactions.remove(user.id, changingExpense.id);
    assert.equal((await insights.wrapped(user.id, anchorMonth)).summary.totalExpense, '9652.00');

    console.log('integration analytics: PASS');
  } finally {
    for (const userId of users) {
      await db.transaction.deleteMany({ where: { userId } });
      await db.walletTransfer.deleteMany({ where: { userId } });
      await db.monthlyBudgetAllocation.deleteMany({ where: { monthlyPlan: { userId } } });
      await db.monthlyPlan.deleteMany({ where: { userId } });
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
