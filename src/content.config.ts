import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const projects = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/projects', generateId: ({ entry }) => entry.replace(/\.md$/, '') }),
  schema: z.object({
    title: z.string(),
    repo: z.string().regex(/^apanda-xu\/[A-Za-z0-9_.-]+$/),
    repoId: z.number().int().positive(),
    summary: z.string(),
    category: z.enum(['数据工具', '计算机视觉', '学习参考']),
    kind: z.string(),
    tags: z.array(z.string()),
    visibility: z.literal('public'),
    published: z.boolean().default(false),
    featured: z.number().int().min(0).default(0),
    reviewed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    sourceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    sourceSha: z.string().regex(/^[0-9a-f]{40}$/),
    branch: z.string(),
    upstream: z.string().url().optional(),
  }),
});

export const collections = { projects };

