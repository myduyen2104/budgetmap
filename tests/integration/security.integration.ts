import assert from 'node:assert/strict';
import argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { PrismaService } from '../../apps/api/src/prisma.service.js';
import { AppModule } from '../../apps/api/src/app.module.js';
import { AuthService } from '../../apps/api/src/auth.service.js';
import { NotificationsService } from '../../apps/api/src/notifications.service.js';
import { applySecurityMiddleware, parseTrustedProxyCidrs, resolveTrustedProxyCidrs } from '../../apps/api/src/security-middleware.js';

const setEnv = (name: string, value: string | undefined) => value === undefined ? Reflect.deleteProperty(process.env, name) : Reflect.set(process.env, name, value);

async function main() {
  const db = new PrismaService();
  await db.$connect();
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api');
  app.getHttpAdapter().getInstance().set('trust proxy', false);
  app.use(cookieParser());
  const oldCors = process.env.CORS_ORIGIN;
  const oldGateway = process.env.API_GATEWAY_SECRET;
  const oldTrustedProxyCidrs = process.env.TRUSTED_PROXY_CIDRS;
  const oldTrustVercelClientIp = process.env.BUDGETMAP_TRUST_VERCEL_CLIENT_IP;
  const oldVercelUrl = process.env.VERCEL_URL;
  const oldNodeEnv = process.env.NODE_ENV;
  const gatewaySecret = 'budgetmap-integration-test-gateway-secret';
  process.env.CORS_ORIGIN = 'http://localhost:3000';
  process.env.API_GATEWAY_SECRET = gatewaySecret;
  process.env.TRUSTED_PROXY_CIDRS = '';
  process.env.BUDGETMAP_TRUST_VERCEL_CLIENT_IP = 'false';
  process.env.VERCEL_URL = 'preview-test.vercel.app';
  assert.deepEqual(parseTrustedProxyCidrs('10.0.0.1,2001:db8::/32'), ['10.0.0.1', '2001:db8::/32']);
  assert.throws(() => resolveTrustedProxyCidrs('', true), /exact production proxy IP ranges/);
  process.env.BUDGETMAP_TRUST_VERCEL_CLIENT_IP = 'true';
  assert.deepEqual(resolveTrustedProxyCidrs('', true), []);
  process.env.VERCEL_URL = 'preview-test.vercel.app';
  assert.deepEqual(parseTrustedProxyCidrs('10.0.0.0/8'), ['10.0.0.0/8']);
  assert.throws(() => parseTrustedProxyCidrs('*'), /IP addresses or CIDRs/);
  assert.throws(() => parseTrustedProxyCidrs('0.0.0.0/0'), /IP addresses or CIDRs/);
  setEnv('NODE_ENV', 'production');
  delete process.env.API_GATEWAY_SECRET;
  assert.throws(() => applySecurityMiddleware(app), /API_GATEWAY_SECRET/);
  setEnv('NODE_ENV', 'test');
  process.env.API_GATEWAY_SECRET = gatewaySecret;
  process.env.BUDGETMAP_TRUST_VERCEL_CLIENT_IP = 'true';
  applySecurityMiddleware(app);
  await app.init();
  const server = app.getHttpServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const users: string[] = [];
  const req = (path: string, method = 'GET', body?: unknown, cookie?: string, origin?: string, gateway: string | null = gatewaySecret, forwardedFor?: string, clientIp?: string) => fetch(`${base}${path}`, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...(origin ? { origin } : {}), ...(gateway ? { 'x-budgetmap-gateway-key': gateway } : {}), ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}), ...(clientIp ? { 'x-budgetmap-client-ip': clientIp } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const makeUser = async (label: string) => {
    const user = await db.user.create({ data: { username: `${label}-${randomUUID().slice(0, 8)}`, email: `${label}-${randomUUID()}@test.local`, passwordHash: await argon2.hash('ValidPass1!', { type: argon2.argon2id }) } });
    users.push(user.id);
    return user;
  };
  try {
    const primary = await makeUser('security');
    const second = await makeUser('security');
    assert.equal((await req('/auth/me', 'GET', undefined, undefined, undefined, null)).status, 403, 'direct API access without the gateway key is denied');
    assert.equal((await req('/auth/me', 'GET', undefined, undefined, undefined, 'wrong-gateway-secret')).status, 403, 'invalid gateway keys are denied');
    assert.equal((await req('/health', 'GET', undefined, undefined, undefined, null)).status, 200, 'health checks stay available without gateway credentials');
    assert.equal((await req('/analytics/trends?months=3')).status, 401, 'analytics routes are registered and require a session');
    assert.equal((await req('/financial-map?month=2026-12')).status, 401, 'financial map route is registered and requires a session');

    for (let i = 0; i < 10; i++) {
      const created = await req('/auth/register', 'POST', { username: `su${randomUUID().replaceAll('-', '').slice(0, 10)}`, password: 'ValidPass1!' }, undefined, 'http://localhost:3000');
      assert.equal(created.status, 201);
      users.push((await created.json() as { id: string }).id);
    }
    assert.equal((await req('/auth/register', 'POST', { username: `su${randomUUID().replaceAll('-', '').slice(0, 10)}`, password: 'ValidPass1!' }, undefined, 'http://localhost:3000')).status, 429, 'registration is rate-limited per client IP');

    const limiter = new AuthService(db);
    const ipA = `ip-${randomUUID()}`, ipB = `ip-${randomUUID()}`;
    for (let i = 0; i < 5; i++) await assert.rejects(() => limiter.login(primary.username!, 'wrong', ipA));
    await assert.rejects(() => limiter.login(primary.username!, 'ValidPass1!', ipB), (error: any) => error.status === 429, 'account limit applies across IPs');
    const ipUser = await makeUser('iplimit');
    const sharedIp = `shared-ip-${randomUUID()}`;
    for (let i = 0; i < 5; i++) await assert.rejects(() => limiter.login(`unknown-${i}-${randomUUID()}`, 'wrong', sharedIp), (error: any) => error.status === 401);
    await assert.rejects(() => limiter.login(ipUser.username!, 'ValidPass1!', sharedIp), (error: any) => error.status === 429, 'IP limit applies across accounts');

    const counterUser = await makeUser('counter');
    for (let i = 0; i < 4; i++) await assert.rejects(() => limiter.login(counterUser.username!, 'wrong', `counter-before-${i}`), (error: any) => error.status === 401);
    await limiter.login(counterUser.username!, 'ValidPass1!', `counter-success-${randomUUID()}`);
    for (let i = 0; i < 4; i++) await assert.rejects(() => limiter.login(counterUser.username!, 'wrong', `counter-after-${i}`), (error: any) => error.status === 401);
    await limiter.login(counterUser.username!, 'ValidPass1!', `counter-cleared-${randomUUID()}`);
    for (let i = 0; i < 4; i++) await assert.rejects(() => limiter.login(counterUser.username!, 'wrong', `counter-lock-${i}`), (error: any) => error.status === 401);
    await assert.rejects(() => limiter.login(counterUser.username!, 'wrong', `counter-fifth-${randomUUID()}`), (error: any) => error.status === 401, 'fifth failure is recorded before the next attempt is blocked');
    await assert.rejects(() => limiter.login(counterUser.username!, 'wrong', `counter-sixth-${randomUUID()}`), (error: any) => error.status === 429, 'account limit blocks the attempt after five failures');

    const ipCounter = `ip-counter-${randomUUID()}`;
    const ipSuccessUser = await makeUser('ip-success');
    for (let i = 0; i < 4; i++) await assert.rejects(() => limiter.login(`ip-other-${i}-${randomUUID()}`, 'wrong', ipCounter), (error: any) => error.status === 401);
    await limiter.login(ipSuccessUser.username!, 'ValidPass1!', ipCounter);
    await assert.rejects(() => limiter.login(`ip-other-fifth-${randomUUID()}`, 'wrong', ipCounter), (error: any) => error.status === 401, 'successful login preserves IP count and the fifth failure is recorded');
    await assert.rejects(() => limiter.login(`ip-other-sixth-${randomUUID()}`, 'wrong', ipCounter), (error: any) => error.status === 429, 'IP limit blocks the attempt after five failures');

    const sessions = await Promise.all([0, 1].map(async () => {
      const response = await req('/auth/login', 'POST', { username: primary.username, password: 'ValidPass1!' }, undefined, 'http://localhost:3000');
      assert.equal(response.status, 201);
      return response.headers.get('set-cookie')!.split(';')[0];
    }));
    const walletA = await db.wallet.create({ data: { userId: primary.id, name: 'Private', type: 'cash', initialBalance: '10.00' } });
    const walletB = await db.wallet.create({ data: { userId: second.id, name: 'Other', type: 'cash', initialBalance: '10.00' } });
    const categoryA = await db.category.create({ data: { userId: primary.id, name: 'Food', type: 'EXPENSE' } });
    const categoryB = await db.category.create({ data: { userId: second.id, name: 'Food', type: 'EXPENSE' } });
    const transactionB = await db.transaction.create({ data: { userId: second.id, walletId: walletB.id, categoryId: categoryB.id, type: 'EXPENSE', amount: '1.00', transactionDate: new Date('2026-01-01T00:00:00Z') } });
    const transferB = await db.walletTransfer.create({ data: { userId: second.id, sourceWalletId: walletB.id, destinationWalletId: walletB.id, amount: '1.00', transferDate: new Date('2026-01-01T00:00:00Z') } });
    const secondLogin = await req('/auth/login', 'POST', { username: second.username, password: 'ValidPass1!' }, undefined, 'http://localhost:3000');
    const secondSession = secondLogin.headers.get('set-cookie')!.split(';')[0];
    await req('/monthly-plans/2026/1', 'PUT', { plannedIncome: '500.00', carryOver: '0.00', plannedSaving: '0.00' }, secondSession, 'http://localhost:3000');
    await req('/monthly-plans/2026/1/allocations', 'PUT', { allocations: [{ categoryId: categoryB.id, plannedAmount: '100.00' }] }, secondSession, 'http://localhost:3000');

    assert.equal((await req(`/wallets/${walletB.id}`, 'PATCH', { name: 'Taken' }, sessions[0], 'http://localhost:3000')).status, 404);
    assert.equal((await req(`/transactions/${transactionB.id}`, 'GET', undefined, sessions[0])).status, 404);
    assert.equal((await req(`/transactions/${transactionB.id}`, 'PATCH', { note: 'Taken' }, sessions[0], 'http://localhost:3000')).status, 404);
    assert.equal((await req(`/transactions/${transactionB.id}`, 'DELETE', undefined, sessions[0], 'http://localhost:3000')).status, 404);
    assert.equal((await req(`/categories/${categoryB.id}`, 'PATCH', { name: 'Taken' }, sessions[0], 'http://localhost:3000')).status, 404);
    assert.equal((await req(`/transfers/${transferB.id}`, 'GET', undefined, sessions[0])).status, 404);
    assert.equal((await req(`/transfers/${transferB.id}`, 'PATCH', { amount: '2.00' }, sessions[0], 'http://localhost:3000')).status, 404);
    assert.equal((await req(`/transfers/${transferB.id}`, 'DELETE', undefined, sessions[0], 'http://localhost:3000')).status, 404);
    assert.equal((await req('/monthly-plans/2026/1', 'GET', undefined, sessions[0])).status, 404);
    assert.equal((await req('/monthly-plans/2026/1', 'PUT', { plannedIncome: '900.00', carryOver: '0.00', plannedSaving: '0.00' }, sessions[0], 'http://localhost:3000')).status, 200);
    assert.equal((await req('/monthly-plans/2026/1/allocations', 'PUT', { allocations: [{ categoryId: categoryB.id, plannedAmount: '50.00' }] }, sessions[0], 'http://localhost:3000')).status, 404);
    assert.equal((await req('/analytics/trends?months=3&walletId=' + walletB.id, 'GET', undefined, sessions[0])).status, 404);
    const monthlyReport = await req('/reports/monthly?month=2026-01', 'GET', undefined, sessions[0]);
    assert.equal(monthlyReport.status, 200);
    const reportBody = await monthlyReport.json();
    assert.equal(reportBody.actualExpense, '0.00');
    assert.equal(reportBody.walletBalances.some((wallet: { id: string }) => wallet.id === walletB.id), false);
    assert.equal((await db.wallet.findUnique({ where: { id: walletB.id } }))?.name, 'Other');
    assert.equal((await db.transaction.findUnique({ where: { id: transactionB.id } }))?.deletedAt, null);
    assert.equal((await db.walletTransfer.findUnique({ where: { id: transferB.id } }))?.amount.toFixed(2), '1.00');
    assert.equal((await db.monthlyPlan.findUnique({ where: { userId_year_month: { userId: second.id, year: 2026, month: 1 } } }))?.plannedIncome.toFixed(2), '500.00');

    const cookieResponse = await req('/auth/me', 'GET', undefined, sessions[0]);
    assert.equal(cookieResponse.status, 200);
    assert.equal((await req('/auth/me', 'GET', undefined, sessions[0], 'https://preview-test.vercel.app')).status, 200, 'the deployment-specific Vercel origin is allowed');
    assert.equal((await req('/auth/me', 'GET', undefined, sessions[0], 'https://preview-test.vercel.app')).status, 200, 'the Vercel deployment origin is allowed when explicitly using Vercel client IPs');
    assert.match(cookieResponse.headers.get('cache-control') ?? '', /no-store/);
    assert.match(cookieResponse.headers.get('content-security-policy') ?? '', /default-src 'none'/);
    if (process.env.NODE_ENV === 'production') assert.match(cookieResponse.headers.get('strict-transport-security') ?? '', /max-age=/);
    const cookieHeader = secondLogin.headers.get('set-cookie') ?? '';
    assert.match(cookieHeader, /HttpOnly/i);
    assert.match(cookieHeader, /SameSite=Lax/i);
    if (process.env.NODE_ENV === 'production') assert.match(cookieHeader, /Secure/i);
    assert.equal((await req('/auth/me', 'GET')).status, 401);
    assert.equal((await req('/wallets', 'POST', { name: 'blocked', type: 'cash', initialBalance: '0.00' }, sessions[0], 'https://attacker.invalid')).status, 403);
    assert.equal((await req('/wallets', 'POST', { name: 'missing-origin', type: 'cash', initialBalance: '0.00' }, sessions[0])).status, 403);
    assert.equal((await req('/wallets', 'POST', { name: 'allowed', type: 'cash', initialBalance: '0.00' }, sessions[0], 'http://localhost:3000')).status, 201);
    assert.equal((await req('/auth/logout', 'POST', undefined, sessions[1], 'http://localhost:3000')).status, 204);
    assert.equal((await req('/auth/me', 'GET', undefined, sessions[1])).status, 401);

    const passwordUser = await makeUser('password');
    const passwordTokens = await Promise.all([0, 1].map(async () => {
      const r = await req('/auth/login', 'POST', { username: passwordUser.username, password: 'ValidPass1!' }, undefined, 'http://localhost:3000');
      return r.headers.get('set-cookie')!.split(';')[0];
    }));
    assert.equal((await req('/auth/password', 'PATCH', { currentPassword: 'ValidPass1!', newPassword: 'NewPass2!' }, passwordTokens[0], 'http://localhost:3000')).status, 204);
    for (const cookie of passwordTokens) assert.equal((await req('/auth/me', 'GET', undefined, cookie)).status, 401);
    assert.equal((await req('/auth/login', 'POST', { username: passwordUser.username, password: 'NewPass2!' }, undefined, 'http://localhost:3000')).status, 201);
    const clientIpHeaderUser = await makeUser('clientipheader');
    for (let i = 0; i < 5; i++) {
      assert.equal((await req('/auth/login', 'POST', { username: `unknown-client-${randomUUID()}`, password: 'wrong' }, undefined, 'http://localhost:3000', gatewaySecret, '192.0.2.50', `198.51.100.${i + 1}`)).status, 401, 'gateway-provided client IP is used instead of the API proxy IP');
    }
    assert.equal((await req('/auth/login', 'POST', { username: clientIpHeaderUser.username, password: 'ValidPass1!' }, undefined, 'http://localhost:3000', gatewaySecret, '192.0.2.50', '203.0.113.9')).status, 201, 'separate real client IPs do not share a proxy-IP counter');
    const forwardedIpUser = await makeUser('forwardedip');
    for (let i = 0; i < 5; i++) {
      assert.equal((await req('/auth/login', 'POST', { username: forwardedIpUser.username, password: 'wrong' }, undefined, 'http://localhost:3000', gatewaySecret, `198.51.100.${i + 1}`)).status, 401, 'untrusted X-Forwarded-For values are ignored');
    }
    assert.equal((await req('/auth/login', 'POST', { username: forwardedIpUser.username, password: 'ValidPass1!' }, undefined, 'http://localhost:3000', gatewaySecret, '203.0.113.5')).status, 429, 'changing an untrusted forwarded address cannot bypass the IP limit');
    app.getHttpAdapter().getInstance().set('trust proxy', parseTrustedProxyCidrs('127.0.0.1'));
    const trustedProxyUser = await makeUser('trustedproxy');
    for (let i = 0; i < 5; i++) assert.equal((await req('/auth/login', 'POST', { username: trustedProxyUser.username, password: 'wrong' }, undefined, 'http://localhost:3000', gatewaySecret, '203.0.113.99')).status, 401);
    assert.equal((await req('/auth/login', 'POST', { username: trustedProxyUser.username, password: 'ValidPass1!' }, undefined, 'http://localhost:3000', gatewaySecret, '203.0.113.99')).status, 429, 'a configured proxy address makes the trusted client IP available to the limiter');
    app.getHttpAdapter().getInstance().set('trust proxy', false);
    const pushOwner = await db.pushSubscription.create({ data: { userId: primary.id, endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`, p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) } });
    const notifications = app.get(NotificationsService);
    const validKeys = { p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) };
    await assert.rejects(() => notifications.subscribe(primary.id, { endpoint: `https://attacker.invalid/${randomUUID()}`, keys: validKeys }), (error: any) => error.status === 400, 'unapproved push provider hosts are rejected');
    await assert.rejects(() => notifications.subscribe(primary.id, { endpoint: `http://fcm.googleapis.com/${randomUUID()}`, keys: validKeys }), (error: any) => error.status === 400, 'non-HTTPS push endpoints are rejected');
    await assert.rejects(() => notifications.subscribe(primary.id, { endpoint: pushOwner.endpoint, keys: { p256dh: 'attacker-key', auth: 'attacker-auth' } }), (error: any) => error.status === 400, 'malformed push keys are rejected');
    await assert.rejects(() => notifications.subscribe(second.id, { endpoint: pushOwner.endpoint, keys: validKeys }), (error: any) => error.status === 403);
    const raceEndpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
    const race = await Promise.allSettled([
      notifications.subscribe(primary.id, { endpoint: raceEndpoint, keys: validKeys }),
      notifications.subscribe(second.id, { endpoint: raceEndpoint, keys: { p256dh: 'C'.repeat(87), auth: 'D'.repeat(22) } }),
    ]);
    assert.equal(race.filter(result => result.status === 'fulfilled').length, 1, 'only one account can claim a push endpoint under concurrency');
    assert.equal(race.filter(result => result.status === 'rejected' && (result.reason as any).status === 403).length, 1);
    assert.equal(await db.pushSubscription.count({ where: { endpoint: raceEndpoint } }), 1);
    const cappedPushUser = await makeUser('pushcap');
    for (let i = 0; i < 10; i++) await notifications.subscribe(cappedPushUser.id, { endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`, keys: validKeys });
    await assert.rejects(() => notifications.subscribe(cappedPushUser.id, { endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`, keys: validKeys }), (error: any) => error.status === 429, 'per-account push subscription count is bounded');
    await notifications.unsubscribe(cappedPushUser.id);
    await notifications.unsubscribe(second.id);
    assert.equal((await db.pushSubscription.findUnique({ where: { id: pushOwner.id } }))?.userId, primary.id);
    await notifications.unsubscribe(primary.id);
    assert.equal(await db.pushSubscription.count({ where: { userId: primary.id } }), 0);
    assert.ok(walletA.id && categoryA.id);
    console.log('integration security: PASS');
  } finally {
    await app.close();
    if (oldCors === undefined) delete process.env.CORS_ORIGIN; else process.env.CORS_ORIGIN = oldCors;
    if (oldGateway === undefined) delete process.env.API_GATEWAY_SECRET; else process.env.API_GATEWAY_SECRET = oldGateway;
    if (oldTrustedProxyCidrs === undefined) delete process.env.TRUSTED_PROXY_CIDRS; else process.env.TRUSTED_PROXY_CIDRS = oldTrustedProxyCidrs;
    if (oldTrustVercelClientIp === undefined) delete process.env.BUDGETMAP_TRUST_VERCEL_CLIENT_IP; else process.env.BUDGETMAP_TRUST_VERCEL_CLIENT_IP = oldTrustVercelClientIp;
    if (oldVercelUrl === undefined) delete process.env.VERCEL_URL; else process.env.VERCEL_URL = oldVercelUrl;
    if (oldVercelUrl === undefined) delete process.env.VERCEL_URL; else process.env.VERCEL_URL = oldVercelUrl;
    setEnv('NODE_ENV', oldNodeEnv);
    for (const userId of users) {
      const plans = await db.monthlyPlan.findMany({ where: { userId }, select: { id: true } });
      await db.monthlyBudgetAllocation.deleteMany({ where: { monthlyPlanId: { in: plans.map(plan => plan.id) } } });
      await db.transaction.deleteMany({ where: { userId } });
      await db.walletTransfer.deleteMany({ where: { userId } });
      await db.user.deleteMany({ where: { id: userId } });
    }
    await db.$disconnect();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
