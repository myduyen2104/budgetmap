import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service.js';
import { ensureSameRequest, isUniqueConstraintError, requestHash } from './idempotency.js';
import { TransferCreateDto, TransferUpdateDto } from './transfers.dto.js';

const transferDate = (value: string) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException('INVALID_DATE');
  }
  return parsed;
};

const amountValue = (value: string) => {
  const amount = new Prisma.Decimal(value);
  if (!amount.gt(0) || amount.decimalPlaces() > 2 || amount.precision(true) > 19) {
    throw new BadRequestException('INVALID_AMOUNT');
  }
  return amount;
};

const transferInclude = {
  sourceWallet: { select: { id: true, name: true } },
  destinationWallet: { select: { id: true, name: true } },
} satisfies Prisma.WalletTransferInclude;

type TransferWithWallets = Prisma.WalletTransferGetPayload<{ include: typeof transferInclude }>;

const output = (transfer: TransferWithWallets) => {
  const { idempotencyKey: _idempotencyKey, idempotencyRequestHash: _requestHash, ...publicFields } = transfer;
  return {
    ...publicFields,
    amount: transfer.amount.toFixed(2),
    transferDate: transfer.transferDate.toISOString().slice(0, 10),
  };
};

@Injectable()
export class TransfersService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  private async wallets(uid: string, sourceId: string, destinationId: string) {
    if (sourceId === destinationId) throw new BadRequestException('TRANSFER_SAME_WALLET');
    const wallets = await this.db.wallet.findMany({
      where: { id: { in: [sourceId, destinationId] }, userId: uid, archivedAt: null },
    });
    if (wallets.length !== 2) throw new NotFoundException('NOT_FOUND');
  }

  async list(uid: string, query: { month?: string; walletId?: string; page?: string; pageSize?: string }) {
    let from: Date | undefined;
    let to: Date | undefined;
    if (query.month) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(query.month)) throw new BadRequestException('INVALID_DATE');
      from = transferDate(`${query.month}-01`);
      const next = new Date(from);
      next.setUTCMonth(next.getUTCMonth() + 1);
      to = new Date(next.getTime() - 1);
    }
    const page = Math.max(1, Number(query.page ?? 1) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 20) || 20));
    const where: Prisma.WalletTransferWhereInput = {
      userId: uid,
      deletedAt: null,
      ...(query.walletId ? { OR: [{ sourceWalletId: query.walletId }, { destinationWalletId: query.walletId }] } : {}),
      ...((from || to) ? { transferDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    };
    const [items, total] = await Promise.all([
      this.db.walletTransfer.findMany({
        where,
        include: transferInclude,
        orderBy: { transferDate: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.walletTransfer.count({ where }),
    ]);
    return { items: items.map(output), page, pageSize, total };
  }

  async get(uid: string, id: string) {
    const transfer = await this.db.walletTransfer.findFirst({
      where: { id, userId: uid, deletedAt: null },
      include: transferInclude,
    });
    if (!transfer) throw new NotFoundException('NOT_FOUND');
    return output(transfer);
  }

  async create(uid: string, body: TransferCreateDto, idempotencyKey?: string) {
    const amount = amountValue(body.amount);
    const date = transferDate(body.transferDate);
    const hash = requestHash({
      sourceWalletId: body.sourceWalletId,
      destinationWalletId: body.destinationWalletId,
      amount: amount.toFixed(2),
      transferDate: date.toISOString().slice(0, 10),
      note: body.note ?? null,
    });
    const findRequest = () => this.db.walletTransfer.findUnique({
      where: { userId_idempotencyKey: { userId: uid, idempotencyKey: idempotencyKey! } },
      include: transferInclude,
    });
    if (idempotencyKey) {
      const existing = await findRequest();
      if (existing) {
        ensureSameRequest(existing.idempotencyRequestHash, hash);
        return output(existing);
      }
    }

    await this.wallets(uid, body.sourceWalletId, body.destinationWalletId);
    try {
      const transfer = await this.db.walletTransfer.create({
        data: {
          userId: uid,
          sourceWalletId: body.sourceWalletId,
          destinationWalletId: body.destinationWalletId,
          amount,
          transferDate: date,
          note: body.note,
          idempotencyKey: idempotencyKey ?? null,
          idempotencyRequestHash: idempotencyKey ? hash : null,
        },
        include: transferInclude,
      });
      return output(transfer);
    } catch (error) {
      if (!idempotencyKey || !isUniqueConstraintError(error)) throw error;
      const existing = await findRequest();
      if (!existing) throw error;
      ensureSameRequest(existing.idempotencyRequestHash, hash);
      return output(existing);
    }
  }

  async update(uid: string, id: string, body: TransferUpdateDto) {
    const old = await this.db.walletTransfer.findFirst({ where: { id, userId: uid, deletedAt: null } });
    if (!old) throw new NotFoundException('NOT_FOUND');
    const sourceWalletId = body.sourceWalletId ?? old.sourceWalletId;
    const destinationWalletId = body.destinationWalletId ?? old.destinationWalletId;
    await this.wallets(uid, sourceWalletId, destinationWalletId);
    const transfer = await this.db.walletTransfer.update({
      where: { id },
      data: {
        ...(body.sourceWalletId ? { sourceWallet: { connect: { id: body.sourceWalletId } } } : {}),
        ...(body.destinationWalletId ? { destinationWallet: { connect: { id: body.destinationWalletId } } } : {}),
        ...(body.amount ? { amount: amountValue(body.amount) } : {}),
        ...(body.transferDate ? { transferDate: transferDate(body.transferDate) } : {}),
        ...(body.note !== undefined ? { note: body.note } : {}),
      },
      include: transferInclude,
    });
    return output(transfer);
  }

  async remove(uid: string, id: string) {
    const result = await this.db.walletTransfer.updateMany({
      where: { id, userId: uid, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (!result.count) throw new NotFoundException('NOT_FOUND');
  }
}
