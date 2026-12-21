import { moments } from '../../lib/blog';
import { media } from '../../lib/media.mjs';
import { dayOf, type Note } from '../../lib/archive';
export async function getStaticPaths() {
  const rows = new Map<string, Note[]>();
  for (const m of await moments()) {
    const k = dayOf(m.data.date).slice(0, 7);
    const list = rows.get(k) ?? [];
    const assets = m.data.images.map((src) => {
      const f = media(src, import.meta.env.BASE_URL);
      return { key: f.original, thumb: f.at(720), type: 'image/webp' };
    });
    list.push({
      id: m.id,
      date: m.data.date.toISOString(),
      body: m.body?.trim() || '',
      place: m.data.place,
      category: '',
      tags: '',
      link: '',
      comments: false,
      visibility: 'public',
      media: [
        ...assets,
        ...(m.data.video
          ? [
              {
                key: media(m.data.video, import.meta.env.BASE_URL).playback,
                type: 'video/mp4',
              },
            ]
          : []),
      ],
    });
    rows.set(k, list);
  }
  return [...rows].map(([month, items]) => ({
    params: { month },
    props: { items },
  }));
}
export const GET = ({ props }: { props: { items: Note[] } }) =>
  Response.json(props.items);
