/** Browser contract tests: synthetic private data and a simulated auth transport, no real credentials. */
import assert from 'node:assert/strict';
import { writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { browserHarness, delay, until } from './helpers/browser.mjs';

const AUTH = 'https://auth.portfolio.invalid';
const page = await readFile('dist/index.html', 'utf8');
assert.ok(page.includes(AUTH), 'Build with PUBLIC_AUTH_ORIGIN=https://auth.portfolio.invalid before running this test.');
const browser = await browserHarness({ evidence: resolve(process.env.BROWSER_EVIDENCE || 'test-results/owner') });
const { origin, call, on, evaluate, goto, capture } = browser;
const checks = [], errors = [], requests = [], csp = [];
const mark = name => { checks.push(name); console.log('PASS ' + name); };
const project = { repo: 'apanda-xu/private-example-alpha', repoId: 9101, title: '私有演示甲 · 仅用于验证', summary: '此为合成测试内容，用于验证权限、页面和退出流程。', category: '测试分类', branch: 'main', sourceSha: 'a'.repeat(40), sourceDate: '2026-12-01', reviewed: '2026-12-11', article: 'projects/private-example-alpha.md', visibility: 'private' };
const projects = [project, { ...project, repo: 'apanda-xu/private-example-beta', repoId: 9102, title: '私有演示乙 · 长标题与移动端阅读验证', article: 'projects/private-example-beta.md' }];
const revision = 'b'.repeat(40), access = 'x'.repeat(43), code = 'c'.repeat(43);
const html = `<h1>Private example</h1><p>${project.summary}</p><h2>工作背景</h2><p>私有正文验证标记：synthetic-private-body。</p><h2>实现细节</h2><ul><li>Markdown 列表与 <code>inline_code</code>。</li></ul><table><thead><tr><th>项目</th><th>状态</th></tr></thead><tbody><tr><td>文章阅读</td><td>验证中</td></tr></tbody></table><pre><code>${'long_code_'.repeat(50)}</code></pre><h2>参考资料</h2><p><a href="https://github.com/apanda-xu/private-example-alpha">源码</a> · <a href="private-example-beta.md">下一篇</a></p><img src="https://tracker.invalid/pixel"><script>window.unsafeExecuted=true</script><a href="javascript:window.unsafeExecuted=true" onclick="window.unsafeExecuted=true">不可信链接</a><form><input name="location"></form><iframe src="https://tracker.invalid/frame"></iframe>`;
let active = false, challenge = '', expired = false, deny = false, offline = false, slow = false;
const pendingArticles = [];
on('Runtime.exceptionThrown', event => errors.push(event.exceptionDetails.exception?.description || event.exceptionDetails.text));
on('Log.entryAdded', event => { if (/content security policy|violates.*directive/i.test(event.entry.text)) csp.push(event.entry.text); });
on('Network.requestWillBeSent', event => requests.push(event.request.url));
on('Fetch.requestPaused', event => {
  void (async () => {
    const url = new URL(event.request.url);
    if (url.origin !== AUTH) { await call('Fetch.continueRequest', { requestId: event.requestId }); return; }
    const headers = [{ name: 'Access-Control-Allow-Origin', value: origin }, { name: 'Access-Control-Allow-Headers', value: 'Authorization, Content-Type' }, { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' }, { name: 'Cache-Control', value: 'no-store' }, { name: 'Content-Type', value: 'application/json' }];
    const reply = (body, status = 200, extra = []) => call('Fetch.fulfillRequest', { requestId: event.requestId, responseCode: status, responseHeaders: [...headers, ...extra], body: status === 204 ? '' : Buffer.from(JSON.stringify(body)).toString('base64') });
    if (event.request.method === 'OPTIONS') { await reply(null, 204); return; }
    if (url.pathname === '/auth/start') {
      challenge = url.searchParams.get('challenge'); await reply(null, 302, [{ name: 'Location', value: origin + '/auth/#code=' + code }]); return;
    }
    if (url.pathname === '/auth/exchange') {
      const body = JSON.parse(event.request.postData);
      assert.equal(body.code, code); assert.equal(createHash('sha256').update(body.verifier).digest('base64url'), challenge);
      active = true; await reply({ access, expires: Date.now() + (expired ? 1400 : 3600000) }); return;
    }
    if (offline) { await call('Fetch.failRequest', { requestId: event.requestId, errorReason: 'ConnectionFailed' }); return; }
    if (!active || event.request.headers.Authorization !== 'Bearer ' + access) { await reply({ error: 'session_expired' }, 401); return; }
    if (url.pathname === '/api/logout') { active = false; await reply({ signedOut: true }); return; }
    if (deny) { active = false; await reply({ error: 'archive_identity_changed' }, 403); return; }
    if (url.pathname === '/api/session') { await reply({ login: 'apanda-xu', expires: Date.now() + 3600000 }); return; }
    if (url.pathname === '/api/catalog') { await reply({ revision, projects }); return; }
    if (url.pathname === '/api/article') {
      const selected = projects.find(p => String(p.repoId) === url.searchParams.get('id'));
      const send = () => reply({ revision, project: selected, html });
      if (slow) pendingArticles.push(send); else await send(); return;
    }
    await reply({ error: 'not_found' }, 404);
  })().catch(error => { if (!/Invalid InterceptionId|Invalid interception|No resource with given identifier|interception.*not found/i.test(error.message)) errors.push(error.stack); });
});
await call('Fetch.enable', { patterns: [{ urlPattern: AUTH + '/*' }] });
const privateCount = () => evaluate("document.querySelectorAll('[data-private-project]').length");
const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
const signedIn = () => evaluate("Boolean(document.querySelector('[data-owner-open]')?.hasAttribute('data-signed-in'))");
async function login() {
  await click('[data-owner-open]'); await click('#owner-dialog [data-owner-login]');
  await until(signedIn, 'owner signed in');
  await until(() => evaluate("location.pathname !== '/auth/'"), 'return from login'); await delay(100);
}
try {
  await goto('/projects/');
  assert.equal(await privateCount(), 0); assert.equal(requests.some(url => url.startsWith(AUTH)), false);
  assert.equal(await evaluate("document.body.textContent.includes('私有演示')"), false);
  await click('[data-owner-open]'); await capture('login-dialog');
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  assert.equal(await evaluate("document.querySelector('#owner-dialog').open"), false);
  mark('Anonymous public pages make no auth request; login dialog supports Escape');
  await login();
  assert.equal(await privateCount(), 2);
  assert.equal(await evaluate("document.querySelectorAll('[data-project]').length"), 8);
  assert.equal(await evaluate("sessionStorage.getItem('portfolio.login')"), null);
  const saved = await evaluate('JSON.stringify({...sessionStorage})');
  assert.ok(!saved.includes('私有演示') && !saved.includes('github-access') && !saved.includes('verifier'));
  await capture('owner-catalog'); mark('Redirect login with PKCE handoff merges private projects; no GitHub token or article is stored');
  await click('[data-visibility=private]');
  assert.equal(await evaluate("document.querySelectorAll('[data-project]:not([hidden])').length"), 2);
  await evaluate("document.querySelector('#project-search').value='私有演示甲';document.querySelector('#project-search').dispatchEvent(new Event('input'))");
  assert.equal(await evaluate("document.querySelectorAll('[data-project]:not([hidden])').length"), 1);
  assert.equal(await evaluate('location.search'), ''); mark('Unified private search and visibility filters never write private search text to URLs');
  await click('[data-private-project]:not([hidden]) h3 a');
  await until(() => evaluate("location.pathname === '/private/' && !document.querySelector('[data-reader-content]').hidden"), 'private article');
  assert.equal(await evaluate("document.querySelectorAll('[data-reader-content] h2').length"), 3);
  assert.equal(await evaluate("document.querySelector('[data-reader-content]').querySelectorAll('script,img,iframe,form,[onclick],[style]').length"), 0);
  assert.equal(await evaluate("document.querySelector('[data-reader-content] a[href^=\"javascript:\"]')"), null);
  assert.equal(await evaluate('Boolean(window.unsafeExecuted)'), false);
  await capture('owner-article');
  await click('.private-toc-button');
  assert.equal(await evaluate("document.activeElement.id"), 'private-section-0');
  assert.equal(await evaluate('location.hash'), '#9101');
  assert.equal(await evaluate("document.querySelectorAll('[data-toc-target][aria-current=location]').length"), 1);
  mark('Private article rendering, TOC keyboard focus, hostile HTML removal and no tracking resources');
  await click('[data-reader-content] a[href="/private/#9102"]');
  await until(() => evaluate("document.querySelector('[data-reader-content] h1')?.textContent.includes('私有演示乙')"), 'second article');
  await evaluate('history.back()');
  await until(() => evaluate("document.querySelector('[data-reader-content] h1')?.textContent.includes('私有演示甲')"), 'previous private article');
  await evaluate('history.forward()');
  await until(() => evaluate("document.querySelector('[data-reader-content] h1')?.textContent.includes('私有演示乙')"), 'next private article');
  await click('.breadcrumb a');
  await until(() => evaluate("location.pathname === '/projects/' && document.querySelectorAll('[data-private-project]').length === 2"), 'catalog return');
  await click('.site-header nav a[href="/"]');
  await until(() => evaluate("location.pathname === '/' && document.querySelectorAll('[data-private-project]').length === 2"), 'private home');
  assert.equal(await evaluate("document.querySelector('[data-public-count]').textContent"), '8');
  await click('.site-header nav a[href="/projects/"]');
  await until(() => evaluate("location.pathname === '/projects/' && document.querySelectorAll('[data-private-project]').length === 2"), 'catalog navigation');
  await goto('/projects/'); await until(() => privateCount().then(count => count === 2), 'reload session');
  mark('Client navigation, same-page article links, homepage and full reload preserve the scoped session');
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await capture('owner-mobile-catalog');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), true);
  await click('[data-private-project] h3 a');
  await until(() => evaluate("document.querySelector('[data-reader-content] h1')"), 'mobile article');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), true);
  assert.equal(await evaluate("document.querySelector('[data-article-toc]').open"), false);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.prose pre')).overflowX"), 'auto');
  await evaluate("const select=document.querySelector('#theme-mode');select.value='dark';select.dispatchEvent(new Event('change',{bubbles:true}))");
  await capture('owner-mobile-article-dark'); mark('Mobile private catalog and article fit the viewport and use the existing dark theme');
  await click('.article-toc summary'); await click('.private-toc-button');
  assert.equal(await evaluate("document.querySelector('[data-article-toc]').open"), false);
  assert.equal(await evaluate('document.activeElement.id'), 'private-section-0');
  assert.equal(await evaluate('location.hash'), '#9101');
  await click('.source-note summary');
  assert.equal(await evaluate("document.querySelector('.source-note').open"), true);
  mark('Mobile private outline collapses and focuses a heading without replacing the article ID; provenance remains accessible');
  await click('[data-owner-open]'); await click('[data-owner-logout]');
  assert.equal(await privateCount(), 0); assert.equal(await signedIn(), false);
  assert.equal(await evaluate("document.querySelector('[data-reader-content]').textContent"), '');
  assert.equal(await evaluate("sessionStorage.getItem('portfolio.session')"), null);
  assert.equal(await evaluate("document.body.textContent.includes('synthetic-private-body')"), false);
  await evaluate('history.back()');
  await until(() => evaluate("location.pathname === '/projects/'"), 'back after logout');
  assert.equal(await privateCount(), 0);
  await evaluate('history.forward()');
  await until(() => evaluate("location.pathname === '/private/' && document.querySelector('[data-reader-locked]') && !document.querySelector('[data-reader-locked]').hidden"), 'forward after logout');
  assert.equal(await evaluate("document.querySelector('[data-reader-content]').textContent"), '');
  await goto('/projects/'); assert.equal(await privateCount(), 0);
  mark('Logout removes private DOM, cached articles, filters and browser grant; reload stays public');
  slow = true; await login(); await click('[data-private-project] h3 a');
  await until(() => pendingArticles.length > 0, 'delayed article');
  await click('[data-owner-open]'); await click('[data-owner-logout]');
  for (const send of pendingArticles.splice(0)) await send().catch(() => {});
  await delay(200); assert.equal(await evaluate("document.querySelector('[data-reader-content]').textContent"), '');
  mark('A late article response after logout cannot restore private content');
  slow = false; await goto('/projects/'); await login(); deny = true;
  await click('[data-owner-open]'); await click('[data-owner-refresh]');
  await until(() => signedIn().then(value => !value), 'authorization revoked');
  assert.equal(await privateCount(), 0); deny = false;
  mark('Server-side denial clears the private catalog instead of displaying stale authorization');
  await goto('/projects/'); expired = true; await login();
  await until(() => signedIn().then(value => !value), 'session expiration', 5000);
  assert.equal(await privateCount(), 0); expired = false;
  mark('Session expiry clears private content while the page remains open');
  await goto('/projects/'); await login(); offline = true;
  await click('[data-owner-open]'); await click('[data-owner-refresh]');
  await until(() => evaluate("document.querySelector('#owner-dialog [data-owner-status]').textContent.includes('暂时无法连接')"), 'temporary service failure');
  offline = false; await click('[data-owner-refresh]');
  await until(() => evaluate("!document.querySelector('[data-owner-refresh]').disabled && !document.querySelector('#owner-dialog [data-owner-status]').textContent"), 'service recovery');
  assert.equal(await privateCount(), 2); await click('[data-owner-logout]');
  mark('Temporary network failure gives an actionable message and can recover without losing the session');
  await goto('/auth/#error=owner_only');
  assert.match(await evaluate("document.querySelector('.not-found [data-owner-status]').textContent"), /站点本人/);
  assert.equal(await evaluate('location.hash'), '');
  mark('Wrong-account callback shows a useful message and removes callback data from the URL');
  assert.equal(requests.some(url => url.startsWith('https://tracker.invalid')), false);
  assert.deepEqual(errors, []); assert.deepEqual(csp, []);
  mark('No browser exceptions, CSP violations or unintended external requests');
  await writeFile(resolve(browser.evidence, 'browser-owner.json'), JSON.stringify({ passed: true, checkedAt: new Date().toISOString(), transport: 'simulated, synthetic private content; not a live GitHub/Cloudflare login', checks, errors, csp }, null, 2));
} catch (error) {
  await writeFile(resolve(browser.evidence, 'browser-owner.json'), JSON.stringify({ passed: false, checks, errors, csp, error: error.stack }, null, 2));
  throw error;
} finally { await browser.close(); }
