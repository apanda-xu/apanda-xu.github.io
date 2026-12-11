import { resolveTheme, readMode, THEME_KEY } from './theme.mjs';
import { setupMotion } from './motion';
import { setupPrivateUI, renderPrivate } from './private-ui';
import { initializePrivate } from './private-client';

let mode = document.documentElement.dataset.themeMode || 'auto';
let cleanupMotion: ReturnType<typeof setupMotion>;
function applyTheme(target: Document = document) {
  target.documentElement.dataset.theme = resolveTheme(mode);
  target.documentElement.dataset.themeMode = mode;
  const select = target.querySelector<HTMLSelectElement>('#theme-mode'); if (select) select.value = mode;
  const caption = target.querySelector('#theme-caption');
  if (caption) caption.textContent = mode === 'auto' ? '北京时间 · 07:00–19:00 日间' : `已选择${mode === 'light' ? '日间' : '夜间'}主题`;
}
document.addEventListener('change', event => {
  if (!(event.target instanceof HTMLSelectElement) || event.target.id !== 'theme-mode') return;
  mode = event.target.value; try { localStorage.setItem(THEME_KEY, mode); } catch {} applyTheme();
});
window.addEventListener('storage', event => {
  if (event.key === THEME_KEY || event.key === null) { try { mode = readMode(localStorage); } catch { mode = 'auto'; } applyTheme(); }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) applyTheme(); });
window.addEventListener('focus', () => applyTheme());
setInterval(() => applyTheme(), 30000);
setupPrivateUI();
document.addEventListener('astro:before-swap', event => {
  cleanupMotion?.();
  applyTheme((event as Event & { newDocument: Document }).newDocument);
});
document.addEventListener('astro:page-load', () => {
  applyTheme(); renderPrivate(true); cleanupMotion?.(); cleanupMotion = setupMotion();
});
void initializePrivate();
