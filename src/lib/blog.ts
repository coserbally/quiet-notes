import { getCollection } from 'astro:content';
export const categories = { life: '人生随笔', research: '科研笔记', society: '社会思考', travel: '漫步世间' };
export const url = (path = '') => `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${path}`;
export const posts = async () => (await getCollection('posts')).filter(p => !p.data.draft).sort((a,b) => b.data.date.valueOf()-a.data.date.valueOf());
export const date = (d: Date) => d.toISOString().slice(0,10).replaceAll('-', '.');
