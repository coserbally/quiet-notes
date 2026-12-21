import { readFileSync, writeFileSync } from 'node:fs';
const config = JSON.parse(readFileSync('worker/wrangler.jsonc', 'utf8'));
const local = process.argv.includes('--local');
const db = local
  ? '00000000-0000-0000-0000-000000000001'
  : process.env.ARCHIVE_D1_ID;
if (!db || !/^[-a-f0-9]{36}$/.test(db))
  throw Error('Set ARCHIVE_D1_ID or use --local');
config.d1_databases = [
  {
    binding: 'ARCHIVE',
    database_name: 'ethanverse-archive',
    database_id: db,
    migrations_dir: 'migrations',
  },
];
config.r2_buckets.push({ binding: 'VAULT', bucket_name: 'ethanverse-vault' });
if (local) {
  config.vars.SITE_URL = 'http://127.0.0.1:48277';
  config.vars.API_URL = 'http://127.0.0.1:8787';
  delete config.ai;
  delete config.send_email;
}
writeFileSync(
  'worker/archive.' + (local ? 'local' : 'remote') + '.jsonc',
  JSON.stringify(config, null, 2),
);
