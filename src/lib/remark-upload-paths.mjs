import { gallerySizes, media } from './media.mjs';
// Convert only safe, repository-local image references. Raw HTML stays inert text.
export function remarkUploadPaths({ base = '/' } = {}) {
  return (tree) => {
    function visit(node) {
      if (node.type === 'html') node.type = 'text';
      if (node.type === 'code' && node.lang === 'gallery') {
        try {
          const group = JSON.parse(node.value);
          if (
            !Array.isArray(group.images) ||
            group.images.length > 9 ||
            !group.images.length
          )
            throw new Error('Invalid gallery');
          if (
            !group.images.every(
              (src) =>
                typeof src === 'string' &&
                /^\/uploads\/[a-zA-Z0-9._-]+$/.test(src),
            )
          )
            throw new Error('Invalid image');
          const layout = ['auto', 'four', 'feature'].includes(group.layout)
            ? group.layout
            : 'auto';
          const aspect = [
            'original',
            'square',
            'landscape',
            'portrait',
          ].includes(group.aspect)
            ? group.aspect
            : 'square';
          const width = [25, 50, 75, 100].includes(group.width)
            ? group.width
            : 100;
          const size =
            Number.isInteger(group.size) &&
            group.size >= 80 &&
            group.size <= 900
              ? group.size
              : null;
          node.type = 'html';
          const pictures = group.images.map((src, i) => {
            const image = media(src, base);
            const sizes = gallerySizes(group.images.length, layout, i, size || 900);
            const source = image.avif
              ? `<source type="image/avif" srcset="${image.avif}" sizes="${sizes}">` : '';
            const responsive = image.webp
              ? `srcset="${image.webp}" sizes="${sizes}" width="${image.width}" height="${image.height}"` : '';
            return `<a href="${image.original}" data-photo aria-label="${i+1}"><picture>${source}<img src="${image.at(720)}" ${responsive} alt="${i+1}" loading="lazy" decoding="async"></picture></a>`;
          });
          node.value = `<div class="gallery gallery-${layout} aspect-${aspect}${group.images.length === 1 ? ` gallery-single inline-photo-width-${width}` : ''}"${group.images.length === 1 && size ? ` style="--inline-photo-size:${size}px"` : ''}>${pictures.join('')}</div>`;
          return;
        } catch {
          /* An invalid gallery remains readable code, never executable HTML. */
        }
      }
      if (
        (node.type === 'image' || node.type === 'link') &&
        typeof node.url === 'string' &&
        node.url.startsWith('/uploads/')
      )
        {
          const item = media(node.url, base);
          node.url = node.type === 'image' ? item.at(1080) : item.original;
          if (node.type === 'image') {
            node.data ??= {};
            node.data.hProperties = {
              loading: 'lazy', decoding: 'async', width: item.width, height: item.height,
              srcSet: item.webp, sizes: item.webp && '(max-width: 900px) 94vw, 900px',
            };
          }
        }
      if (node.children) node.children.forEach(visit);
    }
    visit(tree);
  };
}
