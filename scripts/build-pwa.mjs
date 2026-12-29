import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import ts from 'typescript';

// Generate the worker after Astro has fingerprinted the public app shell.
// No feeds, uploads, user pages, or runtime API responses belong in this list.
const paths = new Set([
  '',
  'universe/',
  'offline/',
  'app-icon.png',
  'favicon.png',
  'apple-touch-icon.png',
  'manifest.webmanifest',
]);
const { icon } = JSON.parse(readFileSync('dist/thumbs/media.json', 'utf8'));
if (/^[a-f0-9]+\.webp$/.test(icon)) paths.add('thumbs/' + icon);
const files = readdirSync('dist/_astro');
const source = readFileSync('scripts/pwa-worker.js', 'utf8');
const hash = createHash('sha256').update(source);
for (const path of paths) {
  const page = !path || path.endsWith('/');
  const content = readFileSync('dist/' + path + (page ? 'index.html' : ''));
  hash.update(path).update(content);
  if (!page && !path.endsWith('.js')) continue;
  const text = content.toString();
  if (!page) {
    const js = ts.createSourceFile(path, text, ts.ScriptTarget.Latest);
    for (const statement of js.statements) {
      if (
        !ts.isImportDeclaration(statement) &&
        !ts.isExportDeclaration(statement)
      )
        continue;
      const specifier = statement.moduleSpecifier?.text;
      if (specifier?.startsWith('./') && files.includes(specifier.slice(2))) {
        paths.add('_astro/' + specifier.slice(2));
      }
    }
  }
  for (const name of files) {
    // Include static imports and the planet renderer, not lazy editor bundles.
    if (!text.includes(name)) continue;
    if (
      /^(home-landscape|home-star-trails|sky|life|thoughts|room|journey)\..*\.webp$/.test(
        name,
      ) ||
      (name.endsWith('.js') && (page || name.startsWith('orbit.')))
    ) {
      paths.add('_astro/' + name);
    }
  }
}

const version = hash.digest('hex').slice(0, 16);
writeFileSync(
  'dist/sw.js',
  'const version = ' +
    JSON.stringify(version) +
    ';\n' +
    'const shell = ' +
    JSON.stringify([...paths]) +
    ';\n' +
    source,
);
console.log('Ethanverse offline shell:', paths.size, 'resources');
