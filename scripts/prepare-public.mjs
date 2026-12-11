import { unlink, writeFile } from 'node:fs/promises';
import { readProjects, github, isPublishable } from './lib/repositories.mjs';

const filter = process.argv.includes('--filter-build');
if (process.argv.slice(2).some(arg => arg !== '--filter-build')) throw new Error('Usage: node scripts/prepare-public.mjs [--filter-build]');
if (filter && !(process.env.CI === 'true' && process.env.GITHUB_ACTIONS === 'true'))
  throw new Error('Filtering is only allowed in the temporary GitHub Actions checkout. Local sources will not be deleted.');
const results = [];
// Complete all requests first. API failure aborts before any checkout mutation.
for (const project of await readProjects()) {
  const metadata = await github(`repos/${project.repo}`);
  results.push({ project, publishable: isPublishable(project, metadata) });
}
for (const { project, publishable } of results) {
  if (!publishable && filter) await unlink(project.file);
  console.log(`${project.repo}: ${publishable ? 'public identity verified' : 'excluded from publication'}`);
}
await writeFile('visibility-report.json', JSON.stringify({ checkedAt: new Date().toISOString(), projects: results.map(({project, publishable}) => ({repo:project.repo, repoId:project.repoId, publishable})) }, null, 2));
if (!filter && results.some(r => !r.publishable)) process.exitCode = 1;

