/** Public reading and layout contracts in a real browser; no external services. */
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { browserHarness, delay, until } from './helpers/browser.mjs';

const browser = await browserHarness({ evidence: resolve(process.env.BROWSER_EVIDENCE || 'test-results', 'public') });
const { call, on, evaluate, goto, capture } = browser;
const checks = [], errors = [], csp = [], external = [];
const mark = name => { checks.push(name); console.log('PASS ' + name); };
const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
const theme = mode => evaluate(`(()=>{const select=document.querySelector('#theme-mode');select.value=${JSON.stringify(mode)};select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
const viewport = (width, height = 900) => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 760 });
const fits = () => evaluate('document.documentElement.scrollWidth <= innerWidth + 1');
on('Runtime.exceptionThrown', event => errors.push(event.exceptionDetails.exception?.description || event.exceptionDetails.text));
on('Log.entryAdded', event => { if (/content security policy|violates.*directive/i.test(event.entry.text)) csp.push(event.entry.text); });
on('Network.requestWillBeSent', event => { if (/^https?:/.test(event.request.url) && !event.request.url.startsWith(browser.origin + '/')) external.push(event.request.url); });
const fixedClock = await call('Page.addScriptToEvaluateOnNewDocument', { source: `{
  const NativeDate = Date;
  window.Date = class extends NativeDate {
    constructor(...args) { super(...(args.length ? args : ['2026-12-11T04:00:00Z'])); }
    static now() { return new NativeDate('2026-12-11T04:00:00Z').getTime(); }
  };
}` });
const contrast = () => evaluate(`(()=>{
  const style=getComputedStyle(document.documentElement);
  const luminance=color=>{
    let hex=color.trim().replace('#','');
    if(hex.length===3) hex=[...hex].map(c=>c+c).join('');
    const channels=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
  };
  const ratio=(a,b)=>{const x=luminance(style.getPropertyValue(a)),y=luminance(style.getPropertyValue(b));return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
  return {body:ratio('--ink','--bg'),muted:ratio('--muted','--bg'),secondary:ratio('--muted','--surface'),link:ratio('--accent','--bg'),button:ratio('--on-accent','--accent'),buttonHover:ratio('--on-accent','--accent-deep')};
})()`);
const contrastResults = {};
try {
  await call('Emulation.setTimezoneOverride', { timezoneId: 'America/Los_Angeles' });
  await goto('/');
  assert.equal(await evaluate('document.documentElement.dataset.theme'), 'light');
  assert.equal(await evaluate("document.querySelectorAll('[data-project]').length"), 3);
  assert.equal(await evaluate("[...document.querySelectorAll('[data-project]')].every(e=>getComputedStyle(e).opacity==='1' && getComputedStyle(e).visibility==='visible')"), true);
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  assert.equal(await evaluate("document.activeElement.matches('.skip-link') && document.activeElement.getBoundingClientRect().top >= 0"), true);
  await evaluate('document.activeElement.blur()');
  await capture('home-day');
  contrastResults.light = await contrast();
  mark('Beijing daytime is independent of browser timezone; project rows and keyboard skip link are visible');

  const motion = await evaluate("(()=>{const s=getComputedStyle(document.querySelector('.hero-copy'));return {duration:s.animationDuration,iterations:s.animationIterationCount};})()");
  assert.ok(parseFloat(motion.duration) > 0 && parseFloat(motion.duration) <= .24);
  assert.equal(motion.iterations, '1');
  await delay(250);
  assert.equal(await evaluate('document.getAnimations().some(a=>a.playState === "running")'), false);
  await evaluate("document.querySelector('.project-card h3 a').focus()");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.project-card')).transform"), 'none');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.project-card h3 a')).outlineStyle"), 'solid');
  await evaluate('document.activeElement.blur()');
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.hero-copy')).animationName"), 'none');
  assert.equal(await evaluate("getComputedStyle(document.documentElement).scrollBehavior"), 'auto');
  await call('Emulation.setEmulatedMedia', { features: [] });
  mark('Entrance ends within 240ms; focused project rows stay still; reduced motion disables animation and smooth scrolling');

  await theme('dark'); await capture('home-night');
  contrastResults.dark = await contrast();
  for (const values of Object.values(contrastResults)) for (const ratio of Object.values(values)) assert.ok(ratio >= 4.5, 'Text contrast must be at least 4.5:1');
  await click('.site-header nav a[href="/projects/"]');
  await until(() => evaluate("location.pathname === '/projects/' && Boolean(document.querySelector('#project-search'))"), 'client catalog navigation');
  assert.equal(await evaluate('document.documentElement.dataset.theme'), 'dark');
  const paths = await evaluate("[...document.querySelectorAll('.project-card h3 a')].map(a=>new URL(a.href).pathname)");
  const count = paths.length;
  await capture('catalog-night');
  await click('[data-filter="计算机视觉"]');
  assert.equal(await evaluate("[...document.querySelectorAll('[data-project]:not([hidden])')].every(e=>e.dataset.category==='计算机视觉')"), true);
  await click('[data-filter="全部"]');
  await evaluate("document.querySelector('#project-search').value='SINKHORN';document.querySelector('#project-search').dispatchEvent(new Event('input'))");
  assert.equal(await evaluate("document.querySelectorAll('[data-project]:not([hidden])').length"), 1);
  await evaluate("document.querySelector('#project-search').value='nonexistent-test-project';document.querySelector('#project-search').dispatchEvent(new Event('input'))");
  assert.equal(await evaluate("document.querySelector('#empty-state').hidden"), false);
  await click('#reset-search');
  assert.equal(await evaluate("document.querySelectorAll('[data-project]:not([hidden])').length"), count);
  assert.equal(await evaluate('document.activeElement.id'), 'project-search');
  mark('Manual theme survives client navigation; both palettes meet text contrast; catalog filters and empty-result recovery work');

  await goto(paths[0]);
  await until(() => evaluate("Boolean(document.querySelector('[data-toc-target][aria-current=location]'))"), 'reading outline');
  assert.equal(await evaluate("document.querySelector('[data-article-toc]').open"), true);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.prose')).fontSize"), '17px');
  assert.ok(await evaluate("document.querySelector('.prose').getBoundingClientRect().width <= 701"));
  const target = await evaluate("document.querySelectorAll('[data-toc-target]')[1].dataset.tocTarget");
  await click('.article-toc li:nth-child(2) a');
  await until(() => evaluate(`document.querySelector('[data-toc-target][aria-current=location]')?.dataset.tocTarget === ${JSON.stringify(target)}`), 'active section');
  assert.equal(await evaluate('decodeURIComponent(location.hash.slice(1))'), target);
  assert.equal(await evaluate('document.activeElement.id'), target);
  await evaluate('scrollTo({top:0,behavior:"instant"})');
  await capture('article-night');
  await theme('light'); await capture('article-day');
  await click('.source-note summary');
  assert.equal(await evaluate("document.querySelector('.source-note').open && Boolean(document.querySelector('.source-note a[href*=\"/commit/\"]'))"), true);
  mark('Desktop article has readable measure, focused anchor navigation, active section and accessible source provenance');

  await viewport(390, 844); await goto(paths[0]);
  assert.equal(await evaluate("document.querySelector('[data-article-toc]').open"), false);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.prose')).fontSize"), '16px');
  await click('.article-toc summary');
  assert.equal(await evaluate("document.querySelector('[data-article-toc]').open"), true);
  await click('.article-toc li:nth-child(2) a');
  await until(() => evaluate(`document.querySelector('[data-toc-target][aria-current=location]')?.dataset.tocTarget === ${JSON.stringify(target)}`), 'mobile active section');
  assert.equal(await evaluate("document.querySelector('[data-article-toc]').open"), false);
  assert.equal(await evaluate('document.activeElement.id'), target);
  await delay(300);
  assert.ok(await evaluate(`Math.abs(document.getElementById(${JSON.stringify(target)}).getBoundingClientRect().top) < 100`));
  await capture('article-mobile-position');
  await goto(paths[0]); await capture('article-mobile-day');
  await theme('dark'); await capture('article-mobile-night');
  await viewport(1024);
  await until(() => evaluate("document.querySelector('[data-article-toc]').open"), 'outline after resizing');
  mark('Mobile outline collapses, moves focus and scrolls to the selected heading; resizing restores the desktop outline');

  for (const width of [320, 390, 760, 768, 1024, 1440]) {
    await viewport(width);
    for (const path of ['/', '/projects/', '/about/', '/auth/', '/private/', '/404.html']) {
      await goto(path); assert.equal(await fits(), true, `${path} overflows at ${width}px`);
      if (width === 390 || width === 1440) await capture(`${path === '/' ? 'home' : path.replaceAll('/', '').replace('.html', '')}-${width}`);
    }
  }
  mark('Home, catalog, about, login, locked reader and 404 fit six viewports from 320px to 1440px');

  await viewport(390, 844);
  for (const path of paths) {
    await goto(path); assert.equal(await fits(), true, `${path} overflows on mobile`);
    assert.equal(await evaluate("[...document.querySelectorAll('.prose pre,.prose table')].every(e=>getComputedStyle(e).overflowX==='auto')"), true);
    assert.equal(await evaluate("Boolean(document.querySelector('.prose h2'))"), true);
    await capture('mobile-' + path.split('/').filter(Boolean).at(-1));
  }
  mark('Every public article remains readable on mobile; code and tables scroll inside their own bounds');

  await goto('/about/');
  await click('.site-header nav a[href="/projects/"]');
  await until(() => evaluate("location.pathname === '/projects/'"), 'return from about');
  await click('.project-card h3 a');
  await until(() => evaluate("Boolean(document.querySelector('[data-toc-target][aria-current=location]'))"), 'reading after client navigation');
  await click('.article-footer a');
  await until(() => evaluate("location.pathname === '/projects/' && Boolean(document.querySelector('#project-search'))"), 'article footer return');
  await evaluate('history.back()');
  await until(() => evaluate("Boolean(document.querySelector('[data-toc-target][aria-current=location]'))"), 'reading after history back');
  assert.equal(await evaluate("document.querySelectorAll('[data-toc-target][aria-current=location]').length"), 1);
  mark('Reading helpers reattach after client navigation and history without duplicate active sections');

  await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: fixedClock.identifier });
  const blockedStorage = await call('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(window,'localStorage',{get(){throw new Error('Storage disabled for test')}});` });
  await goto('/'); await theme('light'); await theme('dark');
  assert.equal(await evaluate('document.documentElement.dataset.theme'), 'dark');
  await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: blockedStorage.identifier });
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.hero h1')).backgroundImage"), 'none');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.hero h1')).opacity"), '1');
  await call('Emulation.setEmulatedMedia', { features: [] });
  mark('Storage denial does not break manual theme switching; forced colors preserve the title');

  await call('Emulation.setScriptExecutionDisabled', { value: true });
  await goto('/projects/');
  assert.equal(await evaluate("document.querySelectorAll('[data-project]:not([hidden])').length"), count);
  await goto(paths[0]);
  assert.equal(await evaluate("document.querySelector('[data-article-toc]').open"), true);
  assert.equal(await evaluate("Boolean(document.querySelector('.prose h2'))"), true);
  assert.equal(await fits(), true);
  await capture('article-no-javascript');
  await call('Emulation.setScriptExecutionDisabled', { value: false });
  mark('Without JavaScript, all public projects, article text and native outline remain available');
  assert.deepEqual(errors, []); assert.deepEqual(csp, []); assert.deepEqual(external, []);
  mark('No browser exceptions, CSP violations or anonymous external requests');
  await writeFile(resolve(browser.evidence, 'browser-public.json'), JSON.stringify({ passed: true, checkedAt: new Date().toISOString(), checks, contrast: contrastResults, errors, csp, external }, null, 2));
} catch (error) {
  await writeFile(resolve(browser.evidence, 'browser-public.json'), JSON.stringify({ passed: false, checks, contrast: contrastResults, errors, csp, external, error: error.stack }, null, 2));
  throw error;
} finally { await browser.close(); }
