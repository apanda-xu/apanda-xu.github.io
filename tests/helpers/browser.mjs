import { createServer } from 'node:http';
import { readFile, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';

export const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
export async function until(fn, label, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { const result = await fn(); if (result) return result; }
    catch (error) { if (!/context.*destroyed|Cannot find context/i.test(error.message)) throw error; }
    await delay(50);
  }
  throw new Error('Timed out: ' + label);
}
export async function browserHarness({ dist = resolve('dist'), evidence = resolve('test-results/owner'), headless = true } = {}) {
  await mkdir(evidence, { recursive: true });
  const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.json': 'application/json', '.txt': 'text/plain' };
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      let path = resolve(dist, '.' + decodeURIComponent(url.pathname));
      if (!path.startsWith(dist + '/') && !path.startsWith(dist + '\\') && path !== dist) throw new Error('Invalid path');
      if (url.pathname.endsWith('/')) path = resolve(path, 'index.html');
      let data;
      try { data = await readFile(path); } catch { path = resolve(dist, '404.html'); data = await readFile(path); response.statusCode = 404; }
      response.setHeader('Content-Type', mime[extname(path)] || 'application/octet-stream');
      response.setHeader('Cache-Control', 'no-store'); response.end(data);
    } catch { response.statusCode = 500; response.end('Error'); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profile = await mkdtemp(resolve(tmpdir(), 'portfolio-browser-'));
  const chrome = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : 'google-chrome');
  const child = spawn(chrome, [...(headless ? ['--headless=new'] : []), '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--test-third-party-cookie-phaseout', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: headless, stdio: 'ignore' });
  let socket;
  try {
    const port = await until(async () => { try { return Number((await readFile(resolve(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { return null; } }, 'Chrome');
    const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    socket = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
    let id = 0; const waiting = new Map(), listeners = new Map();
    socket.addEventListener('message', event => {
      const data = JSON.parse(event.data);
      if (data.id) {
        const pending = waiting.get(data.id); if (!pending) return; waiting.delete(data.id); clearTimeout(pending.timer);
        data.error ? pending.reject(new Error(JSON.stringify(data.error))) : pending.resolve(data.result);
      } else for (const listener of listeners.get(data.method) || []) listener(data.params);
    });
    const call = (method, params = {}) => new Promise((resolve, reject) => {
      const key = ++id, timer = setTimeout(() => { waiting.delete(key); reject(new Error('CDP timeout: ' + method)); }, 20000);
      waiting.set(key, { resolve, reject, timer }); socket.send(JSON.stringify({ id: key, method, params }));
    });
    const on = (name, fn) => { if (!listeners.has(name)) listeners.set(name, []); listeners.get(name).push(fn); };
    const evaluate = async expression => {
      const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    };
    await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable'); await call('Log.enable');
    await call('Page.bringToFront'); await call('Emulation.setFocusEmulationEnabled', { enabled: true });
    await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    const goto = async path => {
      await call('Page.navigate', { url: origin + path });
      await until(() => evaluate(`document.readyState === 'complete' && location.pathname === ${JSON.stringify(new URL(path, origin).pathname)}`), 'page ' + path);
      await delay(120);
    };
    const capture = async name => {
      await evaluate('Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})))');
      const layout = await call('Page.getLayoutMetrics'), size = layout.cssContentSize;
      const picture = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: size.width, height: Math.min(size.height, 12000), scale: 1 } });
      await writeFile(resolve(evidence, name + '.png'), Buffer.from(picture.data, 'base64'));
    };
    return { origin, call, on, evaluate, goto, capture, evidence, async close() { await call('Browser.close').catch(() => {}); socket.close(); if (child.exitCode === null) child.kill(); server.close(); } };
  } catch (error) { socket?.close(); if (child.exitCode === null) child.kill(); server.close(); throw error; }
}
