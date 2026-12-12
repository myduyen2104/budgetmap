"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.InsightsService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_js_1 = require("./prisma.service.js");
const monthly_plans_service_js_1 = require("./monthly-plans.service.js");
const analytics_domain_js_1 = require("./analytics-domain.js");
const finance_js_1 = require("../../../packages/shared/src/finance.js");
const wallet_balances_js_1 = require("./wallet-balances.js");
const zero = () => new client_1.Prisma.Decimal(0);
const moneyText = (value) => value.toFixed(2);
const monthKey = (date) => date.toISOString().slice(0, 7);
const dateKey = (date) => date.toISOString().slice(0, 10);
const percent = (value, base) => base.eq(0) ? null : value.mul(100).div(base).toFixed(1);
const calendarDate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        throw new common_1.BadRequestException('INVALID_DATE');
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value)
        throw new common_1.BadRequestException('INVALID_DATE');
    return date;
};
let InsightsService = class InsightsService {
    constructor(db, plans) {
        this.db = db;
        this.plans = plans;
        this.analyticsToday = () => (0, analytics_domain_js_1.businessDate)();
    }
    async validateWallet(userId, walletId) {
        if (!walletId)
            return;
        const wallet = await this.db.wallet.findFirst({ where: { id: walletId, userId }, select: { id: true } });
        if (!wallet)
            throw new common_1.NotFoundException('NOT_FOUND');
    }
    async readPeriod(userId, period, walletId) {
        const where = {
            userId,
            deletedAt: null,
            transactionDate: { gte: period.from, lt: period.to },
            ...(walletId ? { walletId } : {}),
        };
        const [byDate, byCategory] = await Promise.all([
            this.db.transaction.groupBy({
                by: ['transactionDate', 'type'],
                where,
                _sum: { amount: true },
                _count: { _all: true },
                orderBy: { transactionDate: 'asc' },
            }),
            this.db.transaction.groupBy({
                by: ['categoryId'],
                where: { ...where, type: client_1.TransactionType.EXPENSE },
                _sum: { amount: true },
            }),
        ]);
        let income = zero();
        let expense = zero();
        let transactionCount = 0;
        let incomeTransactionCount = 0;
        let expenseTransactionCount = 0;
        const daily = new Map();
        for (const row of byDate) {
            const key = dateKey(row.transactionDate);
            const amount = row._sum.amount ?? zero();
            const count = row._count._all;
            const day = daily.get(key) ?? { income: zero(), expense: zero(), count: 0, expenseCount: 0 };
            day.count += count;
            transactionCount += count;
            if (row.type === client_1.TransactionType.INCOME) {
                income = income.plus(amount);
                incomeTransactionCount += count;
                day.income = day.income.plus(amount);
            }
            else {
                expense = expense.plus(amount);
                expenseTransactionCount += count;
                day.expense = day.expense.plus(amount);
                day.expenseCount += count;
            }
            daily.set(key, day);
        }
        const categoryIds = byCategory.map((row) => row.categoryId);
        const categories = categoryIds.length
            ? await this.db.category.findMany({
                where: { userId, id: { in: categoryIds } },
                select: { id: true, name: true, icon: true, color: true, archivedAt: true },
            })
            : [];
        const categoryById = new Map(categories.map((category) => [category.id, category]));
        const amounts = byCategory.flatMap((row) => {
            const category = categoryById.get(row.categoryId);
            if (!category)
                return [];
            return [{
                    categoryId: category.id,
                    category: category.name,
                    icon: category.icon,
                    color: category.color,
                    archived: category.archivedAt !== null,
                    amount: row._sum.amount ?? zero(),
                }];
        }).sort((left, right) => right.amount.comparedTo(left.amount));
        return { income, expense, transactionCount, incomeTransactionCount, expenseTransactionCount, categories: amounts, daily };
    }
    async data(uid, month) {
        const { year, month: monthNumber } = (0, analytics_domain_js_1.parseMonth)(month);
        const from = new Date(Date.UTC(year, monthNumber - 1, 1));
        const to = new Date(Date.UTC(year, monthNumber, 1));
        const tx = await this.db.transaction.findMany({
            where: { userId: uid, deletedAt: null, transactionDate: { gte: from, lt: to } },
            include: { wallet: { select: { id: true, name: true } }, category: { select: { id: true, name: true, type: true } } },
            orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
        });
        const income = tx.filter((item) => item.type === client_1.TransactionType.INCOME).reduce((sum, item) => sum.plus(item.amount), zero());
        const expense = tx.filter((item) => item.type === client_1.TransactionType.EXPENSE).reduce((sum, item) => sum.plus(item.amount), zero());
        const by = new Map();
        tx.filter((item) => item.type === client_1.TransactionType.EXPENSE).forEach((item) => by.set(item.categoryId, (by.get(item.categoryId) ?? zero()).plus(item.amount)));
        let plan;
        try {
            plan = await this.plans.get(uid, year, monthNumber);
        }
        catch (error) {
            if (!(error instanceof common_1.NotFoundException))
                throw error;
        }
        const walletBalances = (await (0, wallet_balances_js_1.walletSummaries)(this.db, uid, true)).map((wallet) => ({
            id: wallet.id,
            name: wallet.name,
            balance: wallet.currentBalance,
        }));
        const budgets = plan?.budgets ?? [];
        const overspending = budgets.filter((budget) => budget.status === 'EXCEEDED' && budget.overspendingAmount !== '0.00');
        const chart = budgets.map((budget) => ({ categoryId: budget.category.id, category: budget.category.name, planned: budget.plannedAmount, actual: budget.actualAmount }));
        return { range: { year, month: monthNumber, from, to }, tx, income, expense, by, plan, walletBalances, budgets, overspending, chart };
    }
    async dashboard(uid, month) {
        const data = await this.data(uid, month);
        const plan = data.plan;
        return {
            month,
            plannedIncome: plan?.plannedIncome ?? '0.00',
            actualIncome: moneyText(data.income),
            plannedAvailableMoney: plan?.plannedAvailableMoney ?? '0.00',
            actualAvailableMoney: moneyText(data.income.plus(plan ? new client_1.Prisma.Decimal(plan.carryOver) : zero())),
            actualExpense: moneyText(data.expense),
            remainingCashFlow: moneyText(data.income.plus(plan ? new client_1.Prisma.Decimal(plan.carryOver) : zero()).minus(data.expense)),
            totalExpenseAllocated: plan?.totalExpenseAllocated ?? '0.00',
            plannedSaving: plan?.plannedSaving ?? '0.00',
            totalAllocated: plan?.totalAllocated ?? '0.00',
            unallocatedAmount: plan?.unallocatedAmount ?? '0.00',
            budgets: data.budgets,
            overspending: data.overspending,
            unbudgetedExpenses: data.budgets.filter((budget) => budget.plannedAmount === '0.00' && budget.actualAmount !== '0.00'),
            recentTransactions: data.tx.slice(0, 10).map((item) => ({ ...item, amount: moneyText(item.amount), transactionDate: dateKey(item.transactionDate) })),
            chart: data.chart,
            walletBalances: data.walletBalances,
        };
    }
    async monthly(uid, month) {
        return this.dashboard(uid, month);
    }
    async comparison(uid, month) {
        const period = (0, analytics_domain_js_1.monthWindow)(month, this.analyticsToday());
        const previous = (0, analytics_domain_js_1.monthWindow)((0, analytics_domain_js_1.addMonths)(month, -1), this.analyticsToday());
        const [currentData, previousData] = await Promise.all([this.readPeriod(uid, period), this.readPeriod(uid, previous)]);
        const currentByCategory = new Map(currentData.categories.map((item) => [item.categoryId, item]));
        const previousByCategory = new Map(previousData.categories.map((item) => [item.categoryId, item]));
        const ids = new Set([...currentByCategory.keys(), ...previousByCategory.keys()]);
        const byCategory = [...ids].map((id) => {
            const current = currentByCategory.get(id);
            const before = previousByCategory.get(id);
            const now = current?.amount ?? zero();
            const old = before?.amount ?? zero();
            return {
                categoryId: id,
                category: current?.category ?? before?.category ?? id,
                currentExpense: moneyText(now),
                previousExpense: moneyText(old),
                isNew: old.eq(0) && now.gt(0),
                isNoLongerUsed: now.eq(0) && old.gt(0),
            };
        });
        const difference = currentData.expense.minus(previousData.expense);
        return {
            month,
            previousMonth: (0, analytics_domain_js_1.addMonths)(month, -1),
            currentExpense: moneyText(currentData.expense),
            previousExpense: moneyText(previousData.expense),
            difference: moneyText(difference),
            differencePercentage: previousData.expense.eq(0) ? null : Number(difference.times(100).dividedBy(previousData.expense).toFixed(2)),
            comparisonStatus: previousData.expense.eq(0) ? (currentData.expense.eq(0) ? 'NO_SPENDING' : 'NEW_SPENDING') : 'COMPARED',
            byCategory,
        };
    }
    async analyticsComparison(uid, monthA, monthB, mode, walletId, today = this.analyticsToday()) {
        await this.validateWallet(uid, walletId);
        const windows = (0, analytics_domain_js_1.comparisonWindows)(monthA, monthB, mode, today);
        const [a, b] = await Promise.all([this.readPeriod(uid, windows.a, walletId), this.readPeriod(uid, windows.b, walletId)]);
        const aById = new Map(a.categories.map((item) => [item.categoryId, item]));
        const bById = new Map(b.categories.map((item) => [item.categoryId, item]));
        const rows = [...new Set([...aById.keys(), ...bById.keys()])].map((id) => {
            const left = aById.get(id);
            const right = bById.get(id);
            const amountA = left?.amount ?? zero();
            const amountB = right?.amount ?? zero();
            const difference = amountA.minus(amountB);
            return {
                categoryId: id,
                category: left?.category ?? right?.category ?? id,
                icon: left?.icon ?? right?.icon ?? null,
                color: left?.color ?? right?.color ?? null,
                archived: left?.archived ?? right?.archived ?? false,
                expenseA: moneyText(amountA),
                expenseB: moneyText(amountB),
                difference: moneyText(difference),
                differencePercentage: percent(difference, amountB),
                isNew: amountB.eq(0) && amountA.gt(0),
                isNoLongerUsed: amountA.eq(0) && amountB.gt(0),
                contributionPercentage: null,
            };
        }).sort((left, right) => new client_1.Prisma.Decimal(right.expenseA).plus(right.expenseB).comparedTo(new client_1.Prisma.Decimal(left.expenseA).plus(left.expenseB)));
        const difference = a.expense.minus(b.expense);
        const contributionMeaningful = difference.abs().gte(new client_1.Prisma.Decimal(1));
        for (const row of rows) {
            if (contributionMeaningful)
                row.contributionPercentage = percent(new client_1.Prisma.Decimal(row.difference), difference);
        }
        const increasing = rows.filter((row) => new client_1.Prisma.Decimal(row.difference).gt(0)).sort((left, right) => new client_1.Prisma.Decimal(right.difference).comparedTo(new client_1.Prisma.Decimal(left.difference))).slice(0, 3);
        const decreasing = rows.filter((row) => new client_1.Prisma.Decimal(row.difference).lt(0)).sort((left, right) => new client_1.Prisma.Decimal(left.difference).comparedTo(new client_1.Prisma.Decimal(right.difference))).slice(0, 3);
        const direction = difference.gt(0) ? 'A_HIGHER' : difference.lt(0) ? 'A_LOWER' : 'EQUAL';
        return {
            mode,
            monthA: windows.a,
            monthB: windows.b,
            comparable: windows.comparable,
            currentExpense: moneyText(a.expense),
            previousExpense: moneyText(b.expense),
            difference: moneyText(difference),
            differencePercentage: percent(difference, b.expense),
            direction,
            transactionCountA: a.expenseTransactionCount,
            transactionCountB: b.expenseTransactionCount,
            contributionMeaningful,
            categories: rows,
            topIncreasing: increasing,
            topDecreasing: decreasing,
        };
    }
    async trends(uid, months, walletId) {
        if (![3, 6, 12].includes(months))
            throw new common_1.BadRequestException('INVALID_MONTH_RANGE');
        await this.validateWallet(uid, walletId);
        const today = this.analyticsToday();
        const currentMonth = today.slice(0, 7);
        const startMonth = (0, analytics_domain_js_1.addMonths)(currentMonth, 1 - months);
        const start = (0, analytics_domain_js_1.monthWindow)(startMonth, today).from;
        const end = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)) + 1));
        const rows = await this.db.transaction.groupBy({
            by: ['transactionDate', 'type'],
            where: { userId: uid, deletedAt: null, transactionDate: { gte: start, lt: end }, ...(walletId ? { walletId } : {}) },
            _sum: { amount: true },
            _count: { _all: true },
            orderBy: { transactionDate: 'asc' },
        });
        const result = new Map();
        for (let index = 0; index < months; index++) {
            result.set((0, analytics_domain_js_1.addMonths)(startMonth, index), { income: zero(), expense: zero(), incomeCount: 0, expenseCount: 0 });
        }
        for (const row of rows) {
            const key = monthKey(row.transactionDate);
            const item = result.get(key);
            if (!item)
                continue;
            if (row.type === client_1.TransactionType.INCOME) {
                item.income = item.income.plus(row._sum.amount ?? zero());
                item.incomeCount += row._count._all;
            }
            else {
                item.expense = item.expense.plus(row._sum.amount ?? zero());
                item.expenseCount += row._count._all;
            }
        }
        return {
            months,
            items: [...result.entries()].map(([month, item]) => ({
                month,
                income: moneyText(item.income),
                expense: moneyText(item.expense),
                netCashFlow: moneyText(item.income.minus(item.expense)),
                incomeTransactionCount: item.incomeCount,
                expenseTransactionCount: item.expenseCount,
                complete: month < currentMonth,
                periodLabel: month === currentMonth ? `01/${month.slice(5)}–${today.slice(8, 10)}/${month.slice(0, 4)}` : `01/${month.slice(5)}–${new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()}/${month.slice(0, 4)}`,
            })),
        };
    }
    async dailySpending(uid, month, walletId) {
        await this.validateWallet(uid, walletId);
        const period = (0, analytics_domain_js_1.monthWindow)(month, this.analyticsToday());
        const summary = await this.readPeriod(uid, period, walletId);
        const today = this.analyticsToday();
        const elapsedDays = period.dayCount;
        const averageDailyExpense = elapsedDays ? summary.expense.div(elapsedDays) : zero();
        const daysWithExpense = [...summary.daily.values()].filter((day) => day.expense.gt(0)).length;
        const averageRecordedDayExpense = daysWithExpense ? summary.expense.div(daysWithExpense) : zero();
        const days = Array.from({ length: period.daysInMonth }, (_, index) => {
            const day = index + 1;
            const date = `${month}-${String(day).padStart(2, '0')}`;
            const recorded = summary.daily.get(date);
            const future = date > today;
            const amount = recorded?.expense ?? zero();
            return {
                date,
                amount: moneyText(amount),
                transactionCount: recorded?.expenseCount ?? 0,
                state: future ? 'future' : amount.gt(0) ? 'recorded' : 'unrecorded',
                highSpending: daysWithExpense >= 5 && averageRecordedDayExpense.gt(0) && amount.gte(averageRecordedDayExpense.mul('2.5')),
            };
        });
        const highest = days.filter((day) => day.state === 'recorded').sort((left, right) => new client_1.Prisma.Decimal(right.amount).comparedTo(new client_1.Prisma.Decimal(left.amount)))[0] ?? null;
        return {
            month,
            daysInMonth: period.daysInMonth,
            elapsedDays,
            periodStatus: period.status,
            totalExpense: moneyText(summary.expense),
            averageDailyExpense: moneyText(averageDailyExpense),
            averageMethod: period.status === 'current' ? 'elapsed_calendar_days' : period.status === 'complete' ? 'full_calendar_month' : 'not_started',
            daysWithExpense,
            daysWithoutRecordedExpense: Math.max(0, elapsedDays - daysWithExpense),
            highSpendingMethod: 'Ngày có chi ít nhất gấp 2,5 lần trung bình của các ngày có chi; chỉ đánh dấu khi tháng có ít nhất 5 ngày chi được ghi nhận.',
            highestSpendingDay: highest,
            days,
        };
    }
    async categoryDistribution(uid, month, walletId) {
        await this.validateWallet(uid, walletId);
        const period = (0, analytics_domain_js_1.monthWindow)(month, this.analyticsToday());
        const summary = await this.readPeriod(uid, period, walletId);
        const items = summary.categories.map((item) => ({
            categoryId: item.categoryId,
            category: item.category,
            icon: item.icon,
            color: item.color,
            archived: item.archived,
            amount: moneyText(item.amount),
            percentage: percent(item.amount, summary.expense) ?? '0.0',
        }));
        const top = items.slice(0, 5);
        const remaining = summary.categories.slice(5);
        const remainingAmount = remaining.reduce((sum, item) => sum.plus(item.amount), zero());
        const donutItems = [...top.map((item) => ({ ...item, categoryIds: [item.categoryId], isOther: false }))];
        if (remaining.length) {
            donutItems.push({
                categoryId: 'other',
                category: 'Danh mục khác',
                icon: null,
                color: null,
                archived: false,
                amount: moneyText(remainingAmount),
                percentage: percent(remainingAmount, summary.expense) ?? '0.0',
                categoryIds: remaining.map((item) => item.categoryId),
                isOther: true,
            });
        }
        return { month, totalExpense: moneyText(summary.expense), items, donutItems };
    }
    async drilldownTransactions(uid, fromDate, toDate, categoryIds, walletId, page = 1, pageSize = 20) {
        await this.validateWallet(uid, walletId);
        const from = calendarDate(fromDate);
        const end = calendarDate(toDate);
        if (from > end || (end.getTime() - from.getTime()) / 86_400_000 > 366)
            throw new common_1.BadRequestException('INVALID_DATE_RANGE');
        const ids = [...new Set(categoryIds.filter(Boolean))];
        if (ids.length > 50)
            throw new common_1.BadRequestException('TOO_MANY_CATEGORIES');
        if (ids.length) {
            const owned = await this.db.category.count({ where: { userId: uid, id: { in: ids }, type: 'EXPENSE' } });
            if (owned !== ids.length)
                throw new common_1.NotFoundException('NOT_FOUND');
        }
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) ? Math.min(100, Math.max(1, pageSize)) : 20;
        const where = {
            userId: uid,
            deletedAt: null,
            type: client_1.TransactionType.EXPENSE,
            transactionDate: { gte: from, lt: new Date(end.getTime() + 86_400_000) },
            ...(ids.length ? { categoryId: { in: ids } } : {}),
            ...(walletId ? { walletId } : {}),
        };
        const [rows, total] = await Promise.all([
            this.db.transaction.findMany({
                where,
                include: {
                    wallet: { select: { id: true, name: true } },
                    category: { select: { id: true, name: true, icon: true, color: true, archivedAt: true } },
                },
                orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
                skip: (safePage - 1) * safePageSize,
                take: safePageSize,
            }),
            this.db.transaction.count({ where }),
        ]);
        return {
            items: rows.map((item) => ({
                id: item.id,
                date: dateKey(item.transactionDate),
                amount: moneyText(item.amount),
                note: item.note,
                walletId: item.wallet.id,
                wallet: item.wallet.name,
                categoryId: item.category.id,
                category: item.category.name,
                icon: item.category.icon,
                color: item.category.color,
                archivedCategory: item.category.archivedAt !== null,
            })),
            page: safePage,
            pageSize: safePageSize,
            total,
        };
    }
    async wrapped(uid, month) {
        const selected = (0, analytics_domain_js_1.monthWindow)(month, this.analyticsToday());
        const previousMonth = (0, analytics_domain_js_1.addMonths)(month, -1);
        const compareMode = selected.status === 'current' ? 'same_period' : 'full_month';
        const comparison = (0, analytics_domain_js_1.comparisonWindows)(month, previousMonth, compareMode, this.analyticsToday());
        const [current, previous] = await Promise.all([
            this.readPeriod(uid, selected),
            this.readPeriod(uid, comparison.b),
        ]);
        const totalExpense = current.expense;
        const totalIncome = current.income;
        const netCashFlow = totalIncome.minus(totalExpense);
        const activeDays = [...current.daily.values()].filter((day) => day.count > 0).length;
        const expenseDays = [...current.daily.values()].filter((day) => day.expense.gt(0)).length;
        const daysWithoutRecordedExpense = Math.max(0, selected.dayCount - expenseDays);
        const dailyAverage = selected.dayCount ? totalExpense.div(selected.dayCount) : zero();
        const categoryA = new Map(current.categories.map((item) => [item.categoryId, item]));
        const categoryB = new Map(previous.categories.map((item) => [item.categoryId, item]));
        const allCategoryIds = new Set([...categoryA.keys(), ...categoryB.keys()]);
        const categoryChanges = [...allCategoryIds].map((id) => {
            const now = categoryA.get(id);
            const before = categoryB.get(id);
            const currentAmount = now?.amount ?? zero();
            const previousAmount = before?.amount ?? zero();
            return {
                categoryId: id,
                category: now?.category ?? before?.category ?? id,
                icon: now?.icon ?? before?.icon ?? null,
                color: now?.color ?? before?.color ?? null,
                currentExpense: moneyText(currentAmount),
                previousExpense: moneyText(previousAmount),
                difference: moneyText(currentAmount.minus(previousAmount)),
                delta: currentAmount.minus(previousAmount),
            };
        });
        const categoryChangesSorted = [...categoryChanges].sort((left, right) => right.delta.abs().comparedTo(left.delta.abs()));
        const strongestCategoryChange = categoryChangesSorted[0] ?? null;
        const peakDate = [...current.daily.entries()]
            .filter(([, value]) => value.expense.gt(0))
            .sort((left, right) => right[1].expense.comparedTo(left[1].expense))[0];
        const peakDay = peakDate ? {
            date: peakDate[0],
            amount: moneyText(peakDate[1].expense),
            transactionCount: peakDate[1].expenseCount,
        } : null;
        const peakTransactions = peakDate ? await this.db.transaction.findMany({
            where: { userId: uid, deletedAt: null, type: client_1.TransactionType.EXPENSE, transactionDate: new Date(`${peakDate[0]}T00:00:00.000Z`) },
            include: { wallet: { select: { id: true, name: true } }, category: { select: { id: true, name: true, icon: true, color: true } } },
            orderBy: [{ amount: 'desc' }, { createdAt: 'desc' }],
            take: 3,
        }) : [];
        let weekendDays = 0;
        let weekdayDays = 0;
        for (let day = 1; day <= selected.dayCount; day++) {
            const date = `${month}-${String(day).padStart(2, '0')}`;
            const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
            if (weekday === 0 || weekday === 6) {
                weekendDays++;
            }
            else {
                weekdayDays++;
            }
        }
        // Prisma Decimal is immutable; reduce the calendar totals without losing cents.
        const weekendTotal = [...current.daily.entries()].filter(([date]) => {
            const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
            return weekday === 0 || weekday === 6;
        }).reduce((sum, [, day]) => sum.plus(day.expense), zero());
        const weekdayTotal = [...current.daily.entries()].filter(([date]) => {
            const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
            return weekday !== 0 && weekday !== 6;
        }).reduce((sum, [, day]) => sum.plus(day.expense), zero());
        const totalDifference = totalExpense.minus(previous.expense);
        const allocations = await this.db.monthlyPlan.findUnique({
            where: { userId_year_month: { userId: uid, year: selected.year, month: selected.monthNumber } },
            include: { allocations: { include: { category: { select: { id: true, name: true } } } } },
        });
        const plannedByCategory = new Map(allocations?.allocations.map((item) => [item.categoryId, item.plannedAmount]) ?? []);
        const hasBudgets = Boolean(allocations?.allocations.length);
        const allSpendingWithinBudget = hasBudgets && current.categories.every((item) => item.amount.lte(plannedByCategory.get(item.categoryId) ?? zero()));
        const oneCategoryWithinBudget = current.categories.some((item) => {
            const planned = plannedByCategory.get(item.categoryId);
            return Boolean(planned && item.amount.gt(0) && item.amount.lte(planned));
        });
        const reducedCategory = !selected.future && categoryChanges.some((item) => item.delta.lt(0) && new client_1.Prisma.Decimal(item.previousExpense).gt(0));
        const badges = [
            { id: 'logged-ten-days', name: 'Ghi chép đều tay', description: 'Bạn đã ghi nhận hoạt động tài chính trong nhiều ngày.', condition: 'Có giao dịch thu hoặc chi ở ít nhất 10 ngày khác nhau.', achieved: activeDays >= 10, progress: `${Math.min(activeDays, 10)}/10 ngày` },
            { id: 'within-budget', name: 'Bám sát ngân sách', description: 'Các khoản chi đã ghi nhận nằm trong các hạn mức đã lập.', condition: 'Có kế hoạch ngân sách và mọi danh mục chi đều không vượt hạn mức.', achieved: allSpendingWithinBudget, progress: hasBudgets ? (allSpendingWithinBudget ? 'Đạt' : 'Có khoản vượt hoặc chưa lập ngân sách') : 'Chưa có kế hoạch ngân sách' },
            { id: 'category-within-budget', name: 'Một danh mục trong hạn mức', description: 'Ít nhất một danh mục có chi tiêu nằm trong ngân sách.', condition: 'Có ít nhất một danh mục đã lập ngân sách, có chi tiêu và không vượt hạn mức.', achieved: oneCategoryWithinBudget, progress: oneCategoryWithinBudget ? 'Đạt' : 'Chưa có danh mục phù hợp' },
            { id: 'positive-cash-flow', name: 'Dòng tiền dương', description: 'Thu nhập ghi nhận trong kỳ lớn hơn chi tiêu ghi nhận.', condition: 'Tổng thu nhập thực tế lớn hơn tổng chi tiêu thực tế.', achieved: totalIncome.gt(0) && netCashFlow.gt(0), progress: moneyText(netCashFlow) },
            { id: 'lower-category-spend', name: 'Thay đổi ở một danh mục', description: 'Có ít nhất một danh mục ghi nhận mức chi thấp hơn kỳ trước.', condition: 'Một danh mục có chi tiêu kỳ trước lớn hơn 0 và kỳ này giảm xuống.', achieved: reducedCategory, progress: reducedCategory ? 'Đạt' : 'Chưa có mức giảm để so sánh' },
        ];
        const topCategories = current.categories.slice(0, 3).map((item) => ({
            categoryId: item.categoryId,
            category: item.category,
            icon: item.icon,
            color: item.color,
            archived: item.archived,
            amount: moneyText(item.amount),
            percentage: percent(item.amount, totalExpense) ?? '0.0',
        }));
        const changes = categoryChangesSorted.map(({ delta: _delta, ...item }) => item);
        const topChange = changes.find((item) => new client_1.Prisma.Decimal(item.difference).gt(0)) ?? null;
        const lowerChange = changes.find((item) => new client_1.Prisma.Decimal(item.difference).lt(0)) ?? null;
        const monthlyInsight = selected.future
            ? 'Tháng này chưa bắt đầu nên chưa có dữ liệu để so sánh.'
            : totalDifference.gt(0)
                ? `Chi tiêu ghi nhận cao hơn tháng trước ${moneyText(totalDifference)}${topChange ? `; thay đổi tăng lớn nhất ở ${topChange.category} (${moneyText(new client_1.Prisma.Decimal(topChange.difference))}).` : '.'}`
                : totalDifference.lt(0)
                    ? `Chi tiêu ghi nhận thấp hơn tháng trước ${moneyText(totalDifference.abs())}${lowerChange ? `; mức giảm lớn nhất ở ${lowerChange.category} (${moneyText(new client_1.Prisma.Decimal(lowerChange.difference).abs())}).` : '.'}`
                    : previous.expense.eq(0) ? 'Chưa có chi tiêu kỳ trước để so sánh.' : 'Tổng chi tiêu ghi nhận bằng kỳ trước.';
        return {
            month,
            previousMonth,
            period: { label: selected.label, dayCount: selected.dayCount, daysInMonth: selected.daysInMonth, complete: selected.complete, future: selected.future },
            summary: {
                totalIncome: moneyText(totalIncome),
                totalExpense: moneyText(totalExpense),
                netCashFlow: moneyText(netCashFlow),
                transactionCount: current.transactionCount,
                incomeTransactionCount: current.incomeTransactionCount,
                expenseTransactionCount: current.expenseTransactionCount,
                previousExpense: moneyText(previous.expense),
                expenseDifference: selected.future ? null : moneyText(totalDifference),
                expenseDifferencePercentage: selected.future ? null : percent(totalDifference, previous.expense),
                comparisonMode: compareMode,
            },
            categories: { top: topCategories, all: changes },
            peakDay: peakDay ? {
                ...peakDay,
                topTransactions: peakTransactions.map((item) => ({
                    id: item.id,
                    amount: moneyText(item.amount),
                    date: dateKey(item.transactionDate),
                    note: item.note,
                    wallet: item.wallet.name,
                    walletId: item.wallet.id,
                    category: item.category.name,
                    categoryId: item.category.id,
                    icon: item.category.icon,
                    color: item.category.color,
                })),
            } : null,
            habits: {
                averageDailyExpense: moneyText(dailyAverage),
                averageBasis: selected.status === 'current' ? 'elapsed_calendar_days' : selected.status === 'complete' ? 'full_calendar_month' : 'not_started',
                daysWithRecordedExpense: expenseDays,
                daysWithRecordedActivity: activeDays,
                daysWithoutRecordedExpense,
                weekend: { totalExpense: moneyText(weekendTotal), days: weekendDays, averagePerDay: weekendDays ? moneyText(weekendTotal.div(weekendDays)) : '0.00' },
                weekdays: { totalExpense: moneyText(weekdayTotal), days: weekdayDays, averagePerDay: weekdayDays ? moneyText(weekdayTotal.div(weekdayDays)) : '0.00' },
            },
            strongestCategoryChange: !selected.future && strongestCategoryChange ? {
                categoryId: strongestCategoryChange.categoryId,
                category: strongestCategoryChange.category,
                difference: strongestCategoryChange.difference,
                direction: strongestCategoryChange.delta.gt(0) ? 'higher' : strongestCategoryChange.delta.lt(0) ? 'lower' : 'same',
            } : null,
            insight: monthlyInsight,
            badges,
            savings: {
                plannedSaving: allocations ? moneyText(allocations.plannedSaving) : '0.00',
                actualSavingsAvailable: false,
                note: 'Ứng dụng chưa có sổ ghi nhận tiết kiệm thực tế; khoản dự kiến không được tính là đã tiết kiệm.',
            },
        };
    }
    async financialMap(uid, month) {
        const period = (0, analytics_domain_js_1.monthWindow)(month, this.analyticsToday());
        const [data, transactions] = await Promise.all([
            this.readPeriod(uid, period),
            this.db.transaction.findMany({
                where: { userId: uid, deletedAt: null, transactionDate: { gte: period.from, lt: period.to } },
                select: { id: true, type: true, amount: true, transactionDate: true, note: true, category: { select: { name: true } } },
                orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }],
            }),
        ]);
        const now = this.analyticsToday();
        const current = month === now.slice(0, 7);
        const elapsed = period.dayCount || 1;
        const remainingDays = current ? Math.max(0, period.daysInMonth - elapsed) : 0;
        const daily = data.expense.div(elapsed);
        const projected = data.expense.plus(current ? daily.mul(remainingDays) : zero());
        const plan = await this.db.monthlyPlan.findUnique({ where: { userId_year_month: { userId: uid, year: period.year, month: period.monthNumber } } });
        const expected = plan ? plan.plannedIncome.plus(plan.carryOver) : data.income;
        const wallets = await this.db.wallet.findMany({
            where: { userId: uid },
            include: { transactions: { where: { deletedAt: null }, select: { type: true, amount: true } }, outgoingTransfers: { where: { deletedAt: null }, select: { amount: true } }, incomingTransfers: { where: { deletedAt: null }, select: { amount: true } } },
        });
        const walletTotal = wallets.reduce((sum, wallet) => {
            const income = wallet.transactions.filter((item) => item.type === client_1.TransactionType.INCOME).reduce((value, item) => value.plus(item.amount), zero());
            const expense = wallet.transactions.filter((item) => item.type === client_1.TransactionType.EXPENSE).reduce((value, item) => value.plus(item.amount), zero());
            const incoming = wallet.incomingTransfers.reduce((value, item) => value.plus(item.amount), zero());
            const outgoing = wallet.outgoingTransfers.reduce((value, item) => value.plus(item.amount), zero());
            return sum.plus((0, finance_js_1.minorUnitsToMoney)((0, finance_js_1.walletBalance)((0, finance_js_1.moneyToMinorUnits)(wallet.initialBalance.toFixed(2)), (0, finance_js_1.moneyToMinorUnits)(income.toFixed(2)), (0, finance_js_1.moneyToMinorUnits)(expense.toFixed(2)), (0, finance_js_1.moneyToMinorUnits)(incoming.toFixed(2)), (0, finance_js_1.moneyToMinorUnits)(outgoing.toFixed(2)))));
        }, zero());
        return {
            month,
            daysInMonth: period.daysInMonth,
            elapsedDays: period.dayCount,
            remainingDays,
            actualIncome: moneyText(data.income),
            actualExpense: moneyText(data.expense),
            projectedExpense: moneyText(projected),
            budgetedIncome: moneyText(expected),
            projectedCashFlow: moneyText(expected.minus(projected)),
            remainingCashFlow: moneyText(data.income.plus(plan?.carryOver ?? zero()).minus(data.expense)),
            walletTotal: moneyText(walletTotal),
            dailyExpensePace: moneyText(daily),
            hasPlan: plan !== null,
            transactionCount: transactions.length,
            overspendPercentage: expected.gt(0) ? Number(projected.minus(expected).mul(100).div(expected).toFixed(1)) : null,
            plannedSaving: plan ? moneyText(plan.plannedSaving) : '0.00',
            transactions: transactions.map((item) => ({ id: item.id, type: item.type, amount: moneyText(item.amount), date: dateKey(item.transactionDate), description: item.note, category: item.category.name })),
        };
    }
    async simulate(uid, month, amountText) {
        const data = await this.financialMap(uid, month);
        const amount = new client_1.Prisma.Decimal(amountText);
        if (!amount.isFinite() || amount.lte(0) || amount.decimalPlaces() > 2)
            throw new common_1.BadRequestException('INVALID_AMOUNT');
        const projected = new client_1.Prisma.Decimal(data.projectedCashFlow);
        const after = projected.minus(amount);
        const saving = new client_1.Prisma.Decimal(data.plannedSaving);
        const pace = new client_1.Prisma.Decimal(data.dailyExpensePace);
        const delay = !saving.gt(0) ? null : after.gte(saving) ? 0 : pace.gt(0) ? Math.ceil(saving.minus(after).div(pace).toNumber()) : null;
        return { purchaseAmount: moneyText(amount), projectedCashBefore: moneyText(projected), projectedCashAfter: moneyText(after), plannedSaving: data.plannedSaving, goalDelayDays: delay };
    }
};
exports.InsightsService = InsightsService;
exports.InsightsService = InsightsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(prisma_service_js_1.PrismaService)),
    __param(1, (0, common_1.Inject)(monthly_plans_service_js_1.MonthlyPlansService)),
    __metadata("design:paramtypes", [prisma_service_js_1.PrismaService,
        monthly_plans_service_js_1.MonthlyPlansService])
], InsightsService);
