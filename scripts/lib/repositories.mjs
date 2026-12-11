import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parse } from 'yaml';

export const CONTENT = resolve('src/content/projects');

export async function readProjects(directory = CONTENT) {
  const names = (await readdir(directory)).filter(name => name.endsWith('.md')).sort();
  const projects = [];
  for (const name of names) {
    const file = resolve(directory, name);
    const source = await readFile(file, 'utf8');
    const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
    if (!match) throw new Error(`Missing frontmatter: ${name}`);
    const data = parse(match[1]);
    if (data.visibility !== 'public') throw new Error(`Non-public content is forbidden: ${name}`);
    if (!/^apanda-xu\/[A-Za-z0-9_.-]+$/.test(data.repo) || !Number.isSafeInteger(data.repoId) || data.repoId <= 0)
      throw new Error(`Invalid repository identity: ${name}`);
    if (!/^[a-f0-9]{40}$/.test(data.sourceSha) || !data.branch || !data.title)
      throw new Error(`Missing source evidence: ${name}`);
    projects.push({ ...data, file, slug: name.slice(0, -3) });
  }
  if (new Set(projects.map(p => p.repoId)).size !== projects.length) throw new Error('Duplicate repository ID');
  return projects;
}

export async function github(path, { token = process.env.GH_TOKEN, fetcher = fetch } = {}) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'apanda-portfolio-check', 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetcher(`https://api.github.com/${path}`, { headers, signal: AbortSignal.timeout(20000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub request failed (${response.status}); do not reuse an unverified visibility snapshot.`);
  return response.json();
}

export function isPublishable(project, metadata) {
  return Boolean(metadata && metadata.private === false && metadata.visibility === 'public'
    && metadata.id === project.repoId && metadata.owner?.login?.toLowerCase() === 'apanda-xu'
    && metadata.full_name?.toLowerCase() === project.repo.toLowerCase());
}

export async function inspect(project, request = github) {
  const metadata = await request(`repos/${project.repo}`);
  if (!isPublishable(project, metadata)) return { project, state: 'unavailable', sha: null };
  const branch = await request(`repos/${project.repo}/commits/${encodeURIComponent(project.branch)}`);
  if (!branch || !/^[a-f0-9]{40}$/.test(branch.sha)) return { project, state: 'branch-unavailable', sha: null };
  return { project, state: branch.sha === project.sourceSha ? 'current' : 'changed', sha: branch.sha };
}

