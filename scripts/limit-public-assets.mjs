// Publish only files referenced by public content. Never modify originals or backups.
import { readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { parse } from 'yaml';
// The magazine composer also uses this cover before any post references it.
const allowed = new Set(['/uploads/default-life.jpg']);
function remember(text) {
  for (const path of text.match(/\/uploads\/[\w.-]+/g) || []) allowed.add(path);
}
for (const name of ['site', 'room'])
  remember(readFileSync('src/data/' + name + '.json', 'utf8'));
for (const group of ['posts', 'moments']) {
  if (group === 'moments' && process.env.PUBLIC_ARCHIVE_LIVE === '1') continue;
  for (const file of readdirSync('src/content/' + group, { recursive: true })) {
    if (!file.endsWith('.md')) continue;
    const raw = readFileSync(
      'src/content/' + group + '/' + file,
      'utf8',
    ).replaceAll('\r\n', '\n');
    const meta = parse(raw.match(/^---\n([\s\S]*?)\n---/)[1]);
    if (group === 'posts' ? !meta.draft : meta.published === true)
      remember(raw);
  }
}
const manifest = JSON.parse(readFileSync('dist/thumbs/media.json', 'utf8'));
for (const key of Object.keys(manifest))
  if (key.startsWith('/uploads/') && !allowed.has(key)) delete manifest[key];
const keep = new Set([manifest.icon, 'media.json']);
for (const value of Object.values(manifest)) {
  for (const v of value.variants || []) {
    keep.add(v.webp);
    keep.add(v.avif);
  }
  keep.add(value.poster);
  keep.add(value.playback);
}
for (const name of readdirSync('dist/thumbs'))
  if (!keep.has(name)) unlinkSync('dist/thumbs/' + name);
for (const name of readdirSync('dist/uploads'))
  if (!allowed.has('/uploads/' + name)) unlinkSync('dist/uploads/' + name);
writeFileSync('dist/thumbs/media.json', JSON.stringify(manifest));
