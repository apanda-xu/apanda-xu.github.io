import { privateState, privateArticle, authConfigured, signIn, signOut, refreshPrivate, type PrivateProject } from './private-client';
import { setupCatalog } from './catalog';
import { navigate } from 'astro:transitions/client';
let catalogEvents: AbortController | undefined;
let readerVersion = 0;
let renderedRevision: string | undefined;
let renderedPage: Element | null = null;
const element = (tag: string, className = '', text = '') => { const node = document.createElement(tag); node.className = className; node.textContent = text; return node; };
function card(project: PrivateProject) {
  const article = element('article', 'project-card');
  article.dataset.project = ''; article.dataset.privateProject = ''; article.dataset.category = project.category;
  article.dataset.search = `${project.title} ${project.repo} ${project.summary} ${project.category}`.toLocaleLowerCase();
  const classification = element('div', 'project-classification');
  classification.append(element('span', 'category-label', project.category), element('span', 'private-badge', '私有'));
  const title = element('h3'), link = document.createElement('a'); link.href = `/private/#${project.repoId}`; link.textContent = project.title; title.append(link);
  const arrow = element('span', 'card-arrow', '→'); arrow.setAttribute('aria-hidden', 'true'); link.append(arrow);
  const main = element('div', 'project-main');
  main.append(title, element('p', '', project.summary), element('span', 'repo-name', project.repo.split('/')[1]));
  const year = document.createElement('time'); year.className = 'project-year'; year.dateTime = project.sourceDate;
  year.textContent = project.sourceDate.slice(0, 4); year.title = `所记录代码的提交日期：${project.sourceDate}`;
  article.append(classification, main, year);
  return article;
}
function renderCards(force = false) {
  const page = document.querySelector('main');
  const revision = privateState.signedIn ? privateState.revision : '';
  if (!force && renderedPage === page && renderedRevision === revision) return;
  renderedPage = page; renderedRevision = revision;
  catalogEvents?.abort(); catalogEvents = new AbortController();
  document.querySelectorAll('[data-private-project]').forEach(node => node.remove());
  document.querySelectorAll<HTMLElement>('[data-project-list]').forEach(list => {
    if (!privateState.signedIn) return;
    const limit = Number(list.dataset.privateLimit || privateState.projects.length);
    list.append(...privateState.projects.slice(0, limit).map(card));
  });
  const count = document.querySelector<HTMLElement>('[data-public-count]');
  if (count) count.textContent = String(Number(count.dataset.publicCount) + (privateState.signedIn ? privateState.projects.length : 0));
  const label = document.querySelector('[data-project-link-label]');
  if (label) label.textContent = privateState.signedIn ? '全部项目' : '全部公开项目';
  document.querySelectorAll<HTMLElement>('[data-owner-only]').forEach(node => { node.hidden = !privateState.signedIn; });
  setupCatalog(privateState.signedIn, catalogEvents.signal);
}
async function renderReader() {
  const version = ++readerVersion;
  const root = document.querySelector<HTMLElement>('[data-private-reader]');
  if (!root) return;
  const locked = root.querySelector<HTMLElement>('[data-reader-locked]')!;
  const content = root.querySelector<HTMLElement>('[data-reader-content]')!;
  const status = root.querySelector<HTMLElement>('[data-reader-status]')!;
  locked.hidden = privateState.signedIn;
  content.hidden = true; content.replaceChildren();
  document.dispatchEvent(new Event('portfolio:article-rendered'));
  status.textContent = privateState.signedIn ? '正在读取文章…' : privateState.message;
  if (!privateState.signedIn) return;
  const id = /^#\d+$/.test(location.hash) ? Number(location.hash.slice(1)) : NaN;
  try {
    const article = await privateArticle(id);
    const { renderPrivateArticle } = await import('./private-renderer');
    if (version !== readerVersion || !root.isConnected || !privateState.signedIn) return;
    content.append(renderPrivateArticle(article, privateState.projects));
    content.hidden = false; status.textContent = '';
    document.dispatchEvent(new Event('portfolio:article-rendered'));
  } catch (error) {
    if (version !== readerVersion || !root.isConnected) return;
    status.textContent = error instanceof Error && error.name !== 'AbortError' ? error.message : '';
    if (privateState.signedIn) {
      const retry = element('button', 'button private-retry', '重新读取');
      retry.setAttribute('type', 'button'); retry.addEventListener('click', () => void renderReader());
      content.replaceChildren(retry); content.hidden = false;
    }
  }
}
export function renderPrivate(force = false) {
  document.querySelectorAll<HTMLElement>('[data-owner-guest]').forEach(node => { node.hidden = privateState.signedIn; });
  document.querySelectorAll<HTMLElement>('[data-owner-member]').forEach(node => { node.hidden = !privateState.signedIn; });
  document.querySelectorAll<HTMLElement>('[data-owner-open]').forEach(node => {
    node.textContent = privateState.signedIn ? '私人 · 已登录' : '私人档案';
    node.toggleAttribute('data-signed-in', privateState.signedIn);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-owner-login], [data-owner-refresh]').forEach(button => { button.disabled = privateState.busy || !authConfigured; });
  document.querySelectorAll<HTMLElement>('[data-owner-status]').forEach(node => {
    node.textContent = !authConfigured ? '私人档案服务尚未启用。' : privateState.busy ? '正在读取私人档案…' : privateState.message;
  });
  renderCards(force);
  // Busy catalog refreshes keep the currently displayed article until the result changes.
  if (!privateState.busy || force) void renderReader();
}
export function setupPrivateUI() {
  // Astro treats same-page hashes as scroll targets; here the hash selects an article.
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || location.pathname !== '/private/') return;
    const link = (event.target as Element)?.closest<HTMLAnchorElement>('a[href]');
    if (!link || link.target || link.hasAttribute('download')) return;
    const target = new URL(link.href);
    if (target.origin !== location.origin || target.pathname !== '/private/' || !/^#\d+$/.test(target.hash)) return;
    event.preventDefault();
    void navigate(target.href).then(() => renderReader());
  }, { capture: true });
  document.addEventListener('click', event => {
    const target = (event.target as Element)?.closest<HTMLElement>('[data-owner-open], [data-owner-close], [data-owner-login], [data-owner-logout], [data-owner-refresh]');
    if (!target) return;
    const dialog = document.querySelector<HTMLDialogElement>('#owner-dialog');
    if (target.hasAttribute('data-owner-open')) dialog?.showModal();
    if (target.hasAttribute('data-owner-close')) dialog?.close();
    if (target.hasAttribute('data-owner-login')) void signIn();
    if (target.hasAttribute('data-owner-logout')) void signOut();
    if (target.hasAttribute('data-owner-refresh')) void refreshPrivate();
  });
  document.addEventListener('portfolio:change', () => renderPrivate());
  window.addEventListener('hashchange', () => void renderReader());
  window.addEventListener('popstate', () => { if (location.pathname === '/private/') void renderReader(); });
  document.addEventListener('astro:before-preparation', () => { document.querySelector<HTMLDialogElement>('#owner-dialog')?.close(); });
  document.addEventListener('astro:before-swap', () => { readerVersion++; catalogEvents?.abort(); });
}
