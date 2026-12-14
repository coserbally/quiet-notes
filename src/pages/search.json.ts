import { posts, moments, url } from '../lib/blog';

export async function GET() {
  const allPosts = await posts();
  const allMoments = await moments();
  const searchable = [
    ...allPosts.map((p) => ({
      id: p.id,
      type: 'posts',
      title: p.data.title,
      text: [p.data.description, p.body, p.data.place, ...p.data.tags].join(
        ' ',
      ),
      href: url(`posts/${p.id}/`),
    })),
    ...allMoments.map((p) => ({
      id: p.id,
      type: 'moments',
      title: p.body?.slice(0, 65) || p.data.place || '随手记',
      text: [p.body, p.data.place].join(' '),
      href: url(`moments/#${p.id}`),
    })),
  ];
  return Response.json(searchable);
}
