/** Real local workerd + SQLite Durable Object; this test never contacts GitHub. */
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const bundle = await build({ entryPoints: ['auth/index.mjs'], bundle: true, write: false, format: 'esm', platform: 'browser', external: ['cloudflare:workers'] });
const upstreamCalls = [];
let expectedChallenge, redirectUpstream = false, refreshCount = 0;
const digest = async value => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))).toString('base64url');
const project = { repo: 'owner/example-project', repoId: 101, title: 'Example', summary: 'Synthetic runtime fixture.', category: 'Example', branch: 'main', sourceSha: 'a'.repeat(40), sourceDate: '2026-12-01', reviewed: '2026-12-11', article: 'projects/example.md', visibility: 'private' };
const mf = new Miniflare(convertV4MiniflareOptions({
  modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-11',
  cf: false,
  bindings: { SITE_ORIGIN: 'https://portfolio.example', OWNER_LOGIN: 'owner', OWNER_ID: '7', ARCHIVE_REPO: 'archive', ARCHIVE_ID: '9', GITHUB_CLIENT_ID: 'Iv1.example', GITHUB_CLIENT_SECRET: 'local-fixture-secret' },
  durableObjects: { AUTH_STORE: { className: 'AuthStore', useSQLite: true } },
  // Exercise workerd's actual fetch implementation; only the destination is local.
  outboundService: async request => {
    const url = new URL(request.url);
    upstreamCalls.push(url.origin + url.pathname);
    if (url.origin === 'https://github.com' && url.pathname === '/login/oauth/access_token') {
      if (redirectUpstream) return new Response(null, { status: 302, headers: { Location: 'https://untrusted.example/collect' } });
      const body = new URLSearchParams(await request.text());
      assert.equal(body.get('client_secret'), 'local-fixture-secret');
      if (body.get('grant_type') === 'refresh_token') {
        refreshCount++;
        assert.equal(body.get('refresh_token'), 'runtime-fixture-refresh');
        return Response.json({ access_token: 'runtime-fixture-access', refresh_token: 'runtime-fixture-refreshed', expires_in: 28800 });
      }
      assert.equal(body.get('repository_id'), '9');
      assert.equal(await digest(body.get('code_verifier')), expectedChallenge);
      return Response.json({ access_token: 'runtime-fixture-access', refresh_token: 'runtime-fixture-refresh', expires_in: 30 });
    }
    assert.equal(url.origin, 'https://api.github.com');
    assert.equal(request.headers.get('Authorization'), 'Bearer runtime-fixture-access');
    if (url.pathname === '/user') return Response.json({ id: 7 });
    if (url.pathname === '/repos/owner/archive') return Response.json({ id: 9, private: true, owner: { id: 7 }, full_name: 'owner/archive', default_branch: 'main' });
    if (url.pathname === '/repos/owner/archive/commits/main') return Response.json({ sha: 'b'.repeat(40) });
    if (url.pathname === '/repos/owner/archive/contents/repositories.json') return Response.json({ schemaVersion: 1, owner: 'owner', repositories: [project] });
    if (url.pathname === '/repos/owner/archive/contents/projects/example.md') return new Response('<h1>Example</h1><p>Runtime fixture article.</p>');
    throw new Error('Unexpected local fixture route');
  },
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
  const verifier = 'v'.repeat(43);
  const login = await mf.dispatchFetch('https://auth.example/auth/start?challenge=' + await digest(verifier), { redirect: 'manual' });
  const loginUrl = new URL(login.headers.get('Location'));
  expectedChallenge = loginUrl.searchParams.get('code_challenge');
  const authorized = await mf.dispatchFetch('https://auth.example/auth/callback?code=runtime-code&state=' + loginUrl.searchParams.get('state'), {
    redirect: 'manual', headers: { Cookie: login.headers.get('Set-Cookie').split(';')[0] },
  });
  assert.match(authorized.headers.get('Location'), /#code=/, 'Runtime token exchange failed; dispatched upstream requests: ' + upstreamCalls.length);
  const handoff = new URLSearchParams(new URL(authorized.headers.get('Location')).hash.slice(1)).get('code');
  const exchange = await mf.dispatchFetch('https://auth.example/auth/exchange', { method: 'POST', headers: { Origin: 'https://portfolio.example', 'Content-Type': 'application/json' }, body: JSON.stringify({ code: handoff, verifier }) });
  assert.equal(exchange.status, 200);
  const grant = await exchange.json();
  const headers = { Origin: 'https://portfolio.example', Authorization: 'Bearer ' + grant.access };
  const catalog = await mf.dispatchFetch('https://auth.example/api/catalog', { headers });
  assert.equal(catalog.status, 200);
  const manifest = await catalog.json();
  assert.equal(manifest.projects.length, 1);
  assert.equal(refreshCount, 1, 'The real SQLite store refreshed the existing session');
  const article = await mf.dispatchFetch('https://auth.example/api/article?id=101&revision=' + manifest.revision, { headers });
  assert.equal(article.status, 200);
  assert.match((await article.json()).html, /Runtime fixture article/);
  assert.equal((await mf.dispatchFetch('https://auth.example/api/logout', { method: 'POST', headers })).status, 200);
  assert.equal((await mf.dispatchFetch('https://auth.example/api/catalog', { headers })).status, 401);
  console.log('PASS actual workerd outbound fetch, OAuth exchange, owner/archive checks, private reads and logout revocation');
  redirectUpstream = true;
  const redirectedLogin = await mf.dispatchFetch('https://auth.example/auth/start?challenge=' + await digest(verifier), { redirect: 'manual' });
  const redirectedState = new URL(redirectedLogin.headers.get('Location')).searchParams.get('state');
  const rejectedRedirect = await mf.dispatchFetch('https://auth.example/auth/callback?code=redirect-code&state=' + redirectedState, {
    redirect: 'manual', headers: { Cookie: redirectedLogin.headers.get('Set-Cookie').split(';')[0] },
  });
  assert.equal(rejectedRedirect.headers.get('Location'), 'https://portfolio.example/auth/#error=github_unavailable');
  assert.equal(upstreamCalls.some(url => new URL(url).hostname === 'untrusted.example'), false);
  console.log('PASS actual workerd rejects upstream redirects without forwarding credentials');
} finally { await mf.dispose(); }
