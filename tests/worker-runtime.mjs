/** Real local workerd + SQLite Durable Object; this test never contacts GitHub. */
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const bundle = await build({ entryPoints: ['auth/index.mjs'], bundle: true, write: false, format: 'esm', platform: 'browser', external: ['cloudflare:workers'] });
const mf = new Miniflare(convertV4MiniflareOptions({
  modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-11',
  cf: false,
  bindings: { SITE_ORIGIN: 'https://portfolio.example', OWNER_LOGIN: 'owner', OWNER_ID: '7', ARCHIVE_REPO: 'archive', ARCHIVE_ID: '9', GITHUB_CLIENT_ID: 'Iv1.example', GITHUB_CLIENT_SECRET: 'local-fixture-secret' },
  durableObjects: { AUTH_STORE: { className: 'AuthStore', useSQLite: true } },
  outboundService: () => { throw new Error('This local runtime test must not contact an external service'); },
}));
try {
  const health = await mf.dispatchFetch('https://auth.example/health');
  assert.deepEqual(await health.json(), { ready: true });
  const start = await mf.dispatchFetch('https://auth.example/auth/start?challenge=' + 'x'.repeat(43), { redirect: 'manual' });
  assert.equal(start.status, 302);
  assert.match(start.headers.get('Set-Cookie'), /HttpOnly; Secure; SameSite=Lax/);
  const authorize = new URL(start.headers.get('Location'));
  const state = authorize.searchParams.get('state');
  const cookie = start.headers.get('Set-Cookie').split(';')[0];
  const callback = `https://auth.example/auth/callback?state=${state}&error=access_denied`;
  const cancelled = await mf.dispatchFetch(callback, { redirect: 'manual', headers: { Cookie: cookie } });
  assert.equal(cancelled.headers.get('Location'), 'https://portfolio.example/auth/#error=cancelled');
  const replay = await mf.dispatchFetch(callback, { redirect: 'manual', headers: { Cookie: cookie } });
  assert.match(replay.headers.get('Location'), /error=invalid_login_state/);
  const denied = await mf.dispatchFetch('https://auth.example/api/catalog', { headers: { Origin: 'https://portfolio.example' } });
  assert.equal(denied.status, 401);
  assert.equal(denied.headers.get('Cache-Control'), 'no-store, private');
  console.log('PASS actual workerd entry, SQLite storage, single-use state, secure cookies, cancellation, replay denial and anonymous denial');
} finally { await mf.dispose(); }
