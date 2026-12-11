import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

export function isAllowedOrigin(origin: string | undefined, allowedOrigins: string[]) {
  return Boolean(origin && allowedOrigins.includes(origin));
}

export function parseTrustedProxyCidrs(value = process.env.TRUSTED_PROXY_CIDRS ?? ''): string[] {
  const entries = value.split(',').map(entry => entry.trim()).filter(Boolean);
  for (const entry of entries) {
    const [address, prefix, ...extra] = entry.split('/');
    const version = isIP(address);
    const maxPrefix = version === 4 ? 32 : version === 6 ? 128 : -1;
    if (extra.length || maxPrefix < 0 || (prefix !== undefined && (!/^\d+$/.test(prefix) || Number(prefix) === 0 || Number(prefix) > maxPrefix))) {
      throw new Error('TRUSTED_PROXY_CIDRS must contain only IP addresses or CIDRs');
    }
  }
  return entries;
}

export function resolveTrustedProxyCidrs(value = process.env.TRUSTED_PROXY_CIDRS ?? '', production = process.env.NODE_ENV === 'production'): string[] {
  const entries = parseTrustedProxyCidrs(value);
  if (production && process.env.BUDGETMAP_TRUST_VERCEL_CLIENT_IP !== 'true' && !entries.length) {
    throw new Error('TRUSTED_PROXY_CIDRS must list exact production proxy IP ranges');
  }
  return entries;
}

function matchesSecret(provided: string | undefined, expected: string): boolean {
  if (!provided) return false;
  const actualBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

export function getClientIpForRateLimit(req: Request): string {
  const gatewaySecret = process.env.API_GATEWAY_SECRET;
  if (gatewaySecret) {
    if (!matchesSecret(req.get('x-budgetmap-gateway-key'), gatewaySecret)) throw new ForbiddenException('FORBIDDEN_GATEWAY');
    if (process.env.BUDGETMAP_TRUST_VERCEL_CLIENT_IP === 'true') {
      const clientIp = req.get('x-budgetmap-client-ip');
      if (clientIp && isIP(clientIp)) return clientIp;
      if (process.env.NODE_ENV === 'production') throw new ServiceUnavailableException('CLIENT_IP_UNAVAILABLE');
    }
  }
  return req.ip || 'unknown';
}

export function applySecurityMiddleware(app: INestApplication) {
  const gatewaySecret = process.env.API_GATEWAY_SECRET;
  if (process.env.NODE_ENV === 'production' && (!gatewaySecret || gatewaySecret.length < 32)) {
    throw new Error('API_GATEWAY_SECRET must contain at least 32 characters in production');
  }
  const configuredOrigins = (process.env.CORS_ORIGIN ?? '').split(',').map(origin => origin.trim()).filter(Boolean);
  const vercelOrigin = process.env.BUDGETMAP_TRUST_VERCEL_CLIENT_IP === 'true' && process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined;
  const allowedOrigins = [
    ...configuredOrigins,
    ...(vercelOrigin ? [vercelOrigin] : []),
    ...(process.env.NODE_ENV === 'development' ? ['http://localhost:3000'] : []),
  ];
  const isAllowed = (origin?: string) => isAllowedOrigin(origin, allowedOrigins);

  app.enableCors({
    origin: (origin: string | undefined, callback: (error: Error | null, allowed?: boolean) => void) => callback(null, isAllowed(origin)),
    credentials: true,
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    if (process.env.NODE_ENV === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

    const healthCheck = req.path === '/health' || req.path === '/api/health';
    if (gatewaySecret && !healthCheck && !matchesSecret(req.get('x-budgetmap-gateway-key'), gatewaySecret)) {
      return next(new ForbiddenException('FORBIDDEN_GATEWAY'));
    }

    const stateChanging = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    const hasSessionCookie = Boolean(req.cookies?.budgetmap_session);
    if (stateChanging && hasSessionCookie && !isAllowed(req.headers.origin)) return next(new ForbiddenException('FORBIDDEN_ORIGIN'));
    if (req.headers.origin && !isAllowed(req.headers.origin)) return next(new ForbiddenException('FORBIDDEN_ORIGIN'));
    next();
  });
}
