import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Generated before Astro loads Markdown and page components.
const path = resolve('public/thumbs/media.json');
const manifest = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
export const icon = manifest.icon;
export const mediaOrigin = process.env.ETHANVERSE_R2 === '1'
  ? 'https://media.1705021.xyz/ethanverse' : '';

export function media(src, base = '/') {
  const prefix = base.replace(/\/$/, '');
  const key = '/' + src.replace(/^\//, '');
  const item = manifest[key];
  const original = mediaOrigin && item
    ? mediaOrigin + '/original/' + item.hash + key.slice(key.lastIndexOf('.')).toLowerCase()
    : prefix + key + (item ? '?v=' + item.hash : '');
  const thumb = (file) => (mediaOrigin || prefix) + '/thumbs/' + file;
  const variants = item?.variants || [];
  const srcset = (format) =>
    variants.map((v) => thumb(v[format]) + ' ' + v.size + 'w').join(', ') ||
    undefined;
  function at(width) {
    const variant = variants.find((v) => v.size >= width) || variants.at(-1);
    return variant ? thumb(variant.webp) : original;
  }
  return {
    original,
    playback: item?.playback ? thumb(item.playback) : original,
    width: item?.width,
    height: item?.height,
    poster: item?.poster ? thumb(item.poster) : undefined,
    webp: srcset('webp'),
    avif: srcset('avif'),
    at,
  };
}

export function gallerySizes(count, layout, index, single = 590) {
  const max =
    count === 1
      ? single
      : layout === 'four'
        ? 292
        : layout === 'feature' && index === 0
          ? 390
          : 193;
  return (
    '(max-width: ' +
    (count === 1 ? max + 60 : 650) +
    'px) ' +
    (count === 1 ? '94vw' : Math.round(max / 6.35) + 'vw') +
    ', ' +
    max +
    'px'
  );
}
