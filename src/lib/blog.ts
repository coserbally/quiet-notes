import { getCollection } from 'astro:content';
export const url = (path = '') =>
  `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${path}`;
// Content links follow the current view. Assets, OAuth and APIs keep their public URLs.
export const isStudio = (pathname: string) => pathname.startsWith(url('studio/'));
export const pageUrl = (pathname: string) =>
  (path = '') => url((isStudio(pathname) ? 'studio/' : '') + path);
export const posts = async () =>
  (await getCollection('posts'))
    .filter((p) => !p.data.draft)
    .sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
export const moments = async () =>
  import.meta.env.PUBLIC_ARCHIVE_LIVE === "1" ? [] :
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
