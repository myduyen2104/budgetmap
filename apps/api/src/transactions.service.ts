import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TransactionType } from '@prisma/client';
import { PrismaService } from './prisma.service.js';
import { ensureSameRequest, isUniqueConstraintError, requestHash } from './idempotency.js';
import { TransactionCreateDto, TransactionUpdateDto } from './transactions.dto.js';

type Filter = {
  month?: string;
  fromDate?: string;
  toDate?: string;
  type?: TransactionType;
  categoryId?: string;
  walletId?: string;
  search?: string;
  page?: string;
  pageSize?: string;
  sort?: string;
};

const date = (value: string) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException('INVALID_DATE');
  }
  return parsed;
};

const money = (value: string) => {
  const amount = new Prisma.Decimal(value);
  if (!amount.gt(0) || amount.decimalPlaces() > 2 || amount.precision(true) > 19) {
    throw new BadRequestException('INVALID_AMOUNT');
  }
  return amount;
};

const transactionInclude = {
  wallet: { select: { id: true, name: true } },
  category: { select: { id: true, name: true, type: true } },
} satisfies Prisma.TransactionInclude;

type TransactionWithRefs = Prisma.TransactionGetPayload<{ include: typeof transactionInclude }>;

const output = (transaction: TransactionWithRefs) => {
  const { idempotencyKey: _idempotencyKey, idempotencyRequestHash: _requestHash, ...publicFields } = transaction;
  return {
    ...publicFields,
    amount: transaction.amount.toFixed(2),
    transactionDate: transaction.transactionDate.toISOString().slice(0, 10),
  };
};

@Injectable()
export class TransactionsService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  private async refs(uid: string, walletId: string, categoryId: string, type: TransactionType) {
    const [wallet, category] = await Promise.all([
      this.db.wallet.findFirst({ where: { id: walletId, userId: uid, archivedAt: null } }),
      this.db.category.findFirst({ where: { id: categoryId, userId: uid, archivedAt: null } }),
    ]);
    if (!wallet || !category) throw new NotFoundException('NOT_FOUND');
    if (category.type !== type) throw new BadRequestException('CATEGORY_TYPE_MISMATCH');
  }

  async list(uid: string, filters: Filter) {
    let from = filters.fromDate ? date(filters.fromDate) : undefined;
    let to = filters.toDate ? date(filters.toDate) : undefined;
    if (filters.month) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(filters.month)) throw new BadRequestException('INVALID_DATE');
      from = date(`${filters.month}-01`);
      const next = new Date(from);
      next.setUTCMonth(next.getUTCMonth() + 1);
      to = new Date(next.getTime() - 1);
    }
    const page = Math.max(1, Number(filters.page ?? 1) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(filters.pageSize ?? 20) || 20));
    const where: Prisma.TransactionWhereInput = {
      userId: uid,
      deletedAt: null,
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(filters.walletId ? { walletId: filters.walletId } : {}),
      ...((from || to) ? { transactionDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.transaction.findMany({
        where,
        include: transactionInclude,
        orderBy: [
          { transactionDate: filters.sort === 'transactionDate:asc' ? 'asc' : 'desc' },
          { createdAt: 'desc' },
        ],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.transaction.count({ where }),
    ]);
    return { items: rows.map(output), page, pageSize, total };
  }

  async get(uid: string, id: string) {
    const transaction = await this.db.transaction.findFirst({
      where: { id, userId: uid, deletedAt: null },
      include: transactionInclude,
    });
    if (!transaction) throw new NotFoundException('NOT_FOUND');
    return output(transaction);
  }

  async create(uid: string, body: TransactionCreateDto, idempotencyKey?: string) {
    const amount = money(body.amount);
    const transactionDate = date(body.transactionDate);
    const type = body.type as TransactionType;
    const hash = requestHash({
      type,
      amount: amount.toFixed(2),
      walletId: body.walletId,
      categoryId: body.categoryId,
      transactionDate: transactionDate.toISOString().slice(0, 10),
      note: body.note ?? null,
    });

    const findRequest = () => this.db.transaction.findUnique({
      where: { userId_idempotencyKey: { userId: uid, idempotencyKey: idempotencyKey! } },
      include: transactionInclude,
    });
    if (idempotencyKey) {
      const existing = await findRequest();
      if (existing) {
        ensureSameRequest(existing.idempotencyRequestHash, hash);
        return output(existing);
      }
    }

    await this.refs(uid, body.walletId, body.categoryId, type);
    try {
      const transaction = await this.db.transaction.create({
        data: {
          userId: uid,
          type,
          amount,
          walletId: body.walletId,
          categoryId: body.categoryId,
          transactionDate,
          note: body.note,
          idempotencyKey: idempotencyKey ?? null,
          idempotencyRequestHash: idempotencyKey ? hash : null,
        },
        include: transactionInclude,
      });
      return output(transaction);
    } catch (error) {
      if (!idempotencyKey || !isUniqueConstraintError(error)) throw error;
      const existing = await findRequest();
      if (!existing) throw error;
      ensureSameRequest(existing.idempotencyRequestHash, hash);
      return output(existing);
    }
  }

  async update(uid: string, id: string, body: TransactionUpdateDto) {
    const old = await this.db.transaction.findFirst({ where: { id, userId: uid, deletedAt: null } });
    if (!old) throw new NotFoundException('NOT_FOUND');
    const type = (body.type ?? old.type) as TransactionType;
    const walletId = body.walletId ?? old.walletId;
    const categoryId = body.categoryId ?? old.categoryId;
    if (body.walletId || body.categoryId || body.type) await this.refs(uid, walletId, categoryId, type);
    const data: Prisma.TransactionUpdateInput = {
      ...(body.amount ? { amount: money(body.amount) } : {}),
      ...(body.type ? { type: body.type } : {}),
      ...(body.walletId ? { wallet: { connect: { id: body.walletId } } } : {}),
      ...(body.categoryId ? { category: { connect: { id: body.categoryId } } } : {}),
      ...(body.transactionDate ? { transactionDate: date(body.transactionDate) } : {}),
      ...(body.note !== undefined ? { note: body.note } : {}),
    };
    const transaction = await this.db.transaction.update({ where: { id }, data, include: transactionInclude });
    return output(transaction);
  }

  async remove(uid: string, id: string) {
    const result = await this.db.transaction.updateMany({
      where: { id, userId: uid, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (!result.count) throw new NotFoundException('NOT_FOUND');
  }
}
