import { publicProjects } from '../lib/projects';
export async function GET() {
  const projects = await publicProjects();
  const urls = ['/', '/projects/', '/about/', ...projects.map(p => `/projects/${p.id}/`)];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(path => `<url><loc>https://apanda-xu.github.io${path}</loc></url>`).join('')}</urlset>`, { headers: { 'Content-Type': 'application/xml' } });
}

