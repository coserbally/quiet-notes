import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const target = join(root, 'thumbs');
await mkdir(target, { recursive: true });
const index = join(target, 'media.json');
const previous = existsSync(index)
  ? JSON.parse(await readFile(index, 'utf8'))
  : {};
const manifest = { recipe: 1 };
const digest = (bytes) =>
  createHash('sha256').update(bytes).digest('hex').slice(0, 16);

async function variant(image, width, format) {
  const resized = image.clone().resize({ width, withoutEnlargement: true });
  const bytes = await (
    format === 'avif'
      ? resized.avif({ quality: 54, effort: 4 })
      : resized.webp({ quality: 80, effort: 4 })
  ).toBuffer();
  const file = digest(bytes) + '.' + format;
  if (!existsSync(join(target, file)))
    await writeFile(join(target, file), bytes);
  return file;
}

for (const name of await readdir(join(root, 'uploads'))) {
  if (!/\.(png|jpe?g|webp|gif|avif|mp4|webm)$/i.test(name)) continue;
  const input = join(root, 'uploads', name);
  const hash = digest(await readFile(input));
  const key = '/uploads/' + name;
  const cached = previous[key];
  if (previous.recipe === manifest.recipe && cached?.hash === hash) {
    const outputs = cached.poster
      ? [cached.poster]
      : (cached.variants || []).flatMap((v) => [v.avif, v.webp]);
    if (outputs.every((file) => existsSync(join(target, file)))) {
      manifest[key] = cached;
      continue;
    }
  }
  const item = (manifest[key] = { hash });
  if (/\.(mp4|webm)$/i.test(name)) {
    const frame = execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        input,
        '-frames:v',
        '1',
        '-vf',
        'scale=min(960\\,iw):-2',
        '-c:v',
        'png',
        '-f',
        'image2pipe',
        '-',
      ],
      { maxBuffer: 16 * 1024 * 1024 },
    );
    item.poster = await variant(sharp(frame), 960, 'webp');
    continue;
  }
  const image = sharp(input).autoOrient();
  const info = await image.metadata();
  if (info.pages > 1) continue;
  const { width, height } = info.autoOrient;
  Object.assign(item, { width, height, variants: [] });
  for (const size of new Set(
    [240, 420, 720, 1080, 1600].map((w) => Math.min(w, width)),
  )) {
    const webp = await variant(image, size, 'webp');
    const avif = await variant(image, size, 'avif');
    item.variants.push({ size, webp, avif });
  }
}
manifest.icon = await variant(sharp(join(root, 'favicon.png')), 64, 'webp');
await writeFile(index, JSON.stringify(manifest));
console.log(
  'Prepared responsive media for',
  Object.keys(manifest).length - 2,
  'uploads',
);
