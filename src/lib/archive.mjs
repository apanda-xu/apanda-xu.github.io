/** Shared, strict boundary for the private archive. No private metadata is bundled. */
export function readArchive(value, owner) {
  if (!value || value.schemaVersion !== 1 || value.owner !== owner || !Array.isArray(value.repositories) || value.repositories.length > 1000) throw new Error('Invalid archive');
  const ids = new Set();
  const names = new Set();
  const text = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
  return value.repositories.filter(item => item.visibility === 'private').map(item => {
    if (!Number.isSafeInteger(item.repoId) || item.repoId <= 0 || ids.has(item.repoId) || names.has(item.repo) ||
      !text(item.repo, 200) || !item.repo.startsWith(owner + '/') || !/^[\w.-]+\/[\w.-]+$/.test(item.repo) ||
      !text(item.title, 200) || !text(item.summary, 3000) || !text(item.category, 80) || !text(item.branch, 200) ||
      !/^[a-f0-9]{40}$/.test(item.sourceSha) || !/^\d{4}-\d{2}-\d{2}$/.test(item.sourceDate) || !/^\d{4}-\d{2}-\d{2}$/.test(item.reviewed) ||
      !/^projects\/[\w.-]+\.md$/.test(item.article) || item.article.includes('..')) throw new Error('Invalid archive item');
    ids.add(item.repoId); names.add(item.repo);
    const { repo, repoId, title, summary, category, branch, sourceSha, sourceDate, reviewed, article } = item;
    return { repo, repoId, title, summary, category, branch, sourceSha, sourceDate, reviewed, article, visibility: 'private' };
  }).sort((a, b) => b.sourceDate.localeCompare(a.sourceDate) || a.repo.localeCompare(b.repo));
}
