import { url } from '../lib/blog';

export function GET() {
  const icon = {
    src: url('app-icon.png'),
    sizes: '192x192',
    type: 'image/png',
  };
  const manifest = {
    id: url(),
    name: 'Ethanverse',
    short_name: 'Ethanverse',
    start_url: url(),
    scope: url(),
    display: 'standalone',
    background_color: '#182036',
    theme_color: '#182036',
    icons: [
      icon,
      { src: url('favicon.png'), sizes: '512x512', type: 'image/png' },
    ],
    shortcuts: [
      ['时光档案', 'moments/'],
      ['人生随笔', 'category/life/'],
      ['私人收藏', 'room/'],
      ['漫步世间', 'travel/'],
    ].map(([name, path]) => ({ name, url: url(path), icons: [icon] })),
  };
  return new Response(JSON.stringify(manifest), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' },
  });
}
