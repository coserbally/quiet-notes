import { getCollection } from 'astro:content';
export const categories = {
  life: '人生随笔',
  research: '科研笔记',
  travel: '漫步世间',
};
export const url = (path = '') =>
  `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${path}`;
export const posts = async () =>
  (await getCollection('posts'))
    .filter((p) => !p.data.draft)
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
