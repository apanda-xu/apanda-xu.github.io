import { readdir, readFile, stat } from 'node:fs/promises';
import { resolve, relative, extname } from 'node:path';
import { readProjects } from './lib/repositories.mjs';

const root = resolve('dist');
const files = [];
async function walk(directory) { for (const item of await readdir(directory, { withFileTypes: true })) { const path = resolve(directory, item.name); if (item.isDirectory()) await walk(path); else files.push(path); } }
await walk(root);
const projects = (await readProjects()).filter(p => p.published);
const expected = new Set(projects.map(p => `/projects/${p.slug}/`));
const found = new Set();
const privatePath = /(?:\/|\\)(?:portfolio-private|evidence|notes)\//i;
let htmlCount = 0;
for (const file of files) {
  const path = '/' + relative(root, file).replaceAll('\\', '/');
  if (/\.map$|\.md$|\.env|repositories\.json|visibility-report\.json/.test(path) || privatePath.test(path)) throw new Error(`Unexpected published file: ${path}`);
  if (!['.html','.js','.css','.json','.xml','.txt','.svg'].includes(extname(file))) continue;
  const text = await readFile(file, 'utf8');
  if (/(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|-----BEGIN (?:RSA |OPENSSH )?PRIVATE KEY-----)/.test(text)) throw new Error(`Possible credential in ${path}`);
  if (/(?:D:\\ASpace|C:\\Users\\|\/home\/(?:zouyiming|x00886543)|127\.0\.0\.1:8773)/.test(text)) throw new Error(`Local environment path in ${path}`);
  if (!path.endsWith('.html')) continue;
  htmlCount++;
  if (!text.includes('lang="zh-CN"') || !text.includes('<title>')) throw new Error(`Missing page metadata: ${path}`);
  if (/^\/projects\/[^/]+\/index\.html$/.test(path)) found.add(path.replace('index.html',''));
  const pageURL = new URL(path.replace(/index\.html$/, ''), 'https://apanda-xu.github.io');
  for (const match of text.matchAll(/(?:href|src)="([^"<>]+)"/g)) {
    const value = match[1].replaceAll('&amp;', '&');
    if (/^(?:mailto:|data:|javascript:)/.test(value)) continue;
    const url = new URL(value, pageURL);
    if (url.origin !== pageURL.origin) continue;
    let target = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!target.startsWith(root)) throw new Error('Link escapes site root');
    if (url.pathname.endsWith('/')) target = resolve(target, 'index.html');
    try { await stat(target); } catch { throw new Error(`Broken internal link ${value} in ${path}`); }
    if (url.hash && target.endsWith('.html')) {
      const destination = await readFile(target, 'utf8');
      if (!destination.includes(`id="${decodeURIComponent(url.hash.slice(1))}"`)) throw new Error(`Missing anchor ${value} in ${path}`);
    }
  }
}
if (found.size !== expected.size || [...expected].some(path => !found.has(path))) throw new Error('Article output does not match public content collection');
console.log(`Verified ${htmlCount} HTML pages, ${expected.size} public articles, all internal links and publication paths.`);

