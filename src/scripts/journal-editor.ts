import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import DragHandle from '@tiptap/extension-drag-handle';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import TurndownService from 'turndown';

export type JournalPhoto = { url: string; path?: string | null };

const normalized = (src: string) => {
  try {
    return new URL(src, location.href).href;
  } catch {
    return src;
  }
};

function photoIndex(photos: JournalPhoto[], src: string) {
  return photos.findIndex(
    (photo) => normalized(photo.url) === normalized(src) || photo.path === src,
  );
}

function articleHtml(body: string, photos: JournalPhoto[]) {
  const container = document.createElement('div');
  container.innerHTML = DOMPurify.sanitize(
    marked.parse(body, { async: false, breaks: true }),
  );
  const used = new Set<number>();
  container.querySelectorAll('pre > code.language-gallery').forEach((code) => {
    try {
      const group = JSON.parse(code.textContent || '');
      if (!Array.isArray(group.images)) return;
      const images = group.images.map((reference: string) => {
        const index = /^upload:\d+$/.test(reference)
          ? Number(reference.slice(7))
          : photos.findIndex((photo) => photo.path === reference);
        if (index < 0 || !photos[index]) return null;
        used.add(index);
        const image = document.createElement('img');
        image.src = photos[index].url;
        image.alt = '';
        const size =
          Number(group.size) ||
          ([25, 50, 75, 100].includes(group.width)
            ? Math.round((900 * group.width) / 100)
            : 590);
        image.width = Math.min(900, Math.max(80, size));
        return image;
      });
      if (images.some((image: HTMLImageElement | null) => !image)) return;
      code.parentElement?.replaceWith(...(images as HTMLImageElement[]));
    } catch {
      /* Leave malformed code visible. */
    }
  });
  container.querySelectorAll('img').forEach((image) => {
    const index = photoIndex(photos, image.src);
    if (index >= 0) used.add(index);
  });
  photos.forEach((photo, index) => {
    if (used.has(index)) return;
    const image = document.createElement('img');
    image.src = photo.url;
    image.alt = '';
    image.width = 590;
    container.append(image);
  });
  return container.innerHTML;
}

export function createJournalEditor(
  element: HTMLElement,
  body: string,
  getPhotos: () => JournalPhoto[],
  onChange: (body: string, used: Set<number>) => void,
) {
  const turndown = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
  });
  const serialize = (editor: Editor) => {
    const photos = getPhotos();
    const used = new Set<number>();
    turndown.addRule('journal-photo', {
      filter: 'img',
      replacement: (_content, node) => {
        const image = node as HTMLImageElement;
        const index = photoIndex(photos, image.getAttribute('src') || '');
        if (index < 0) return `![image](${image.getAttribute('src') || ''})`;
        used.add(index);
        const reference = photos[index].path || `upload:${index}`;
        const size = Math.min(
          900,
          Math.max(80, Math.round(Number(image.getAttribute('width')) || 590)),
        );
        return `\n\n\`\`\`gallery\n${JSON.stringify({ images: [reference], size })}\n\`\`\`\n\n`;
      },
    });
    const markdown = turndown.turndown(editor.getHTML());
    onChange(markdown, used);
  };
  const editor = new Editor({
    element,
    extensions: [
      StarterKit,
      Image.configure({
        allowBase64: true,
        resize: {
          enabled: true,
          directions: ['bottom-right'],
          minWidth: 80,
          minHeight: 50,
          alwaysPreserveAspectRatio: true,
        },
      }),
      DragHandle.configure({
        render: () => {
          const handle = document.createElement('div');
          handle.className = 'journal-drag-handle';
          handle.textContent = '⋮⋮';
          handle.title = '拖动调整位置 / Drag to move';
          return handle;
        },
      }),
    ],
    content: articleHtml(body, getPhotos()),
    onUpdate: ({ editor }) => serialize(editor),
  });
  const scrollHost = element.closest<HTMLDialogElement>('#composer');
  let manualScrollUntil = 0;
  let followFrame = 0;
  const pauseFollowing = () => { manualScrollUntil = performance.now() + 1500; };
  const followCaret = () => {
    if (!scrollHost || window.innerWidth <= 760 || performance.now() < manualScrollUntil) return;
    if (!editor.isFocused || !editor.state.selection.empty) return;
    const caret = editor.view.coordsAtPos(editor.state.selection.head);
    const viewport = scrollHost.getBoundingClientRect();
    const top = viewport.top + viewport.height / 3;
    const bottom = viewport.top + viewport.height * 2 / 3;
    if (caret.top >= top && caret.bottom <= bottom) return;
    const target = scrollHost.scrollTop + caret.top - (viewport.top + viewport.height / 2);
    scrollHost.scrollTop = Math.max(0, Math.min(target, scrollHost.scrollHeight - scrollHost.clientHeight));
  };
  const onInput = () => {
    cancelAnimationFrame(followFrame);
    followFrame = requestAnimationFrame(followCaret);
  };
  element.addEventListener('input', onInput);
  scrollHost?.addEventListener('wheel', pauseFollowing, { passive: true });
  scrollHost?.addEventListener('touchmove', pauseFollowing, { passive: true });
  return {
    insertPhoto(photo: JournalPhoto) {
      editor
        .chain()
        .focus()
        .setImage({ src: photo.url, alt: '', width: 590 } as any)
        .run();
    },
    insertText(value: string) {
      editor.chain().focus().insertContent(value).run();
    },
    format(kind: string) {
      const chain = editor.chain().focus();
      switch (kind) {
        case 'heading':
          chain.toggleHeading({ level: 2 }).run();
          break;
        case 'bold':
          chain.toggleBold().run();
          break;
        case 'italic':
          chain.toggleItalic().run();
          break;
        case 'quote':
          chain.toggleBlockquote().run();
          break;
        case 'list':
          chain.toggleBulletList().run();
          break;
      }
    },
    focus() {
      editor.commands.focus();
    },
    destroy() {
      cancelAnimationFrame(followFrame);
      element.removeEventListener('input', onInput);
      scrollHost?.removeEventListener('wheel', pauseFollowing);
      scrollHost?.removeEventListener('touchmove', pauseFollowing);
      editor.destroy();
    },
  };
}
