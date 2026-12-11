export const THEME_KEY = 'apanda.theme';
export const MODES = ['auto', 'light', 'dark'];

export function resolveTheme(mode = 'auto', now = new Date()) {
  if (mode === 'light' || mode === 'dark') return mode;
  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', hourCycle: 'h23',
  }).format(now));
  return hour >= 7 && hour < 19 ? 'light' : 'dark';
}

export function readMode(storage) {
  try { const value = storage.getItem(THEME_KEY); return MODES.includes(value) ? value : 'auto'; }
  catch { return 'auto'; }
}

