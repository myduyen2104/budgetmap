import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { config as middlewareConfig, middleware } from '../apps/web/middleware.js';

const vercelConfig = JSON.parse(readFileSync('vercel.json', 'utf8'));

const originalNodeEnv = process.env.NODE_ENV;
const originalGatewaySecret = process.env.API_GATEWAY_SECRET;
const originalTrustVercelClientIp = process.env.BUDGETMAP_TRUST_VERCEL_CLIENT_IP;
const setEnv = (name: string, value: string | undefined) => value === undefined ? Reflect.deleteProperty(process.env, name) : Reflect.set(process.env, name, value);

afterEach(() => {
  setEnv('NODE_ENV', originalNodeEnv);
  if (originalGatewaySecret === undefined) delete process.env.API_GATEWAY_SECRET;
  else process.env.API_GATEWAY_SECRET = originalGatewaySecret;
  setEnv('BUDGETMAP_TRUST_VERCEL_CLIENT_IP', originalTrustVercelClientIp);
});

describe('web API gateway middleware', () => {
  it('uses Node.js runtime so Vercel Services does not emit an unsupported Edge Function', () => {
    expect(middlewareConfig.runtime).toBe('nodejs');
  });

  it('routes unsigned API requests through web middleware before the API service', () => {
    const apiRoutes = vercelConfig.rewrites.filter((route: { source: string }) => route.source === '/api/(.*)');
    expect(apiRoutes).toHaveLength(2);
    expect(apiRoutes[0].has).toEqual([{ type: 'header', key: 'x-budgetmap-gateway-key' }]);
    expect(apiRoutes[0].destination).toEqual({ service: 'api' });
    expect(apiRoutes[1].has).toBeUndefined();
    expect(apiRoutes[1].destination).toEqual({ service: 'web' });
  });

  it('adds the private gateway key to requests forwarded to the API', () => {
    setEnv('NODE_ENV', 'test');
    process.env.API_GATEWAY_SECRET = 'web-middleware-test-secret-with-more-than-32-chars';
    setEnv('BUDGETMAP_TRUST_VERCEL_CLIENT_IP', 'true');
    const response = middleware(new NextRequest('http://localhost/api/auth/login', { headers: {
      'x-vercel-forwarded-for': '203.0.113.42',
      'x-forwarded-for': '198.51.100.99',
      'x-budgetmap-client-ip': '192.0.2.77',
    } }));
    expect(response.headers.get('x-middleware-request-x-budgetmap-gateway-key')).toBe(process.env.API_GATEWAY_SECRET);
    expect(response.headers.get('x-middleware-request-x-budgetmap-client-ip')).toBe('203.0.113.42');
    expect(response.headers.has('content-security-policy')).toBe(false);
  });

  it('fails closed in production when the gateway secret is missing', () => {
    setEnv('NODE_ENV', 'production');
    delete process.env.API_GATEWAY_SECRET;
    const response = middleware(new NextRequest('https://budgetmap.example/api/auth/login'));
    expect(response.status).toBe(503);
  });
});
