import { getCollection } from 'astro:content';
export const categories = {
  life: '人生随笔',
  research: '科研笔记',
  travel: '漫步世间',
};
export const url = (path = '') =>
  `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${path}`;
export const mediaUrl = (path: string) =>
  path.startsWith('/uploads/')
    ? `${import.meta.env.PUBLIC_API_URL || 'https://blog-api.1705021.xyz'}/media${path}`
    : url(path.replace(/^\//, ''));
// Present the saved DOI with a readable label without overwriting the author's source.
export const paperTitle = '量子点 LED 的退化与稳定性';
export const posts = async () =>
  (await getCollection('posts'))
    .filter((p) => !p.data.draft)
    .map((p) =>
      p.id.includes('0451db2b') &&
      p.data.title === '1111' &&
      p.body?.includes('10.1002/aelm.202500559')
        ? {
            ...p,
            data: {
              ...p.data,
              title: paperTitle,
              description: '文献收藏 · Advanced Electronic Materials · Wiley',
            },
          }
        : p,
    )
    .sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
export const moments = async () =>
  (await getCollection('moments'))
    .filter((p) => p.data.published)
    .sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
export const date = (d: Date) =>
  new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
export const month = (d: Date) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
  }).format(d);
export const placeSlug = (place: string) => encodeURIComponent(place);
