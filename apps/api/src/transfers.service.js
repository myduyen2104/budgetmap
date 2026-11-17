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
exports.TransfersService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_js_1 = require("./prisma.service.js");
const idempotency_js_1 = require("./idempotency.js");
const transferDate = (value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
        throw new common_1.BadRequestException('INVALID_DATE');
    }
    return parsed;
};
const amountValue = (value) => {
    const amount = new client_1.Prisma.Decimal(value);
    if (!amount.gt(0) || amount.decimalPlaces() > 2 || amount.precision(true) > 19) {
        throw new common_1.BadRequestException('INVALID_AMOUNT');
    }
    return amount;
};
const transferInclude = {
    sourceWallet: { select: { id: true, name: true } },
    destinationWallet: { select: { id: true, name: true } },
};
const output = (transfer) => {
    const { idempotencyKey: _idempotencyKey, idempotencyRequestHash: _requestHash, ...publicFields } = transfer;
    return {
        ...publicFields,
        amount: transfer.amount.toFixed(2),
        transferDate: transfer.transferDate.toISOString().slice(0, 10),
    };
};
let TransfersService = class TransfersService {
    constructor(db) {
        this.db = db;
    }
    async wallets(uid, sourceId, destinationId) {
        if (sourceId === destinationId)
            throw new common_1.BadRequestException('TRANSFER_SAME_WALLET');
        const wallets = await this.db.wallet.findMany({
            where: { id: { in: [sourceId, destinationId] }, userId: uid, archivedAt: null },
        });
        if (wallets.length !== 2)
            throw new common_1.NotFoundException('NOT_FOUND');
    }
    async list(uid, query) {
        let from;
        let to;
        if (query.month) {
            if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(query.month))
                throw new common_1.BadRequestException('INVALID_DATE');
            from = transferDate(`${query.month}-01`);
            const next = new Date(from);
            next.setUTCMonth(next.getUTCMonth() + 1);
            to = new Date(next.getTime() - 1);
        }
        const page = Math.max(1, Number(query.page ?? 1) || 1);
        const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 20) || 20));
        const where = {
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
    async get(uid, id) {
        const transfer = await this.db.walletTransfer.findFirst({
            where: { id, userId: uid, deletedAt: null },
            include: transferInclude,
        });
        if (!transfer)
            throw new common_1.NotFoundException('NOT_FOUND');
        return output(transfer);
    }
    async create(uid, body, idempotencyKey) {
        const amount = amountValue(body.amount);
        const date = transferDate(body.transferDate);
        const hash = (0, idempotency_js_1.requestHash)({
            sourceWalletId: body.sourceWalletId,
            destinationWalletId: body.destinationWalletId,
            amount: amount.toFixed(2),
            transferDate: date.toISOString().slice(0, 10),
            note: body.note ?? null,
        });
        const findRequest = () => this.db.walletTransfer.findUnique({
            where: { userId_idempotencyKey: { userId: uid, idempotencyKey: idempotencyKey } },
            include: transferInclude,
        });
        if (idempotencyKey) {
            const existing = await findRequest();
            if (existing) {
                (0, idempotency_js_1.ensureSameRequest)(existing.idempotencyRequestHash, hash);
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
        }
        catch (error) {
            if (!idempotencyKey || !(0, idempotency_js_1.isUniqueConstraintError)(error))
                throw error;
            const existing = await findRequest();
            if (!existing)
                throw error;
            (0, idempotency_js_1.ensureSameRequest)(existing.idempotencyRequestHash, hash);
            return output(existing);
        }
    }
    async update(uid, id, body) {
        const old = await this.db.walletTransfer.findFirst({ where: { id, userId: uid, deletedAt: null } });
        if (!old)
            throw new common_1.NotFoundException('NOT_FOUND');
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
    async remove(uid, id) {
        const result = await this.db.walletTransfer.updateMany({
            where: { id, userId: uid, deletedAt: null },
            data: { deletedAt: new Date() },
        });
        if (!result.count)
            throw new common_1.NotFoundException('NOT_FOUND');
    }
};
exports.TransfersService = TransfersService;
exports.TransfersService = TransfersService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(prisma_service_js_1.PrismaService)),
    __metadata("design:paramtypes", [prisma_service_js_1.PrismaService])
], TransfersService);
