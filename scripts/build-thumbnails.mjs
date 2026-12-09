import { readdir, mkdir, stat } from 'node:fs/promises';
import { join, parse } from 'node:path';
import sharp from 'sharp';

const source = new URL('../public/uploads/', import.meta.url).pathname;
const target = new URL('../public/thumbs/', import.meta.url).pathname;
await mkdir(target, { recursive: true });

const files = (await readdir(source)).filter((name) => /\.(png|jpe?g|webp)$/i.test(name));
for (const name of files) {
  const input = join(source, name);
  for (const variant of [
    { suffix: '', width: 720, quality: 76 },
    { suffix: '-small', width: 420, quality: 60 },
  ]) {
    const output = join(target, `${parse(name).name}${variant.suffix}.webp`);
    try {
      if ((await stat(output)).mtimeMs >= (await stat(input)).mtimeMs) continue;
    } catch {}
    await sharp(input)
      .rotate()
      .resize({ width: variant.width, withoutEnlargement: true })
      .webp({ quality: variant.quality, effort: 4 })
      .toFile(output);
  }
}
console.log(`Prepared ${files.length} gallery thumbnails`);
