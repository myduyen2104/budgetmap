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
exports.TransactionsService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_js_1 = require("./prisma.service.js");
const idempotency_js_1 = require("./idempotency.js");
const date = (value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
        throw new common_1.BadRequestException('INVALID_DATE');
    }
    return parsed;
};
const money = (value) => {
    const amount = new client_1.Prisma.Decimal(value);
    if (!amount.gt(0) || amount.decimalPlaces() > 2 || amount.precision(true) > 19) {
        throw new common_1.BadRequestException('INVALID_AMOUNT');
    }
    return amount;
};
const transactionInclude = {
    wallet: { select: { id: true, name: true } },
    category: { select: { id: true, name: true, type: true } },
};
const output = (transaction) => {
    const { idempotencyKey: _idempotencyKey, idempotencyRequestHash: _requestHash, ...publicFields } = transaction;
    return {
        ...publicFields,
        amount: transaction.amount.toFixed(2),
        transactionDate: transaction.transactionDate.toISOString().slice(0, 10),
    };
};
let TransactionsService = class TransactionsService {
    constructor(db) {
        this.db = db;
    }
    async refs(uid, walletId, categoryId, type) {
        const [wallet, category] = await Promise.all([
            this.db.wallet.findFirst({ where: { id: walletId, userId: uid, archivedAt: null } }),
            this.db.category.findFirst({ where: { id: categoryId, userId: uid, archivedAt: null } }),
        ]);
        if (!wallet || !category)
            throw new common_1.NotFoundException('NOT_FOUND');
        if (category.type !== type)
            throw new common_1.BadRequestException('CATEGORY_TYPE_MISMATCH');
    }
    async list(uid, filters) {
        let from = filters.fromDate ? date(filters.fromDate) : undefined;
        let to = filters.toDate ? date(filters.toDate) : undefined;
        if (filters.month) {
            if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(filters.month))
                throw new common_1.BadRequestException('INVALID_DATE');
            from = date(`${filters.month}-01`);
            const next = new Date(from);
            next.setUTCMonth(next.getUTCMonth() + 1);
            to = new Date(next.getTime() - 1);
        }
        const page = Math.max(1, Number(filters.page ?? 1) || 1);
        const pageSize = Math.min(100, Math.max(1, Number(filters.pageSize ?? 20) || 20));
        const where = {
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
    async get(uid, id) {
        const transaction = await this.db.transaction.findFirst({
            where: { id, userId: uid, deletedAt: null },
            include: transactionInclude,
        });
        if (!transaction)
            throw new common_1.NotFoundException('NOT_FOUND');
        return output(transaction);
    }
    async create(uid, body, idempotencyKey) {
        const amount = money(body.amount);
        const transactionDate = date(body.transactionDate);
        const type = body.type;
        const hash = (0, idempotency_js_1.requestHash)({
            type,
            amount: amount.toFixed(2),
            walletId: body.walletId,
            categoryId: body.categoryId,
            transactionDate: transactionDate.toISOString().slice(0, 10),
            note: body.note ?? null,
        });
        const findRequest = () => this.db.transaction.findUnique({
            where: { userId_idempotencyKey: { userId: uid, idempotencyKey: idempotencyKey } },
            include: transactionInclude,
        });
        if (idempotencyKey) {
            const existing = await findRequest();
            if (existing) {
                (0, idempotency_js_1.ensureSameRequest)(existing.idempotencyRequestHash, hash);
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
        const old = await this.db.transaction.findFirst({ where: { id, userId: uid, deletedAt: null } });
        if (!old)
            throw new common_1.NotFoundException('NOT_FOUND');
        const type = (body.type ?? old.type);
        const walletId = body.walletId ?? old.walletId;
        const categoryId = body.categoryId ?? old.categoryId;
        if (body.walletId || body.categoryId || body.type)
            await this.refs(uid, walletId, categoryId, type);
        const data = {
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
    async remove(uid, id) {
        const result = await this.db.transaction.updateMany({
            where: { id, userId: uid, deletedAt: null },
            data: { deletedAt: new Date() },
        });
        if (!result.count)
            throw new common_1.NotFoundException('NOT_FOUND');
    }
};
exports.TransactionsService = TransactionsService;
exports.TransactionsService = TransactionsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(prisma_service_js_1.PrismaService)),
    __metadata("design:paramtypes", [prisma_service_js_1.PrismaService])
], TransactionsService);
