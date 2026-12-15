// npm run intro -- "/path/to/master.mp4" generates only landscape copies.
import { execFileSync } from 'node:child_process';
import { readFileSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
const master = process.argv[2];
const portrait = 'src/assets/galaxy-portrait.mp4';
const files = ['src/assets/galaxy.mp4', 'src/assets/galaxy-sm.mp4'];
const probe = file => JSON.parse(execFileSync('ffprobe', ['-v','error','-show_streams','-show_format','-of','json',file]));
const source = master || files[0];
if (master && [...files, portrait].some(f => resolve(f) === resolve(master))) throw Error('Keep the master outside the output paths');
const duration = Number(probe(source).format.duration);
function compatible(file, width, vertical = false) {
  const {streams,format} = probe(file);
  const [v] = streams;
  const data = readFileSync(file);
  const moov = data.indexOf('moov');
  const desktop = width === 1920;
  return streams.length === 1 && v.codec_name === 'h264' && v.pix_fmt === 'yuv420p' &&
    (desktop ? /High/.test(v.profile) && v.level <= 50 : /Baseline/.test(v.profile) && v.level <= 31) &&
    (vertical ? v.width === 540 && v.height === 960 :
      v.width <= width && v.height <= (desktop ? 1080 : 720)) &&
    v.avg_frame_rate === (desktop ? '60/1' : '30/1') && moov > 0 && moov < data.indexOf('mdat') &&
    Number(format.duration) > 0 && (vertical || Math.abs(Number(format.duration)-duration) < 0.1);
}
// The separately composed phone film must never be regenerated from the landscape master.
if (!compatible(portrait, 540, true)) throw Error('Invalid 540x960 portrait intro');
const [poster] = probe('src/assets/galaxy-portrait.jpg').streams;
if (poster?.width !== 540 || poster.height !== 960) throw Error('Invalid portrait poster');
const widths = [1920,768];
const stamp = 'src/assets/galaxy.sha256';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
const fingerprint = () => createHash('sha256').update(readFileSync(files[0])).digest('hex');
if (master || !existsSync(stamp) || readFileSync(stamp,'utf8').trim() !== fingerprint() ||
    !files.every((file,i) => existsSync(file) && compatible(file,widths[i]))) {
  const dir = mkdtempSync(resolve(tmpdir(),'intro-'));
  try {
    const outputs = widths.map((width,i) => {
      const out = resolve(dir,i+'.mp4');
      const desktop = i === 0;
      execFileSync('ffmpeg',['-v','error','-i',source,'-map','0:v:0','-an',
        '-vf',`fps=${desktop ? 60 : 30},scale=${width}:${desktop ? 1080 : 432}:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1`,
        '-c:v','libx264','-profile:v',desktop?'high':'baseline','-level:v',desktop?'5.0':'3.1','-pix_fmt','yuv420p',
        '-g',desktop?'120':'60','-crf',desktop?'20':'30','-maxrate',desktop?'12000k':'300k','-bufsize',desktop?'24000k':'300k',
        '-preset','slow','-movflags','+faststart',out]);
      if (!compatible(out,width)) throw Error('Intro validation failed');
      return out;
    });
    execFileSync('ffmpeg',['-v','error','-i',outputs[0],'-frames:v','1',resolve(dir,'poster.jpg')]);
    if (!master) {
      const backup = resolve(mkdtempSync(resolve(tmpdir(),'intro-source-')), 'source.mp4');
      copyFileSync(source, backup);
      console.log('Original intro retained at', backup);
    }
    outputs.forEach((out,i) => copyFileSync(out,files[i]));
    copyFileSync(resolve(dir,'poster.jpg'),'src/assets/galaxy-poster.jpg');
    writeFileSync(stamp,fingerprint()+'\n');
  } finally { rmSync(dir,{recursive:true,force:true}); }
}

// Derived renditions stay local to each build. Preserve the portrait composition.
for (const [input, name, size, rate, fps] of [
  [files[0], 'medium', '1280:720', 2200, 60],
  [portrait, 'portrait-lite', '360:640', 220, 30],
]) {
  const output = 'src/assets/galaxy-' + name + '.mp4';
  const key = createHash('sha256').update(readFileSync(input))
    .update(JSON.stringify([size, rate, fps, 'v1'])).digest('hex');
  if (existsSync(output) && existsSync(output + '.sha256') &&
      readFileSync(output + '.sha256', 'utf8') === key) continue;
  const dir = mkdtempSync(resolve(tmpdir(), 'intro-'));
  try {
    const file = resolve(dir, 'clip.mp4');
    execFileSync('ffmpeg', ['-v','error','-i',input,'-map','0:v:0','-an',
      '-vf','scale='+size+':flags=lanczos,setsar=1','-c:v','libx264',
      '-pix_fmt','yuv420p','-profile:v',fps === 60 ? 'high' : 'baseline',
      '-preset','fast','-crf','23','-maxrate',rate+'k','-bufsize',rate+'k',
      '-g',String(fps*2),'-movflags','+faststart',file]);
    const [stream] = probe(file).streams;
    if (stream.avg_frame_rate !== fps+'/1' ||
        Math.abs(Number(stream.duration)-Number(probe(input).format.duration)) > 0.05)
      throw Error('Intro timing mismatch: '+name);
    copyFileSync(file,output);
    writeFileSync(output+'.sha256',key);
  } finally { rmSync(dir,{recursive:true,force:true}); }
}

// Mux the shared score into every rendition without re-encoding the picture.
// Keep the small tiers within their playback budgets on slow connections.
const audio = 'src/assets/galaxy.m4a';
const soundDir = 'src/assets/intro-sound';
mkdirSync(soundDir, {recursive: true});
for (const suffix of ['', '-medium', '-sm', '-portrait', '-portrait-lite']) {
  const name = 'galaxy' + suffix + '.mp4';
  const output = resolve(soundDir, name);
  const compact = ['-sm', '-portrait', '-portrait-lite'].includes(suffix);
  execFileSync('ffmpeg', ['-v','error','-y','-i','src/assets/'+name,'-i',audio,
    '-map','0:v:0','-map','1:a:0','-c:v','copy',
    ...(compact ? ['-c:a','aac','-b:a',suffix === '-portrait-lite' ? '48k' : '80k'] : ['-c:a','copy']),
    '-movflags','+faststart',output]);
  const [picture, sound] = probe(output).streams;
  if (sound?.codec_name !== 'aac' || sound.channels !== 2 ||
      Math.abs(Number(sound.duration) - Number(picture.duration)) > 0.05)
    throw Error('Invalid intro soundtrack: '+name);
}
