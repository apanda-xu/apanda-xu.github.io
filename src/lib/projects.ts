import { getCollection } from 'astro:content';

export async function publicProjects() {
  return (await getCollection('projects', ({ data }) => data.published && data.visibility === 'public'))
    .sort((a, b) => (b.data.featured - a.data.featured) || b.data.sourceDate.localeCompare(a.data.sourceDate) || a.id.localeCompare(b.id));
}

