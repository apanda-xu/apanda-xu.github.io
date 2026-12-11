import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../auth/service.mjs';
import { readArchive } from '../src/lib/archive.mjs';

const site = 'https://portfolio.example';
const service = 'https://auth.example';
const digest = async value => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))).toString('base64url');
const random = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
const project = { repo: 'owner/example-project', repoId: 101, title: 'Example private article', summary: 'Private fixture, never a real project.', category: 'Example', branch: 'main', sourceSha: 'a'.repeat(40), sourceDate: '2026-12-01', reviewed: '2026-12-11', article: 'projects/example.md', visibility: 'private' };
const manifest = () => ({ schemaVersion: 1, owner: 'owner', repositories: [structuredClone(project)] });

function fixture() {
  let time = Date.now();
  const records = new Map(), calls = [];
  const knobs = { user: 7, repo: 9, private: true, fail: false, refreshWait: null, refreshCount: 0, manifest: manifest() };
  const store = {
    async get(key) { const row = records.get(key); return row && row.expires > time ? structuredClone(row.value) : null; },
    async put(key, value, expires) {
      if (key.startsWith('session:') && knobs.beforeSessionWrite) await knobs.beforeSessionWrite(key);
      records.set(key, { value: structuredClone(value), expires });
    },
    async replace(key, value) {
      if (knobs.beforeSessionWrite) await knobs.beforeSessionWrite(key);
      const row = records.get(key);
      if (!row || row.expires <= time) return false;
      row.value = structuredClone(value); return true;
    },
    async take(key) { const row = records.get(key); records.delete(key); return row && row.expires > time ? structuredClone(row.value) : null; },
    async delete(key) { records.delete(key); },
  };
  const env = { SITE_ORIGIN: site, OWNER_LOGIN: 'owner', OWNER_ID: '7', ARCHIVE_REPO: 'archive', ARCHIVE_ID: '9', GITHUB_CLIENT_ID: 'Iv1.example', GITHUB_CLIENT_SECRET: 'test-server-secret' };
  const upstream = async (input, options) => {
    const url = new URL(input); calls.push({ url: url.href, options });
    if (knobs.fail) return new Response('Do not expose this upstream message or test-server-secret', { status: 500 });
    if (url.hostname === 'github.com') {
      assert.equal(options.redirect, 'manual');
      const body = new URLSearchParams(options.body);
      assert.equal(body.get('client_secret'), env.GITHUB_CLIENT_SECRET);
      if (body.get('grant_type') === 'refresh_token') {
        knobs.refreshCount++; if (knobs.refreshWait) await knobs.refreshWait;
      } else {
        assert.equal(body.get('repository_id'), '9');
        assert.equal(await digest(body.get('code_verifier')), fixtureFlow.challenge);
      }
      return Response.json({ access_token: 'github-access-not-for-browser', refresh_token: 'github-refresh-not-for-browser', expires_in: 28800 });
    }
    assert.equal(options.headers.Authorization, 'Bearer github-access-not-for-browser');
    if (url.pathname === '/user') return Response.json({ id: knobs.user });
    if (url.pathname === '/repos/owner/archive') return Response.json({ id: knobs.repo, private: knobs.private, owner: { id: 7 }, full_name: 'owner/archive', default_branch: 'main' });
    if (url.pathname.endsWith('/commits/main')) return Response.json({ sha: 'b'.repeat(40) });
    if (url.pathname.endsWith('/contents/repositories.json')) return new Response(JSON.stringify(knobs.manifest));
    if (url.pathname.endsWith('/contents/projects/example.md')) return new Response('<h1>Example</h1><h2>Work</h2><p>Private body.</p>');
    throw new Error('Unexpected upstream route ' + url.pathname);
  };
  const handle = createHandler(env, store, { now: () => time, fetch: upstream });
  const fixtureFlow = {};
  const request = (path, { method = 'GET', token, origin = site, cookie, body } = {}) => handle(new Request(service + path, {
    method, headers: { ...(origin ? { Origin: origin } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
  }));
  async function begin() {
    const verifier = random();
    const start = await request('/auth/start?challenge=' + await digest(verifier), { origin: null });
    assert.equal(start.status, 302);
    const authorize = new URL(start.headers.get('Location'));
    fixtureFlow.challenge = authorize.searchParams.get('code_challenge');
    assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(authorize.searchParams.get('scope'), 'offline_access');
    return { verifier, callback: '/auth/callback?code=example-code&state=' + authorize.searchParams.get('state'), cookie: start.headers.get('Set-Cookie').split(';')[0] };
  }
  async function login() {
    const pending = await begin();
    const callback = await request(pending.callback, { origin: null, cookie: pending.cookie });
    const code = new URL(callback.headers.get('Location')).hash.slice('#code='.length);
    const response = await request('/auth/exchange', { method: 'POST', body: { code, verifier: pending.verifier } });
    assert.equal(response.status, 200);
    const grant = await response.json();
    assert.ok(!JSON.stringify(grant).includes('github-'));
    return { ...pending, callbackResponse: callback, code, token: grant.access, grant };
  }
  return { request, begin, login, calls, knobs, records, store, advance: ms => { time += ms; } };
}

test('anonymous and foreign origins cannot read private content', async () => {
  const f = fixture();
  assert.equal((await f.request('/api/catalog')).status, 401);
  const denied = await f.request('/api/catalog', { origin: 'https://untrusted.example' });
  assert.equal(denied.status, 403); assert.equal(denied.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal((await f.request('/api/catalog', { method: 'OPTIONS', origin: 'https://untrusted.example' })).status, 403);
  assert.equal(f.calls.length, 0);
});
test('login checks state cookie and owner, and never gives GitHub tokens to the browser', async () => {
  const f = fixture(), begin = await f.begin();
  const missing = await f.request(begin.callback, { origin: null });
  assert.match(missing.headers.get('Location'), /error=invalid_login_state/); assert.equal(f.calls.length, 0);
  f.knobs.user = 8;
  const wrong = await f.request(begin.callback, { origin: null, cookie: begin.cookie });
  assert.match(wrong.headers.get('Location'), /error=owner_only/);
  assert.equal([...f.records.keys()].some(k => k.startsWith('session:')), false);
  assert.equal(f.calls.some(call => call.url.endsWith('/repos/owner/archive')), false);
  assert.ok(!wrong.headers.get('Location').includes('github-access'));
});
test('authorization callback and browser handoff are single-use and verifier bound', async () => {
  const f = fixture(), auth = await f.login();
  const replay = await f.request(auth.callback, { origin: null, cookie: auth.cookie });
  assert.match(replay.headers.get('Location'), /error=invalid_login_state/);
  assert.equal((await f.request('/auth/exchange', { method: 'POST', body: { code: auth.code, verifier: auth.verifier } })).status, 401);
  const pending = await f.begin();
  const callback = await f.request(pending.callback, { origin: null, cookie: pending.cookie });
  const code = new URL(callback.headers.get('Location')).hash.slice('#code='.length);
  assert.equal((await f.request('/auth/exchange', { method: 'POST', body: { code, verifier: random() } })).status, 401);
  assert.equal((await f.request('/auth/exchange', { method: 'POST', body: { code, verifier: pending.verifier } })).status, 200);
});
test('authorized catalog and article use one archive revision with no arbitrary file access', async () => {
  const f = fixture(), { token } = await f.login();
  const response = await f.request('/api/catalog', { token });
  assert.equal(response.status, 200); assert.equal(response.headers.get('Cache-Control'), 'no-store, private');
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), site);
  const catalog = await response.json(); assert.equal(catalog.projects.length, 1);
  const article = await f.request(`/api/article?id=101&revision=${catalog.revision}`, { token });
  assert.equal(article.status, 200); assert.match((await article.json()).html, /Private body/);
  const denied = await f.request(`/api/article?id=102&revision=${catalog.revision}&path=notes/secret.md`, { token });
  assert.equal(denied.status, 404); assert.equal(f.calls.some(call => call.url.includes('/notes/')), false);
  const htmlCall = f.calls.find(call => call.url.includes('/contents/projects/'));
  assert.equal(new URL(htmlCall.url).searchParams.get('ref'), catalog.revision);
});
test('archive identity or visibility changes revoke the session', async () => {
  for (const change of [{ repo: 10 }, { private: false }]) {
    const f = fixture(), { token } = await f.login(); Object.assign(f.knobs, change);
    assert.equal((await f.request('/api/catalog', { token })).status, 403);
    assert.equal((await f.request('/api/session', { token })).status, 401);
  }
});
test('logout revokes all grants sharing the session immediately', async () => {
  const f = fixture(), { token } = await f.login();
  assert.equal((await f.request('/api/logout', { method: 'POST', token })).status, 200);
  assert.equal((await f.request('/api/catalog', { token })).status, 401);
  assert.equal((await f.request('/api/session', { token })).status, 401);
});
test('concurrent requests share a refresh and logout cannot be undone by its completion', async () => {
  const f = fixture(), { token } = await f.login();
  f.advance(8 * 3600000 - 30000);
  let release;
  f.knobs.refreshWait = new Promise(resolve => { release = resolve; });
  const first = f.request('/api/session', { token }), second = f.request('/api/catalog', { token });
  const deadline = Date.now() + 2000;
  while (!f.knobs.refreshCount && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 1));
  assert.equal(f.knobs.refreshCount, 1, 'refresh started within deadline');
  await f.request('/api/logout', { method: 'POST', token }); release();
  assert.equal((await first).status, 401); assert.equal((await second).status, 401);
  assert.equal(f.knobs.refreshCount, 1);
  assert.equal([...f.records.keys()].some(key => key.startsWith('session:')), false);
});
test('upstream failures expose no secret or upstream body and do not fabricate private content', async () => {
  const f = fixture(), { token } = await f.login(); f.knobs.fail = true;
  const response = await f.request('/api/catalog', { token });
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: 'github_unavailable' });
});

test('logout at the refresh storage boundary cannot recreate a session', async () => {
  const f = fixture(), { token } = await f.login();
  f.advance(8 * 3600000 - 30000);
  f.knobs.beforeSessionWrite = key => { f.records.delete(key); };
  assert.equal((await f.request('/api/session', { token })).status, 401);
  assert.equal([...f.records.keys()].some(key => key.startsWith('session:')), false);
});
test('expired API grants fail closed and cancelled OAuth returns to a fixed site', async () => {
  const f = fixture(), { token } = await f.login(); f.advance(8 * 3600000 + 1);
  assert.equal((await f.request('/api/catalog', { token })).status, 401);
  const begin = await f.begin();
  const cancelled = await f.request(begin.callback + '&error=access_denied&redirect=https://untrusted.example', { cookie: begin.cookie, origin: null });
  assert.equal(cancelled.headers.get('Location'), site + '/auth/#error=cancelled');
});
test('private manifest rejects paths, duplicate identities and cross-owner records', () => {
  assert.equal(readArchive(manifest(), 'owner').length, 1);
  for (const patch of [{ article: '../notes/secret.md' }, { article: 'projects/../secret.md' }, { repo: 'someone/else' }, { sourceSha: 'main' }]) {
    const value = manifest(); Object.assign(value.repositories[0], patch); assert.throws(() => readArchive(value, 'owner'));
  }
  const duplicate = manifest(); duplicate.repositories.push(structuredClone(project)); assert.throws(() => readArchive(duplicate, 'owner'));
});
test('unauthenticated exchange rejects oversized bodies without calling GitHub', async () => {
  const f = fixture();
  const response = await f.request('/auth/exchange', { method: 'POST', body: { code: 'x'.repeat(5000) } });
  assert.equal(response.status, 413); assert.equal(f.calls.length, 0);
});
