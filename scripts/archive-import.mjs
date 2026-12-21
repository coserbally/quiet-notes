// Run only from a trusted workstation. Local Wrangler state must remain ignored by Git.
import {
  readFileSync,
  readdirSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  realpathSync,
} from 'node:fs';
import { join, resolve, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { parse } from 'yaml';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { DatabaseSync } from 'node:sqlite';
import { mime, localDay } from '../worker/src/archive.ts';
const kv = realpathSync(process.argv[2]);
if (kv.startsWith(resolve('.') + '/'))
  throw Error('Move the KV backup outside the repository');
const mode = process.argv[3] || '--check';
if (!['--check', '--local', '--remote'].includes(mode))
  throw Error('Unknown target');
const records = [];
for (const f of readdirSync('src/content/moments').filter((f) =>
  f.endsWith('.md'),
)) {
  const raw = readFileSync('src/content/moments/' + f, 'utf8').replaceAll(
    '\r\n',
    '\n',
  );
  const [, front, body] = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const record = parse(front);
  if (record.published === true)
    records.push({
      id: basename(f, '.md'),
      record: { ...record, body: body.replace(/^\n/, '').replace(/\n$/, '') },
      visibility: 'public',
    });
}
for (const item of JSON.parse(readFileSync(kv, 'utf8'))) {
  const note = JSON.parse(item.value);
  if (item.key !== 'private:moments:' + note.id || note.kind !== 'moments')
    throw Error('Invalid KV backup');
  records.push({ ...note, visibility: 'private' });
}
const temp = mkdtempSync(join(tmpdir(), 'archive-'));
const files = new Map();
const hash = (b) => createHash('sha256').update(b).digest('hex');
const quote = (s) => "'" + String(s).replaceAll("'", "''") + "'";
const add = (b, id) => {
  const type = mime(b),
    key = hash(Buffer.concat([Buffer.from(id), b]));
  files.set(key, { type, b });
  return { key, type };
};
function read(path, upload) {
  if (upload) return Buffer.from(upload.data, 'base64');
  if (!/^\/uploads\/[\w.-]+$/.test(path)) throw Error('Unsafe media path');
  return readFileSync('public' + path);
}
try {
  const local = new DatabaseSync(':memory:');
  local.exec(readFileSync('worker/migrations/0001_archive.sql', 'utf8'));
  local.exec(readFileSync('worker/migrations/0002_asset_index.sql', 'utf8'));
  const lines = [];
  for (const { record: r, id, visibility, uploads, videoUpload } of records) {
    if (!/^[\w-]+$/.test(id)) throw Error('Invalid id');
    const media = [];
    for (const [i, path] of r.images.entries()) {
      const b = read(
        path,
        uploads?.find((x) => x.index === i),
      );
      const thumb = await sharp(b)
        .rotate()
        .resize({ width: 720, withoutEnlargement: true })
        .webp()
        .toBuffer();
      media.push({ ...add(b, id), thumb: add(thumb, id).key });
    }
    if (r.video || videoUpload) media.push(add(read(r.video, videoUpload), id));
    const date = new Date(r.date).toISOString();
    const values = [
      id,
      date,
      localDay(date),
      r.body,
      r.place || '',
      r.tags?.join(', ') || '',
      JSON.stringify(media),
      visibility,
      'legacy',
      hash(id + date + JSON.stringify(media)),
    ];
    const sql =
      'INSERT INTO notes(id,date,day,body,place,tags,media,visibility,source,version) VALUES(' +
      values.map(quote).join(',') +
      ');';
    local.exec(sql);
    lines.push(sql.replace('INSERT INTO', 'INSERT OR IGNORE INTO'));
    const saved = local.prepare('SELECT * FROM notes WHERE id=?').get(id);
    if (
      saved.body !== r.body ||
      saved.date !== date ||
      saved.visibility !== visibility ||
      JSON.parse(saved.media).some(
        (m) =>
          !files.has(m.key) ||
          (m.type.startsWith('image/') && !files.has(m.thumb)),
      )
    )
      throw Error('Readback mismatch');
  }
  if (
    local.prepare('SELECT count(*) n FROM archive_assets').get().n !==
    files.size
  )
    throw Error('Media index mismatch');
  console.log(
    'Verified',
    records.length,
    'entries,',
    files.size,
    'media objects,',
    records.filter((n) => n.visibility === 'public').length,
    'public.',
  );
  if (mode !== '--check') {
    const config = 'worker/archive.' + mode.slice(2) + '.jsonc';
    const cli = (...args) =>
      execFileSync(
        'node_modules/.bin/wrangler',
        [...args, '--config', config, mode],
        { stdio: 'pipe' },
      );
    for (const [key, { type, b }] of files) {
      const f = join(temp, 'asset');
      writeFileSync(f, b, { mode: 0o600 });
      cli(
        'r2',
        'object',
        'put',
        'ethanverse-vault/' + key,
        '--file',
        f,
        '--content-type',
        type,
      );
    }
    const path = join(temp, 'import.sql');
    writeFileSync(path, lines.join('\n'), { mode: 0o600 });
    cli('d1', 'execute', 'ARCHIVE', '--file', path, '--yes');
    const result = JSON.parse(
      cli(
        'd1',
        'execute',
        'ARCHIVE',
        '--command',
        "SELECT visibility,count(*) AS total FROM notes WHERE source='legacy' GROUP BY visibility",
        '--json',
      ).toString(),
    )[0].results;
    for (const visibility of ['private', 'public'])
      if (
        (result.find((x) => x.visibility === visibility)?.total || 0) !==
        records.filter((n) => n.visibility === visibility).length
      )
        throw Error('Import totals differ');
    console.log('Verified imported counts', mode);
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
