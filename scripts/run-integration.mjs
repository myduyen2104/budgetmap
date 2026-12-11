import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

const root = process.cwd();
const database = process.env.DATABASE_TEST_URL ?? 'postgresql://budgetmap:budgetmap@127.0.0.1:5434/budgetmap_test?schema=public';
let databaseUrl;
try { databaseUrl = new URL(database); }
catch { throw new Error('Integration tests require a valid local budgetmap_test database URL.'); }
const loopbackHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);
const port = databaseUrl.port || '5432';
const schema = databaseUrl.searchParams.get('schema');
if (databaseUrl.protocol !== 'postgresql:' || databaseUrl.pathname !== '/budgetmap_test' || !loopbackHosts.has(databaseUrl.hostname) || !['5432', '5434'].includes(port) || (schema && schema !== 'public')) {
  throw new Error('Integration tests require the local isolated budgetmap_test database on port 5432 or 5434.');
}
const env = {...process.env, DATABASE_URL:database, NODE_ENV:'test', API_GATEWAY_SECRET:'budgetmap-integration-test-gateway-secret', TRUSTED_PROXY_CIDRS:''};
const isolatedCwd = mkdtempSync(path.join(tmpdir(), 'budgetmap-integration-'));
function run(args,cwd=root) {
  const result = spawnSync(process.execPath,args,{env,stdio:'inherit',cwd});
  if(result.error) throw result.error;
  if(result.status !== 0) throw new Error(`Integration subprocess failed with exit code ${result.status ?? 1}`);
}
try {
  run([path.join(root,'node_modules/prisma/build/index.js'),'migrate','deploy','--schema',path.join(root,'packages/api/prisma/schema.prisma')],isolatedCwd);
  for(const suite of ['transactions','transfers','idempotency','wallet-summary','monthly-plans','insights','analytics','security','health']) {
    run([path.join(root,'node_modules/tsx/dist/cli.mjs'),path.join(root,`tests/integration/${suite}.integration.ts`)]);
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  rmSync(isolatedCwd,{recursive:true,force:true});
}
