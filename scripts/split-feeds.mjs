import { parse } from 'parse5';
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// Split the final rendered HTML, so Markdown and owner controls have one renderer.
function collect(node, lists) {
  const classes =
    node.attrs?.find((a) => a.name === 'class')?.value.split(' ') || [];
  if (classes.includes('post-list') || classes.includes('moments-feed'))
    lists.push(node);
  for (const child of node.childNodes || []) collect(child, lists);
}
for (const file of await readdir('dist', { recursive: true })) {
  if (!file.endsWith('index.html')) continue;
  const path = join('dist', file);
  const html = await readFile(path, 'utf8');
  const lists = [];
  collect(parse(html, { sourceCodeLocationInfo: true }), lists);
  if (!lists.length) continue;
  let result = html;
  for (const list of lists.reverse()) {
    const children = list.childNodes.filter((n) => n.tagName);
    const moments = children[0]?.tagName === 'section';
    const groups = moments ? children : [list];
    let count = 0;
    const chunks = [];
    for (const group of groups) {
      const rows = group.childNodes.filter((n) => n.tagName === 'article');
      const size = moments ? 4 : 10;
      const first = Math.max(0, size - count);
      count += rows.length;
      for (let i = first; i < rows.length; i += size) {
        const batch = rows.slice(i, i + size);
        const start = batch[0].sourceCodeLocation.startOffset;
        const end = batch.at(-1).sourceCodeLocation.endOffset;
        const fragment = html.slice(start, end);
        const ids = batch.map(
          (n) => n.attrs.find((a) => a.name === 'id')?.value || '',
        );
        const name =
          'feed-' +
          createHash('sha256').update(fragment).digest('hex').slice(0, 16) +
          '.json';
        await writeFile(
          join(dirname(path), name),
          JSON.stringify({ fragment }),
        );
        chunks.push({ start, end, name, ids });
      }
    }
    for (const { start, end, name, ids } of chunks.reverse()) {
      const keys = encodeURIComponent(JSON.stringify(ids));
      const marker = `<span aria-hidden="true" style="display:block" data-feed="${name}" data-ids="${keys}"></span>`;
      result = result.slice(0, start) + marker + result.slice(end);
    }
  }
  if (result === html) continue;
  await writeFile(
    join(dirname(path), 'full.html'),
    html.replace('</head>', '<meta name="robots" content="noindex"></head>'),
  );
  const fallback =
    '<noscript><a href="./full.html">浏览全部 / View all</a></noscript>';
  await writeFile(path, result.replace('</main>', fallback + '</main>'));
}

// The old paginated feed linked here on network failure. Keep hashes intact.
for (const folder of ['moments', 'studio/moments']) {
  await writeFile(
    join('dist', folder, 'full.html'),
    '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><script>location.replace("./"+location.search+location.hash)</script><a href="./">Ethanverse</a>',
  );
}
