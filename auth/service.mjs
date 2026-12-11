import { readArchive } from '../src/lib/archive.mjs';

const DAY = 86400000;
const COOKIE = '__Host-portfolio-session';
const LOGIN_COOKIE = '__Host-portfolio-login';
const API = 'https://api.github.com';
const opaque = value => typeof value === 'string' && /^[\w-]{43,128}$/.test(value);
const random = () => bytes64(crypto.getRandomValues(new Uint8Array(32)));
const bytes64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const digest = async value => bytes64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
class Failure extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const fail = (status, code) => { throw new Failure(status, code); };
const cookies = request => Object.fromEntries((request.headers.get('Cookie') || '').split(';').map(s => s.trim().split('=')).filter(p => p.length === 2));
const cookie = (name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${seconds}`;

export function createHandler(env, store, { fetch: fetcher = globalThis.fetch, now = Date.now } = {}) {
  const refreshes = new Map();
  const site = env.SITE_ORIGIN;
  const base = `/repos/${encodeURIComponent(env.OWNER_LOGIN)}/${encodeURIComponent(env.ARCHIVE_REPO)}`;
  const ready = () => /^https:\/\/[^/]+$/.test(site) && /^[\w.-]+$/.test(env.OWNER_LOGIN) && /^[\w.-]+$/.test(env.ARCHIVE_REPO) &&
    /^\d+$/.test(env.OWNER_ID) && /^\d+$/.test(env.ARCHIVE_ID) && /^[\w.]+$/.test(env.GITHUB_CLIENT_ID || '') && Boolean(env.GITHUB_CLIENT_SECRET);
  const json = (data, status = 200) => Response.json(data, { status });
  const redirect = (location, setCookies = []) => {
    const headers = new Headers({ Location: location });
    setCookies.forEach(value => headers.append('Set-Cookie', value));
    return new Response(null, { status: 302, headers });
  };
  async function boundedText(message, maxBytes, status, code) {
    const reader = message.body?.getReader();
    if (!reader) return '';
    const chunks = []; let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > maxBytes) { await reader.cancel(); fail(status, code); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return new TextDecoder().decode(bytes);
  }
  const requestJSON = async request => {
    if (!(request.headers.get('Content-Type') || '').startsWith('application/json')) fail(415, 'invalid_request');
    const body = await boundedText(request, 4096, 413, 'invalid_request');
    try {
      const value = JSON.parse(body);
      if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'invalid_request');
      return value;
    } catch { fail(400, 'invalid_request'); }
  };
  async function remote(url, options) {
    let response;
    try { response = await fetcher(url, { ...options, redirect: 'manual', signal: AbortSignal.timeout(15000) }); }
    catch { fail(502, 'github_unavailable'); }
    // workerd supports manual redirects without additional compatibility flags.
    // Reject them explicitly so credentials never follow a changed destination.
    if (response.status >= 300 && response.status < 400) fail(502, 'github_unavailable');
    return response;
  }
  async function github(path, access, accept = 'application/vnd.github+json') {
    const response = await remote(API + path, { headers: {
      Authorization: `Bearer ${access}`, Accept: accept,
      'X-GitHub-Api-Version': '2026-03-10', 'User-Agent': 'apanda-portfolio-auth',
    } });
    if (response.status === 401) fail(401, 'session_expired');
    if (response.status === 403 || response.status === 429) fail(503, 'github_limit_or_permission');
    if (response.status === 404) fail(403, 'archive_unavailable');
    if (!response.ok) fail(502, 'github_unavailable');
    const body = await boundedText(response, 2000000, 502, 'archive_too_large');
    if (accept !== 'application/vnd.github+json') return body;
    try { return JSON.parse(body); } catch { fail(502, 'github_unavailable'); }
  }
  async function exchangeToken(values) {
    const response = await remote('https://github.com/login/oauth/access_token', {
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, ...values }),
    });
    let token;
    try { token = JSON.parse(await boundedText(response, 16384, 502, 'github_unavailable')); } catch { fail(502, 'github_unavailable'); }
    if (!response.ok || token.error || typeof token.access_token !== 'string') fail(401, 'authorization_failed');
    if (!Number.isFinite(token.expires_in) || token.expires_in <= 0) fail(401, 'expiring_token_required');
    return { access: token.access_token, refresh: token.refresh_token || null,
      accessExpires: now() + token.expires_in * 1000 };
  }
  async function checkOwner(access) {
    const user = await github('/user', access);
    if (String(user.id) !== env.OWNER_ID) fail(403, 'owner_only');
  }
  async function checkArchive(access) {
    const repo = await github(base, access);
    if (String(repo.id) !== env.ARCHIVE_ID || repo.private !== true || String(repo.owner?.id) !== env.OWNER_ID || repo.full_name?.toLowerCase() !== `${env.OWNER_LOGIN}/${env.ARCHIVE_REPO}`.toLowerCase()) fail(403, 'archive_identity_changed');
    return repo;
  }
  async function accessFor(id, session) {
    if (session.accessExpires > now() + 60000) return session.access;
    if (!refreshes.has(id)) {
      const renewal = (async () => {
        if (!session.refresh) fail(401, 'session_expired');
        const token = await exchangeToken({ grant_type: 'refresh_token', refresh_token: session.refresh });
        await checkOwner(token.access);
        // A logout racing this request must never recreate the removed session.
        if (!await store.get('session:' + id)) fail(401, 'session_expired');
        await store.put('session:' + id, { ...session, ...token }, session.expires);
        return token.access;
      })();
      refreshes.set(id, renewal);
      renewal.finally(() => refreshes.delete(id)).catch(() => {});
    }
    return refreshes.get(id);
  }
  async function authenticated(request) {
    const bearer = request.headers.get('Authorization')?.match(/^Bearer ([\w-]{43})$/)?.[1];
    if (!bearer) fail(401, 'sign_in_required');
    const grant = await store.get('api:' + await digest(bearer));
    const session = grant && await store.get('session:' + grant.session);
    if (!session || session.expires <= now()) fail(401, 'session_expired');
    return { id: grant.session, session, expires: Math.min(session.expires, grant.expires) };
  }
  async function handoff(id, challenge, setCookies = []) {
    const code = random();
    await store.put('handoff:' + await digest(code), { id, challenge }, now() + 60000);
    return redirect(`${site}/auth/#code=${code}`, setCookies);
  }
  async function catalog(access, revision) {
    const repo = await checkArchive(access);
    if (!revision) {
      const commit = await github(`${base}/commits/${encodeURIComponent(repo.default_branch)}`, access);
      revision = commit.sha;
    }
    if (!/^[a-f0-9]{40}$/.test(revision)) fail(400, 'invalid_revision');
    const raw = await github(`${base}/contents/repositories.json?ref=${revision}`, access, 'application/vnd.github.raw+json');
    let projects;
    try { projects = readArchive(JSON.parse(raw), env.OWNER_LOGIN); } catch { fail(502, 'invalid_archive'); }
    return { revision, projects };
  }
  async function route(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/health' && request.method === 'GET') return json({ ready: Boolean(ready()) });
    if (!ready()) fail(503, 'service_not_configured');
    if (request.method === 'OPTIONS') {
      if (request.headers.get('Origin') !== site || !['/auth/exchange', '/api/session', '/api/logout', '/api/catalog', '/api/article'].includes(path)) fail(403, 'origin_denied');
      return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '600' } });
    }
    if (path === '/auth/start' && request.method === 'GET') {
      const challenge = url.searchParams.get('challenge');
      if (!opaque(challenge)) fail(400, 'invalid_request');
      const client = await digest(request.headers.get('CF-Connecting-IP') || 'local');
      const limitKey = 'limit:' + client;
      const limit = await store.get(limitKey) || { count: 0, expires: now() + 600000 };
      if (limit.count >= 20) fail(429, 'try_later');
      await store.put(limitKey, { ...limit, count: limit.count + 1 }, limit.expires);
      const existing = cookies(request)[COOKIE];
      if (opaque(existing)) {
        const id = await digest(existing);
        if (await store.get('session:' + id)) return handoff(id, challenge);
      }
      const state = random(), verifier = random(), nonce = random();
      await store.put('login:' + await digest(state), { verifier, challenge, nonce: await digest(nonce) }, now() + 600000);
      const authorize = new URL('https://github.com/login/oauth/authorize');
      authorize.search = new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, redirect_uri: url.origin + '/auth/callback', state,
        code_challenge: await digest(verifier), code_challenge_method: 'S256', scope: 'offline_access', login: env.OWNER_LOGIN, allow_signup: 'false' }).toString();
      return redirect(authorize.href, [cookie(LOGIN_COOKIE, nonce, 600)]);
    }
    if (path === '/auth/callback' && request.method === 'GET') {
      const state = url.searchParams.get('state'), code = url.searchParams.get('code');
      const nonce = cookies(request)[LOGIN_COOKIE];
      if (!opaque(state) || !opaque(nonce)) fail(400, 'invalid_login_state');
      const key = 'login:' + await digest(state);
      const pending = await store.get(key);
      if (!pending || pending.nonce !== await digest(nonce)) fail(400, 'invalid_login_state');
      if (!await store.take(key)) fail(400, 'invalid_login_state');
      if (url.searchParams.has('error')) return redirect(site + '/auth/#error=cancelled', [cookie(LOGIN_COOKIE, '', 0)]);
      if (!code || code.length > 512) fail(400, 'invalid_login_state');
      const token = await exchangeToken({ code, redirect_uri: url.origin + '/auth/callback', code_verifier: pending.verifier, repository_id: env.ARCHIVE_ID });
      await checkOwner(token.access);
      await checkArchive(token.access);
      const sessionCookie = random(), id = await digest(sessionCookie), expires = now() + 7 * DAY;
      await store.put('session:' + id, { ...token, expires }, expires);
      return handoff(id, pending.challenge, [cookie(COOKIE, sessionCookie, 7 * 86400), cookie(LOGIN_COOKIE, '', 0)]);
    }
    if (request.headers.get('Origin') !== site) fail(403, 'origin_denied');
    if (path === '/auth/exchange' && request.method === 'POST') {
      const { code, verifier } = await requestJSON(request);
      if (!opaque(code) || !opaque(verifier)) fail(400, 'invalid_request');
      const key = 'handoff:' + await digest(code);
      const pending = await store.get(key);
      if (!pending || pending.challenge !== await digest(verifier)) fail(401, 'invalid_handoff');
      if (!await store.take(key)) fail(401, 'invalid_handoff');
      const session = await store.get('session:' + pending.id);
      if (!session) fail(401, 'session_expired');
      const access = random(), expires = Math.min(session.expires, now() + 8 * 3600000);
      await store.put('api:' + await digest(access), { session: pending.id, expires }, expires);
      return json({ access, expires });
    }
    if (!path.startsWith('/api/')) fail(404, 'not_found');
    const { id, session, expires } = await authenticated(request);
    if (path === '/api/logout' && request.method === 'POST') {
      await store.delete('session:' + id);
      return json({ signedOut: true });
    }
    if (request.method !== 'GET') fail(405, 'method_not_allowed');
    let result;
    try {
      const access = await accessFor(id, session);
      if (path === '/api/session') { await checkOwner(access); result = { login: env.OWNER_LOGIN, expires }; }
      else if (path === '/api/catalog') result = await catalog(access);
      else if (path === '/api/article') {
        const repoId = Number(url.searchParams.get('id'));
        const manifest = await catalog(access, url.searchParams.get('revision'));
        const project = manifest.projects.find(p => p.repoId === repoId);
        if (!project) fail(404, 'article_not_found');
        const html = await github(`${base}/contents/${project.article}?ref=${manifest.revision}`, access, 'application/vnd.github.html+json');
        result = { project, revision: manifest.revision, html };
      } else fail(404, 'not_found');
      if (!await store.get('session:' + id)) fail(401, 'session_expired');
      return json(result);
    } catch (error) {
      if (error instanceof Failure && [401, 403].includes(error.status)) await store.delete('session:' + id);
      throw error;
    }
  }
  return async request => {
    let response;
    try { response = await route(request); }
    catch (error) {
      const status = error instanceof Failure ? error.status : 500;
      const code = error instanceof Failure ? error.code : 'service_error';
      if (new URL(request.url).pathname === '/auth/callback') response = redirect(`${site}/auth/#error=${code}`, [cookie(LOGIN_COOKIE, '', 0)]);
      else response = json({ error: code }, status);
    }
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'no-store, private');
    headers.set('Pragma', 'no-cache');
    headers.set('Referrer-Policy', 'no-referrer');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    headers.set('Vary', 'Origin');
    if (request.headers.get('Origin') === site) headers.set('Access-Control-Allow-Origin', site);
    return new Response(response.body, { status: response.status, headers });
  };
}
