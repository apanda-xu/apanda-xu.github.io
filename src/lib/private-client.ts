import { navigate } from 'astro:transitions/client';
import { readArchive } from './archive.mjs';

export type PrivateProject = ReturnType<typeof readArchive>[number];
const origin = (import.meta.env.PUBLIC_AUTH_ORIGIN || '').replace(/\/$/, '');
export const authConfigured = /^https:\/\/[^/?#]+$/.test(origin) || /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin);
const SESSION = 'portfolio.session';
const PENDING = 'portfolio.login';
const messages: Record<string, string> = {
  owner_only: '此私人档案仅供站点本人访问，请使用正确的 GitHub 账号。',
  archive_unavailable: '无法读取私人档案，请检查 GitHub App 是否已获得档案仓库的读取权限。',
  archive_identity_changed: '档案仓库的身份或可见性发生变化，已停止读取。',
  github_limit_or_permission: 'GitHub 暂时限制了读取，或仓库授权不可用，请稍后重试。',
  github_unavailable: '认证服务暂时无法连接 GitHub，请稍后重试。',
  service_error: '登录服务暂时不可用，请稍后重试。',
  service_not_configured: '私人档案服务尚未启用。',
  cancelled: '已取消 GitHub 登录。',
  session_expired: '登录已失效，请重新使用 GitHub 登录。',
  sign_in_required: '请先使用 GitHub 登录。',
  invalid_login_state: '这次登录已失效，请从主页重新开始。',
  invalid_handoff: '这次登录已失效，请从主页重新开始。',
  authorization_failed: 'GitHub 授权未完成，请重新登录。',
  invalid_archive: '档案格式暂时无法读取，请刷新后重试。',
  try_later: '登录尝试较频繁，请稍后再试。',
};
export const privateState = { signedIn: false, busy: false, projects: [] as PrivateProject[], revision: '', message: '' };
let grant: { access: string; expires: number } | null = null;
let controller = new AbortController();
let epoch = 0;
let expiryTimer: ReturnType<typeof setTimeout>;
const articles = new Map<string, { project: PrivateProject; html: string }>();
let channel: BroadcastChannel | undefined;
try { channel = new BroadcastChannel('portfolio-session'); } catch {}
const changed = () => document.dispatchEvent(new Event('portfolio:change'));
function storeGrant() { try { grant ? sessionStorage.setItem(SESSION, JSON.stringify(grant)) : sessionStorage.removeItem(SESSION); } catch {} }

export function clearPrivate(message = '', preserveStored = false) {
  epoch++;
  controller.abort(); controller = new AbortController();
  clearTimeout(expiryTimer);
  grant = null; articles.clear(); if (!preserveStored) storeGrant();
  Object.assign(privateState, { signedIn: false, busy: false, projects: [], revision: '', message });
  changed();
}
channel?.addEventListener('message', () => clearPrivate('已退出私人视图。'));
function acceptGrant(value: any) {
  if (!/^[\w-]{43}$/.test(value?.access) || !Number.isFinite(value.expires) || value.expires <= Date.now()) throw new Error('登录已失效，请重新登录。');
  grant = { access: value.access, expires: value.expires };
  storeGrant();
  clearTimeout(expiryTimer);
  expiryTimer = setTimeout(() => clearPrivate(messages.session_expired), Math.min(value.expires - Date.now(), 2147483647));
}
async function request(path: string, options: RequestInit = {}, authorized = true) {
  if (!authConfigured) throw new Error(messages.service_not_configured);
  if (authorized && !grant) throw new Error(messages.sign_in_required);
  const current = epoch;
  let response: Response;
  try {
    response = await fetch(origin + path, { ...options, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
      headers: { ...options.headers, ...(authorized ? { Authorization: `Bearer ${grant!.access}` } : {}) } });
  } catch {
    if (current !== epoch) throw new DOMException('Cancelled', 'AbortError');
    throw new Error('暂时无法连接私人档案服务，请稍后重试。');
  }
  let body;
  try { body = await response.json(); } catch { throw new Error('私人档案服务返回了无法读取的内容。'); }
  if (current !== epoch) throw new DOMException('Cancelled', 'AbortError');
  if (!response.ok) {
    const message = messages[body.error] || '私人档案暂时无法读取，请稍后重试。';
    if (authorized && [401, 403].includes(response.status)) clearPrivate(message);
    throw new Error(message);
  }
  return body;
}
export async function refreshPrivate() {
  if (!grant || privateState.busy) return;
  const current = epoch;
  privateState.busy = true; privateState.message = ''; changed();
  try {
    await request('/api/session');
    const result = await request('/api/catalog');
    const projects = readArchive({ schemaVersion: 1, owner: 'apanda-xu', repositories: result.projects }, 'apanda-xu');
    if (!/^[a-f0-9]{40}$/.test(result.revision)) throw new Error(messages.invalid_archive);
    if (current !== epoch) return;
    articles.clear();
    Object.assign(privateState, { signedIn: true, projects, revision: result.revision });
  } catch (error) {
    if (current === epoch) privateState.message = error instanceof Error ? error.message : '读取失败，请重试。';
  } finally {
    if (current === epoch) { privateState.busy = false; changed(); }
  }
}
export async function privateArticle(id: number) {
  if (!privateState.signedIn || !privateState.projects.some(p => p.repoId === id)) throw new Error('文章不存在或需要重新登录。');
  const key = `${privateState.revision}:${id}`;
  if (articles.has(key)) return articles.get(key)!;
  const result = await request(`/api/article?id=${id}&revision=${privateState.revision}`);
  if (result.revision !== privateState.revision || result.project?.repoId !== id || typeof result.html !== 'string') throw new Error('文章版本发生变化，请刷新档案后重试。');
  const article = { project: privateState.projects.find(p => p.repoId === id)!, html: result.html };
  articles.set(key, article);
  return article;
}
const bytes64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export async function signIn() {
  if (!authConfigured) { privateState.message = messages.service_not_configured; changed(); return; }
  const verifier = bytes64(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = bytes64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const returnTo = location.pathname === '/auth/' ? '/projects/' : location.pathname + location.search + location.hash;
  try { sessionStorage.setItem(PENDING, JSON.stringify({ verifier, returnTo, created: Date.now() })); }
  catch { privateState.message = '浏览器限制了会话存储，请允许本站的会话存储后登录。'; changed(); return; }
  location.assign(`${origin}/auth/start?challenge=${challenge}`);
}
export async function signOut() {
  const access = grant?.access;
  clearPrivate('已退出私人视图。'); channel?.postMessage('logout');
  if (!access || !authConfigured) return;
  try {
    const result = await fetch(origin + '/api/logout', { method: 'POST', headers: { Authorization: `Bearer ${access}` },
      credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
    if (!result.ok && result.status !== 401) throw new Error();
  } catch { privateState.message = '本机已退出；服务暂未确认退出，再次登录可能沿用已有会话。'; changed(); }
}
export async function initializePrivate() {
  if (location.pathname === '/auth/') {
    const params = new URLSearchParams(location.hash.slice(1));
    history.replaceState(history.state, '', '/auth/');
    let pending;
    try { pending = JSON.parse(sessionStorage.getItem(PENDING) || 'null'); sessionStorage.removeItem(PENDING); } catch {}
    if (params.has('error')) { clearPrivate(messages[params.get('error')!] || 'GitHub 登录未完成，请重试。'); return; }
    if (!params.get('code') || !pending || Date.now() - pending.created > 600000) { clearPrivate(messages.invalid_login_state); return; }
    privateState.busy = true; changed();
    try {
      const result = await request('/auth/exchange', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: params.get('code'), verifier: pending.verifier }) }, false);
      acceptGrant(result); privateState.busy = false;
      await refreshPrivate();
      if (privateState.signedIn) {
        const target = new URL(pending.returnTo, location.origin);
        await navigate(target.origin === location.origin && target.pathname !== '/auth/' ? target.href : '/projects/', { history: 'replace' });
      }
    } catch (error) { clearPrivate(error instanceof Error ? error.message : '登录未完成，请重试。'); }
    finally { privateState.busy = false; changed(); }
    return;
  }
  if (grant || !authConfigured) return;
  try {
    const stored = sessionStorage.getItem(SESSION);
    if (stored) { acceptGrant(JSON.parse(stored)); await refreshPrivate(); }
  } catch { clearPrivate(); }
}
document.addEventListener('visibilitychange', () => { if (grant && grant.expires <= Date.now()) clearPrivate(messages.session_expired); });
// Prevent an old browser back/forward snapshot from restoring private DOM after logout.
window.addEventListener('pagehide', () => clearPrivate('', true));
window.addEventListener('pageshow', event => { if (event.persisted) void initializePrivate(); });
