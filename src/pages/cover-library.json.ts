import { posts, moments } from '../lib/blog';
import { media } from '../lib/media.mjs';

export async function GET() {
  // Only index photos already shown in public records. Never expose drafts.
  const paths = new Set<string>();
  for (const post of await posts()) {
    for (const path of [post.data.cover, ...post.data.images])
      if (path) paths.add(path);
  }
  for (const moment of await moments())
    for (const path of moment.data.images) paths.add(path);
  return Response.json(
    [...paths].flatMap((path) => {
      const image = media(path, import.meta.env.BASE_URL);
      return image.width && image.height
        ? [{ path, thumb: image.at(180), preview: image.at(960) }]
        : [];
    }),
  );
}
