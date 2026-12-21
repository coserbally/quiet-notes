import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, realpathSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
process.umask(0o077);
const dest = join(
  homedir(),
  'Ethanverse-backups',
  new Date().toISOString().replaceAll(':', '-'),
);
mkdirSync(dest, { recursive: true, mode: 0o700 });
if (realpathSync(dest).startsWith(realpathSync('.') + '/'))
  throw Error('Backup must be outside checkout');
execFileSync('git', [
  'archive',
  '-o',
  join(dest, 'history.tar'),
  'HEAD',
  'src/content',
  'public/uploads',
  'src/data',
  '.pages.yml',
  'worker/wrangler.jsonc',
]);
const kv = (...args) =>
  execFileSync(
    'node_modules/.bin/wrangler',
    [
      'kv',
      'key',
      ...args,
      '--remote',
      '--config',
      'worker/wrangler.jsonc',
      '--binding',
      'STORAGE',
    ],
    { maxBuffer: 32 * 1024 * 1024, encoding: 'utf8', stdio: 'pipe' },
  );
const data = [];
try {
  const keys = JSON.parse(kv('list', '--prefix', 'private:moments:'));
  for (const { name } of keys) {
    if (!/^private:moments:[\w-]+$/.test(name)) throw Error();
    const value = kv('get', name, '--text');
    const row = JSON.parse(value);
    if (row.kind !== 'moments' || 'private:moments:' + row.id !== name)
      throw Error();
    data.push({ key: name, value });
  }
} catch {
  throw Error(
    'KV backup incomplete. Verify credentials and storage permissions before migration.',
  );
}
writeFileSync(join(dest, 'private-kv.json'), JSON.stringify(data));
writeFileSync(
  join(dest, 'SHA256'),
  ['history.tar', 'private-kv.json']
    .map(
      (n) =>
        createHash('sha256')
          .update(readFileSync(join(dest, n)))
          .digest('hex') +
        '  ' +
        n +
        '\n',
    )
    .join(''),
);
console.log(dest);
