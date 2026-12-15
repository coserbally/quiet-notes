import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { mediaOrigin } from '../src/lib/media.mjs';

if (!mediaOrigin) throw Error('Set ETHANVERSE_R2=1 before building and publishing');
const stage = mkdtempSync(join(tmpdir(), 'ethanverse-'));
const manifest = JSON.parse(readFileSync('dist/thumbs/media.json','utf8'));
const assets = new Map();
function add(file, key) {
  if (!/^(intro|thumbs|original)\/[A-Za-z0-9._-]+$/.test(key)) throw Error(key);
  mkdirSync(join(stage,key.split('/')[0]),{recursive:true});
  copyFileSync(file,join(stage,key));
  assets.set(key,file);
}
for (const [path,item] of Object.entries(manifest)) {
  if (!/^\/uploads\/[^/]+\.(png|jpe?g|gif|webp|avif|mp4|webm)$/i.test(path)) continue;
  add('dist'+path,'original/'+item.hash+extname(path).toLowerCase());
  const outputs = (item.variants || []).flatMap(v => [v.webp,v.avif]);
  for (const name of [...outputs,item.poster,item.playback].filter(Boolean))
    add('dist/thumbs/'+name,'thumbs/'+name);
}
const intros = readdirSync('dist/_astro').filter(n=>/^galaxy(-sm|-medium|-portrait|-portrait-lite)?\.[\w-]+\.mp4$/.test(n));
if (intros.length !== 5 || !readFileSync('dist/index.html','utf8').includes(mediaOrigin))
  throw Error('CDN build missing');
for (const name of intros) add('dist/_astro/'+name,'intro/'+name);
console.log(assets.size,'public media objects staged in', stage);
if (process.argv.includes('--dry-run')) process.exit(0);
execFileSync('aws',['s3','sync',stage,'s3://ethanverse-media/ethanverse/',
  '--endpoint-url','https://9aed25cf1d517475c67c943a734bb7ca.r2.cloudflarestorage.com',
  '--size-only','--no-follow-symlinks','--only-show-errors',
  '--cache-control','public,max-age=31536000,immutable'],{stdio:'inherit'});
// Do not release HTML pointing at a broken CDN.
for (const key of [...intros.map(n=>'intro/'+n), ...['avif','webp'].map(ext=>
  [...assets.keys()].find(k=>k.startsWith('thumbs/') && k.endsWith('.'+ext))).filter(Boolean)]) {
  const response = await fetch(mediaOrigin+'/'+key,{headers:{Range:'bytes=0-31'},signal:AbortSignal.timeout(20000)});
  const type = key.endsWith('.mp4') ? 'video/mp4' : 'image/'+extname(key).slice(1);
  if (response.status !== 206 || response.headers.get('content-type') !== type ||
      response.headers.get('content-range') !== 'bytes 0-31/'+statSync(assets.get(key)).size)
    throw Error('CDN validation failed: '+key);
  await response.arrayBuffer();
}
// Keep the small intro, originals used by the editor and site icon as fallbacks.
for (const [key,file] of assets)
  if ((key.startsWith('thumbs/') && key !== 'thumbs/'+manifest.icon) || key.startsWith('intro/galaxy.'))
    unlinkSync(file);
