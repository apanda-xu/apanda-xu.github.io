import { spawnSync } from 'node:child_process';

if (!process.env.npm_execpath) throw new Error('Use npm run test:browser.');
const run = (args, env = process.env) => {
  const child = spawnSync(process.execPath, args, { stdio: 'inherit', env, windowsHide: true });
  if (child.error) throw child.error;
  if (child.status !== 0) throw new Error(`Validation exited with status ${child.status}`);
};
try {
  run([process.env.npm_execpath, 'run', 'build'], { ...process.env, PUBLIC_AUTH_ORIGIN: 'https://auth.portfolio.invalid' });
  run(['tests/browser-public.mjs']);
  run(['tests/browser-owner.mjs']);
} finally {
  // Restore a normal build, so simulated authentication is never left in the preview artifact.
  run([process.env.npm_execpath, 'run', 'build']);
}
