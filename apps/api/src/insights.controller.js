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
exports.InsightsController = void 0;
const common_1 = require("@nestjs/common");
const auth_service_js_1 = require("./auth.service.js");
const insights_service_js_1 = require("./insights.service.js");
let InsightsController = class InsightsController {
    constructor(auth, service) {
        this.auth = auth;
        this.service = service;
    }
    async userId(request) {
        return (await this.auth.fromToken(request.cookies?.budgetmap_session)).id;
    }
    async dashboard(request, month) {
        return this.service.dashboard(await this.userId(request), month);
    }
    async monthly(request, month) {
        return this.service.monthly(await this.userId(request), month);
    }
    async monthlyComparison(request, month) {
        return this.service.comparison(await this.userId(request), month);
    }
    async analyticsComparison(request, monthA, monthB, mode = 'same_period', walletId) {
        if (!monthA || !monthB)
            throw new common_1.BadRequestException('INVALID_DATE');
        return this.service.analyticsComparison(await this.userId(request), monthA, monthB, mode, walletId);
    }
    async trends(request, months, walletId) {
        return this.service.trends(await this.userId(request), Number(months), walletId);
    }
    async dailySpending(request, month, walletId) {
        return this.service.dailySpending(await this.userId(request), month, walletId);
    }
    async categoryDistribution(request, month, walletId) {
        return this.service.categoryDistribution(await this.userId(request), month, walletId);
    }
    async drilldownTransactions(request, fromDate, toDate, categoryIds = '', walletId, page, pageSize) {
        return this.service.drilldownTransactions(await this.userId(request), fromDate, toDate, categoryIds ? categoryIds.split(',') : [], walletId, Number(page ?? 1), Number(pageSize ?? 20));
    }
    async wrapped(request, month) {
        return this.service.wrapped(await this.userId(request), month);
    }
    async financialMap(request, month) {
        return this.service.financialMap(await this.userId(request), month);
    }
    async simulate(request, body) {
        if (!body || typeof body.month !== 'string' || typeof body.amount !== 'string') {
            throw new common_1.BadRequestException('VALIDATION_ERROR');
        }
        return this.service.simulate(await this.userId(request), body.month, body.amount);
    }
};
exports.InsightsController = InsightsController;
__decorate([
    (0, common_1.Get)('dashboard'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('month')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], InsightsController.prototype, "dashboard", null);
__decorate([
    (0, common_1.Get)('reports/monthly'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('month')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], InsightsController.prototype, "monthly", null);
__decorate([
    (0, common_1.Get)('reports/monthly-comparison'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('month')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], InsightsController.prototype, "monthlyComparison", null);
__decorate([
    (0, common_1.Get)('analytics/comparison'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('monthA')),
    __param(2, (0, common_1.Query)('monthB')),
    __param(3, (0, common_1.Query)('mode')),
    __param(4, (0, common_1.Query)('walletId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, String, String]),
    __metadata("design:returntype", Promise)
], InsightsController.prototype, "analyticsComparison", null);
__decorate([
    (0, common_1.Get)('analytics/trends'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('months')),
    __param(2, (0, common_1.Query)('walletId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", Promise)
], InsightsController.prototype, "trends", null);
__decorate([
    (0, common_1.Get)('analytics/daily-spending'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('month')),
    __param(2, (0, common_1.Query)('walletId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", Promise)
], InsightsController.prototype, "dailySpending", null);
__decorate([
    (0, common_1.Get)('analytics/category-distribution'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('month')),
    __param(2, (0, common_1.Query)('walletId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", Promise)
], InsightsController.prototype, "categoryDistribution", null);
__decorate([
    (0, common_1.Get)('analytics/transactions'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('fromDate')),
    __param(2, (0, common_1.Query)('toDate')),
    __param(3, (0, common_1.Query)('categoryIds')),
    __param(4, (0, common_1.Query)('walletId')),
    __param(5, (0, common_1.Query)('page')),
    __param(6, (0, common_1.Query)('pageSize')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, Object, String, String, String]),
    __metadata("design:returntype", Promise)
], InsightsController.prototype, "drilldownTransactions", null);
__decorate([
    (0, common_1.Get)('analytics/wrapped'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('month')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], InsightsController.prototype, "wrapped", null);
__decorate([
    (0, common_1.Get)('financial-map'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('month')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], InsightsController.prototype, "financialMap", null);
__decorate([
    (0, common_1.Post)('financial-map/simulate'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], InsightsController.prototype, "simulate", null);
exports.InsightsController = InsightsController = __decorate([
    (0, common_1.Controller)(),
    __param(0, (0, common_1.Inject)(auth_service_js_1.AuthService)),
    __param(1, (0, common_1.Inject)(insights_service_js_1.InsightsService)),
    __metadata("design:paramtypes", [auth_service_js_1.AuthService,
        insights_service_js_1.InsightsService])
], InsightsController);
