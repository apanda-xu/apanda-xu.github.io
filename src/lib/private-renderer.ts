import DOMPurify from 'dompurify';
import type { PrivateProject } from './private-client';

const el = (tag: string, className = '', text = '') => { const node = document.createElement(tag); node.className = className; node.textContent = text; return node; };
function externalLink(text: string, href: string) {
  const link = document.createElement('a'); link.textContent = text; link.href = href;
  link.target = '_blank'; link.rel = 'noopener noreferrer'; link.referrerPolicy = 'no-referrer'; return link;
}
/** Sanitize before insertion; remote images, executable HTML, styles and IDs are not allowed. */
export function renderPrivateArticle({ project, html }: { project: PrivateProject; html: string }, projects: PrivateProject[]) {
  const fragment = document.createDocumentFragment();
  const header = el('header', 'article-header');
  const eyebrow = el('p', 'eyebrow', project.category); eyebrow.append(el('span', 'eyebrow-divider', '·'), el('span', 'private-badge', '私有'));
  const meta = el('div', 'article-meta');
  meta.append(el('span', '', `整理于 ${project.reviewed}`), el('span', '', `源码更新 ${project.sourceDate}`), externalLink('GitHub 源码 ↗', 'https://github.com/' + project.repo));
  header.append(eyebrow, el('h1', '', project.title), el('p', 'article-summary', project.summary), meta);
  const prose = el('article', 'prose');
  const clean = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: ['div', 'span', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'a', 'strong', 'em', 's', 'del', 'blockquote', 'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'br', 'details', 'summary', 'kbd', 'sup', 'sub'],
    ALLOWED_ATTR: ['href', 'title', 'colspan', 'rowspan'], ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false,
  });
  if (!clean) throw new Error('无法读取文章。');
  clean.querySelector('h1')?.remove();
  const firstParagraph = clean.querySelector('p');
  if (firstParagraph?.textContent?.trim() === project.summary.trim()) firstParagraph.remove();
  const archivePath = '/apanda-xu/portfolio-private/';
  for (const link of clean.querySelectorAll<HTMLAnchorElement>('a')) {
    const href = link.getAttribute('href') || '';
    if (href.startsWith('#')) { link.replaceWith(document.createTextNode(link.textContent || '')); continue; }
    let url;
    try { url = new URL(href, `https://github.com${archivePath}blob/main/${project.article}`); } catch { link.removeAttribute('href'); continue; }
    if (url.protocol !== 'https:' || url.username || url.password) { link.removeAttribute('href'); continue; }
    if (url.origin === 'https://github.com' && url.pathname.startsWith(archivePath)) {
      const target = projects.find(p => url.pathname.endsWith('/' + p.article));
      if (target) { link.href = `/private/#${target.repoId}`; continue; }
      if (url.pathname.endsWith('/README.md')) { link.href = '/projects/'; continue; }
    }
    link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.referrerPolicy = 'no-referrer';
  }
  prose.append(clean);
  const toc = el('aside', 'article-toc'); toc.setAttribute('aria-label', '文章目录');
  const details = document.createElement('details'); details.open = true; details.dataset.articleToc = '';
  details.append(el('summary', '', '本文目录'));
  const list = document.createElement('ol');
  prose.querySelectorAll('h2').forEach((heading, index) => {
    heading.id = `private-section-${index}`;
    const item = document.createElement('li'), button = document.createElement('button');
    button.type = 'button'; button.className = 'private-toc-button'; button.textContent = heading.textContent;
    button.dataset.tocTarget = heading.id;
    button.addEventListener('click', () => { heading.scrollIntoView({ block: 'start' }); heading.setAttribute('tabindex', '-1'); (heading as HTMLElement).focus({ preventScroll: true }); });
    item.append(button); list.append(item);
  });
  details.append(list); toc.append(details);
  const source = el('details', 'source-note'), note = el('p', '', '依据 ');
  note.append(el('code', '', project.branch), document.createTextNode(' 分支的 '), externalLink(project.sourceSha.slice(0, 7), `https://github.com/${project.repo}/commit/${project.sourceSha}`), document.createTextNode(' 整理。文章整理日期与代码提交日期分别记录。'));
  source.append(el('summary', '', '版本与来源'), note);
  const footer = el('nav', 'article-footer'); footer.setAttribute('aria-label', '文章结束');
  const back = document.createElement('a'); back.href = '/projects/'; back.textContent = '← 返回项目目录'; footer.append(back);
  prose.append(source, footer);
  const grid = el('div', 'article-grid'); grid.append(prose); if (list.children.length) grid.append(toc); fragment.append(header, grid);
  return fragment;
}
