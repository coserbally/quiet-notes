// One-time import for legacy Markdown only. Never run this as part of publishing:
// a newly written essay requires an explicit selection by its author.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { parse } from 'yaml';
import { join } from 'node:path';
import { media } from '../src/lib/media.mjs';

const root = 'src/content/posts';
const entries = [];
for (const name of await readdir(root)) {
  if (!name.endsWith('.md')) continue;
  const file = join(root, name);
  const text = await readFile(file, 'utf8');
  const parts = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!parts) throw Error('Missing front matter: ' + file);
  const data = parse(parts[1]);
  if (data.category === 'life' && !data.draft)
    entries.push({ file, text, data, body: text.slice(parts[0].length) });
}

// The site's own published photography, reviewed by subject. For articles
// without photos use only these landscapes/still lifes, not unrelated portraits.
const subjects = {
  '5355c267': '清晨 早起 日常 晨光 校园 生活 青春 树 夏天 未来 成长',
  '33fdc219': '黄昏 海 暮色 离别 远方 日落 晚霞 夕阳 回忆 故乡',
  '1b93f5d8': '夜 海 天空 梦 星空 独处 心事 思考 雨 孤独',
  '4be74893': '食 早餐 餐 饭 美食 旅行 假期 咖啡 家乡',
};
const articleSubjects = {
  db1cd6a5: '研学 老师 兼职 学生 教室 上课 授课',
  ea7e34ca: '港大 香港 大学 校园 参观 肖像',
};
const library = [];
for (const name of await readdir('src/content/moments')) {
  if (!name.endsWith('.md')) continue;
  const text = await readFile(join('src/content/moments', name), 'utf8');
  const meta = parse(text.split(/^---\s*$/m)[1]);
  if (meta.published)
    for (const path of meta.images || [])
      if (subjects[path.slice(9, 17)]) library.push(path);
}
const used = new Set(entries.map((e) => e.data.cover).filter(Boolean));
for (const { file, text, data, body } of entries) {
  if (data.cover) continue;
  const own = [
    ...new Set([
      ...(data.images || []),
      ...(body.match(/\/uploads\/[\w.-]+\.(?:jpe?g|png|webp|avif|gif)/gi) ||
        []),
    ]),
  ].filter((path) => media(path).width);
  const candidates = own.length
    ? own
    : library.filter((path) => !used.has(path) && media(path).width >= 1000);
  function score(path) {
    const key = path.slice(9, 17);
    const terms = (subjects[key] || articleSubjects[key] || '')
      .split(' ')
      .filter(Boolean);
    return terms.reduce(
      (sum, term) =>
        sum +
        (data.title.includes(term) ? 5 : 0) +
        (body.includes(term) ? 1 : 0),
      0,
    );
  }
  const cover = candidates.sort((a, b) => score(b) - score(a))[0];
  if (!cover)
    throw Error('No unused full-resolution image available for ' + file);
  used.add(cover);
  // Edit only the YAML header. Even a Markdown example containing "cover:"
  // must remain byte-for-byte intact.
  const header = text.slice(0, text.length - body.length);
  const field = 'cover: ' + JSON.stringify(cover);
  const next =
    (/^cover:/m.test(header)
      ? header.replace(/^cover:[^\r\n]*/m, field)
      : header.replace(/^---(\r?\n)/, (_, nl) => '---' + nl + field + nl)) +
    body;
  console.log(file, cover);
  if (process.argv.includes('--write')) await writeFile(file, next);
}
