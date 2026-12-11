import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveTheme, readMode } from '../src/lib/theme.mjs';

test('Beijing boundaries are independent of browser locale and host timezone', () => {
  for (const [utc, expected] of [['2026-12-10T22:59:59Z','dark'],['2026-12-10T23:00:00Z','light'],['2026-12-11T10:59:59Z','light'],['2026-12-11T11:00:00Z','dark'],['2026-12-11T16:00:00Z','dark']]) assert.equal(resolveTheme('auto',new Date(utc)),expected);
});
test('manual override wins and invalid saved preferences fall back safely', () => {
  assert.equal(resolveTheme('dark',new Date('2026-12-11T04:00:00Z')),'dark');
  assert.equal(resolveTheme('light',new Date('2026-12-11T16:00:00Z')),'light');
  assert.equal(readMode({getItem:()=> 'malformed'}),'auto');
  assert.equal(readMode({getItem:()=>{throw new Error('Storage denied');}}),'auto');
});

