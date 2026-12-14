// npm run intro -- "/path/to/master.mp4" generates both web copies.
import { execFileSync } from 'node:child_process';
import { readFileSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
const master = process.argv[2];
const files = ['src/assets/galaxy.mp4', 'src/assets/galaxy-sm.mp4'];
const probe = file => JSON.parse(execFileSync('ffprobe', ['-v','error','-show_streams','-show_format','-of','json',file]));
const source = master || files[0];
if (master && files.some(f => resolve(f) === resolve(master))) throw Error('Keep the master outside the output paths');
const duration = Number(probe(source).format.duration);
function compatible(file, width) {
  const {streams,format} = probe(file);
  const [v] = streams;
  const data = readFileSync(file);
  const moov = data.indexOf('moov');
  return streams.length === 1 && v.codec_name === 'h264' && v.pix_fmt === 'yuv420p' &&
    /Baseline/.test(v.profile) && v.level <= 31 && v.width <= width && v.height <= 720 &&
    v.avg_frame_rate === '30/1' && moov > 0 && moov < data.indexOf('mdat') &&
    duration > 0 && Math.abs(Number(format.duration)-duration) < 0.1;
}
const widths = [1280,768];
const stamp = 'src/assets/galaxy.sha256';
import { createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
const fingerprint = () => createHash('sha256').update(readFileSync(files[0])).digest('hex');
if (master || !existsSync(stamp) || readFileSync(stamp,'utf8').trim() !== fingerprint() ||
    !files.every((file,i) => existsSync(file) && compatible(file,widths[i]))) {
  const dir = mkdtempSync(resolve(tmpdir(),'intro-'));
  try {
    const outputs = widths.map((width,i) => {
      const out = resolve(dir,i+'.mp4');
      execFileSync('ffmpeg',['-v','error','-i',source,'-map','0:v:0','-an',
        '-vf',`fps=30,scale=${width}:${i ? 432 : 720}:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1`,
        '-c:v','libx264','-profile:v','baseline','-level:v','3.1','-pix_fmt','yuv420p',
        '-g','60','-crf',i?'29':'28','-maxrate',i?'800k':'1800k','-bufsize',i?'800k':'1800k',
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
