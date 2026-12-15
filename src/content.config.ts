import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';
const layout = z.enum(['auto', 'four', 'feature']).default('auto');
const images = z.preprocess(
  (v) => v ?? [],
  z.array(z.string().regex(/^\/uploads\//)).max(9),
);
const article = z.object({
  title: z.string(),
  description: z.string().default(''),
  date: z.coerce.date(),
  category: z.enum(['life', 'travel']),
  tags: z.preprocess((v) => v ?? [], z.array(z.string())),
  draft: z.boolean().default(false),
  place: z.string().default(''),
  destination: z.string().default(''),
  travelDate: z.string().default(''),
  cover: z.string().default(''),
  coverShape: z.enum(['auto', 'wide', 'square', 'portrait']).default('auto'),
  coverX: z.coerce.number().min(0).max(100).default(50),
  coverY: z.coerce.number().min(0).max(100).default(50),
  coverZoom: z.coerce.number().min(100).max(300).default(100),
  coverOpacity: z.coerce.number().min(0).max(60).default(26),
  images,
  video: z
    .string()
    .regex(/^\/uploads\/[a-zA-Z0-9._-]+\.(mp4|webm)$/)
    .or(z.literal(''))
    .default(''),
  layout,
});
const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
  schema: article,
});
const archive = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/archive' }),
  schema: article.extend({ category: z.string() }),
});
const moments = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/moments' }),
  schema: z.object({
    date: z.coerce.date(),
    images,
    video: z
      .string()
      .regex(/^\/uploads\/[a-zA-Z0-9._-]+\.(mp4|webm)$/)
      .or(z.literal(''))
      .default(''),
    layout,
    aspect: z
      .enum(['original', 'square', 'landscape', 'portrait'])
      .default('square'),
    place: z.string().default(''),
    published: z.boolean().default(false),
  }),
});
export const collections = { posts, moments, archive };
