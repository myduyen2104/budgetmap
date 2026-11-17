import { BadRequestException, Body, Controller, Get, Inject, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';
import { InsightsService } from './insights.service.js';
import type { AnalyticsComparisonMode } from './analytics-domain.js';

@Controller()
export class InsightsController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(InsightsService) private readonly service: InsightsService,
  ) {}

  private async userId(request: Request) {
    return (await this.auth.fromToken(request.cookies?.budgetmap_session)).id;
  }

  @Get('dashboard')
  async dashboard(@Req() request: Request, @Query('month') month: string) {
    return this.service.dashboard(await this.userId(request), month);
  }

  @Get('reports/monthly')
  async monthly(@Req() request: Request, @Query('month') month: string) {
    return this.service.monthly(await this.userId(request), month);
  }

  @Get('reports/monthly-comparison')
  async monthlyComparison(@Req() request: Request, @Query('month') month: string) {
    return this.service.comparison(await this.userId(request), month);
  }

  @Get('analytics/comparison')
  async analyticsComparison(
    @Req() request: Request,
    @Query('monthA') monthA: string,
    @Query('monthB') monthB: string,
    @Query('mode') mode: AnalyticsComparisonMode = 'same_period',
    @Query('walletId') walletId?: string,
  ) {
    if (!monthA || !monthB) throw new BadRequestException('INVALID_DATE');
    return this.service.analyticsComparison(await this.userId(request), monthA, monthB, mode, walletId);
  }

  @Get('analytics/trends')
  async trends(@Req() request: Request, @Query('months') months: string, @Query('walletId') walletId?: string) {
    return this.service.trends(await this.userId(request), Number(months), walletId);
  }

  @Get('analytics/daily-spending')
  async dailySpending(@Req() request: Request, @Query('month') month: string, @Query('walletId') walletId?: string) {
    return this.service.dailySpending(await this.userId(request), month, walletId);
  }

  @Get('analytics/category-distribution')
  async categoryDistribution(@Req() request: Request, @Query('month') month: string, @Query('walletId') walletId?: string) {
    return this.service.categoryDistribution(await this.userId(request), month, walletId);
  }

  @Get('analytics/transactions')
  async drilldownTransactions(
    @Req() request: Request,
    @Query('fromDate') fromDate: string,
    @Query('toDate') toDate: string,
    @Query('categoryIds') categoryIds = '',
    @Query('walletId') walletId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.service.drilldownTransactions(
      await this.userId(request),
      fromDate,
      toDate,
      categoryIds ? categoryIds.split(',') : [],
      walletId,
      Number(page ?? 1),
      Number(pageSize ?? 20),
    );
  }

  @Get('analytics/wrapped')
  async wrapped(@Req() request: Request, @Query('month') month: string) {
    return this.service.wrapped(await this.userId(request), month);
  }

  @Get('financial-map')
  async financialMap(@Req() request: Request, @Query('month') month: string) {
    return this.service.financialMap(await this.userId(request), month);
  }

  @Post('financial-map/simulate')
  async simulate(@Req() request: Request, @Body() body: { month: string; amount: string }) {
    if (!body || typeof body.month !== 'string' || typeof body.amount !== 'string') {
      throw new BadRequestException('VALIDATION_ERROR');
    }
    return this.service.simulate(await this.userId(request), body.month, body.amount);
  }
}
