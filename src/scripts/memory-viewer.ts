import type { Asset, Note } from '../lib/archive';
import '../styles/memory-viewer.css';

type ViewerOptions = {
  tr: (zh: string, en: string) => string;
  media: (key: string) => Promise<string>;
  load: (index: number) => Promise<Note>;
  count: number;
  controls: (note: Note) => HTMLElement;
  onChange?: (index: number | null) => void;
};

function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  text = '',
) {
  const elem = document.createElement(tag);
  elem.className = cls;
  elem.textContent = text;
  return elem;
}
function button(name: string, label: string, activate: () => void) {
  const b = node('button', name);
  b.type = 'button';
  b.title = label;
  b.ariaLabel = label;
  b.onclick = activate;
  return b;
}

const motion = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = 'cubic-bezier(.2,.72,.16,1)';

// Animate the same photograph from a potentially cropped thumbnail, keeping
// its proportions throughout. No measurement of the page during playback.
function enlarge(img: HTMLImageElement, from: DOMRect) {
  const to = img.getBoundingClientRect();
  if (
    !motion() ||
    !from.width ||
    !from.height ||
    !to.width ||
    !to.height ||
    from.bottom < 0 ||
    from.top > innerHeight ||
    from.right < 0 ||
    from.left > innerWidth
  )
    return;
  const scale = Math.max(from.width / to.width, from.height / to.height);
  const insetX = (to.width - from.width / scale) / 2;
  const insetY = (to.height - from.height / scale) / 2;
  const dx = from.left - to.left - insetX * scale;
  const dy = from.top - to.top - insetY * scale;
  img.animate(
    [
      {
        transform: `translate(${dx}px, ${dy}px) scale(${scale})`,
        clipPath: `inset(${insetY}px ${insetX}px)`,
      },
      { transform: 'none', clipPath: 'inset(0)' },
    ],
    { duration: 570, easing: ease },
  );
}

export function createViewer({
  tr,
  media,
  load,
  count,
  controls,
  onChange,
}: ViewerOptions) {
  const dialog = node('dialog', 'memory-viewer');
  dialog.id = 'memory-viewer';
  dialog.ariaLabel = tr('时光档案', 'Time Archive');
  const bar = node('div', 'mv-bar');
  const viewport = node('div', 'mv-scroll');
  const step = node('span', 'mv-count');
  step.setAttribute('aria-live', 'polite');
  const prev = button('mv-left', tr('上一段记忆', 'Previous memory'), () =>
    move(-1),
  );
  const next = button('mv-right', tr('下一段记忆', 'Next memory'), () =>
    move(1),
  );
  const dismiss = button('mv-close', tr('关闭', 'Close'), () => dialog.close());
  dismiss.autofocus = true;
  const nav = node('div', 'mv-nav');
  nav.append(prev, step, next);
  bar.append(node('span', 'mv-label', dialog.ariaLabel), nav, dismiss);
  dialog.append(bar, viewport);
  document.body.append(dialog);

  let index = -1;
  let turn = 0;
  let trigger: HTMLElement | null = null;
  const stop = () =>
    viewport
      .querySelectorAll('video,audio')
      .forEach((player) => (player as HTMLMediaElement).pause());

  function album(
    assets: Asset[],
    original?: HTMLImageElement,
    initial?: number,
  ) {
    const area = node('div', 'mv-album');
    const stage = node('div', 'mv-stage');
    const pager = node('div', 'mv-nav mv-frames');
    const ordinal = node('span', 'mv-count');
    let current = 0;
    const back = button(
      'mv-left',
      tr('上一个附件', 'Previous attachment'),
      () => show(current - 1),
    );
    const forward = button(
      'mv-right',
      tr('下一个附件', 'Next attachment'),
      () => show(current + 1),
    );
    pager.append(back, ordinal, forward);
    area.append(stage);
    if (assets.length > 1) area.append(pager);

    function show(i: number, source?: HTMLImageElement) {
      current = (i + assets.length) % assets.length;
      const asset = assets[current];
      const kind = asset.type.startsWith('image/')
        ? tr('照片', 'Photo')
        : asset.type.startsWith('video/')
          ? tr('视频', 'Video')
          : tr('录音', 'Audio');
      ordinal.textContent =
        kind + '   ' + (current + 1) + '   /   ' + assets.length;
      stop();
      stage.classList.remove('mv-zoom');
      const slot = node('div', 'mv-slot');
      stage.replaceChildren(slot);

      function error() {
        const retry = button(
          'mv-retry',
          tr('加载失败，重试', 'Could not load. Retry'),
          () => show(current),
        );
        retry.textContent = retry.title;
        slot.replaceChildren(retry);
      }
      if (!asset.type.startsWith('image/')) {
        const isVideo = asset.type.startsWith('video/');
        const player = node(isVideo ? 'video' : 'audio', 'mv-player');
        player.controls = true;
        player.preload = 'none';
        player.setAttribute('playsinline', '');
        const play = button(
          'mv-play',
          isVideo
            ? tr('播放视频', 'Play video')
            : tr('播放录音', 'Play recording'),
          async () => {
            play.disabled = true;
            play.textContent = tr('正在载入…', 'Loading…');
            try {
              const url = await media(asset.key);
              if (!slot.isConnected) return;
              player.onerror = () => {
                const link = node(
                  'a',
                  'mv-link',
                  tr('无法播放，下载原文件', 'Download original file'),
                );
                link.href = url;
                link.download = asset.key;
                slot.replaceChildren(link);
              };
              player.src = url;
              slot.replaceChildren(player);
              // A slow request can outlive the transient activation on iOS.
              void player.play().catch(() => {});
            } catch {
              error();
            }
          },
        );
        play.textContent = play.title;
        slot.append(play);
        return;
      }

      const img = node('img', 'mv-still');
      img.alt = tr('记录照片 ', 'Archive photograph ') + (current + 1);
      const from = source?.getBoundingClientRect();
      const preview = source?.naturalWidth ? source.currentSrc : '';
      const loading = node('span', 'mv-loading', tr('正在载入…', 'Loading…'));
      if (!preview) slot.append(loading);
      function fit(image: HTMLImageElement) {
        img.style.setProperty(
          '--ratio',
          String(image.naturalWidth / image.naturalHeight),
        );
      }
      const toggle = () => {
        const zoom = stage.classList.toggle('mv-zoom');
        img.setAttribute('aria-pressed', String(zoom));
        stage.scrollTo(0, 0);
      };
      img.tabIndex = 0;
      img.role = 'button';
      img.setAttribute('aria-label', tr('切换照片大小', 'Toggle photo zoom'));
      img.setAttribute('aria-pressed', 'false');
      img.onclick = toggle;
      img.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle();
        }
      };
      slot.append(img);
      if (preview && from) {
        if (source) fit(source);
        img.src = preview;
        void img
          .decode()
          .then(() => {
            if (img.isConnected) enlarge(img, from);
          })
          .catch(() => {});
      }
      // Only fetch the active original. Browsing a group never preloads
      // private audio or video, nor starts offscreen playback.
      void media(asset.key)
        .then(async (url) => {
          if (!slot.isConnected) return;
          const full = new Image();
          full.src = url;
          await full.decode();
          if (!slot.isConnected) return;
          loading.remove();
          fit(full);
          img.src = url;
        })
        .catch(() => {
          if (!slot.isConnected) return;
          if (!preview) error();
          else {
            const retry = button(
              'mv-retry',
              tr('重新加载原图', 'Retry original'),
              () => show(current),
            );
            retry.textContent = retry.title;
            stage.append(retry);
          }
        });
    }
    const first = original
      ? assets.findIndex((asset) => asset.type.startsWith('image/'))
      : 0;
    show(initial ?? Math.max(0, first), original);
    return area;
  }

  function render(note: Note, source?: HTMLImageElement, initial?: number) {
    const date = new Date(note.date);
    const layout = node('div', 'mv-layout');
    const copy = node('div', 'mv-copy');
    const stamp = node('time', 'mv-time');
    stamp.dateTime = note.date;
    const timeZone = 'Asia/Shanghai';
    const locale = tr('zh-CN', 'en-GB');
    stamp.textContent =
      date.toLocaleDateString(locale, { timeZone, weekday: 'long' }) +
      '　·　' +
      date.toLocaleTimeString('en-GB', {
        timeZone,
        hour: '2-digit',
        minute: '2-digit',
      });
    copy.append(
      stamp,
      node(
        'h2',
        'mv-date',
        date.toLocaleDateString(locale, {
          timeZone,
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        }),
      ),
    );
    const meta = [
      note.place,
      note.mood,
      note.opensOn
        ? tr('胶囊开启于 ', 'Capsule opened on ') + note.opensOn
        : '',
    ].filter(Boolean);
    if (meta.length) copy.append(node('p', 'mv-meta', meta.join('　·　')));
    if (note.body) copy.append(node('p', 'mv-body', note.body));
    if (/^https?:\/\//i.test(note.link)) {
      const link = node('a', 'mv-link', note.link);
      link.href = note.link;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      copy.append(link);
    }
    const tags = [
      note.category,
      note.tags.replace(/\bqzone-[a-f0-9]{32}\b/gi, '').trim(),
    ].filter(Boolean);
    if (tags.length) copy.append(node('p', 'mv-tags', tags.join('　·　')));
    const tools = controls(note);
    tools.classList.add('mv-tools');
    copy.append(tools);
    if (note.media.length) layout.append(album(note.media, source, initial));
    else layout.classList.add('mv-writing');
    layout.append(copy);
    viewport.replaceChildren(layout);
    viewport.scrollTop = 0;
  }

  async function open(
    position: number,
    source?: HTMLElement,
    initial?: number,
  ) {
    if (position < 0 || position >= count || !dialog.isConnected) return;
    const request = ++turn;
    if (!dialog.open) {
      const focused = document.activeElement;
      trigger =
        focused instanceof HTMLElement && focused !== document.body
          ? focused
          : (source ?? null);
      dialog.showModal();
    }
    stop();
    index = position;
    onChange?.(index);
    prev.disabled = index === 0;
    next.disabled = index === count - 1;
    step.textContent =
      tr('记忆   ', 'Memory   ') + (index + 1) + '   /   ' + count;
    const status = node('div', 'mv-status', tr('正在翻阅…', 'Opening…'));
    status.role = 'status';
    viewport.replaceChildren(status);
    try {
      const note = await load(index);
      if (request !== turn || !dialog.open) return;
      render(note, source?.querySelector('img') ?? undefined, initial);
    } catch {
      const retry = button(
        'mv-retry',
        tr('无法加载记忆，重试', 'Could not load memory. Retry'),
        () => open(position, source, initial),
      );
      retry.textContent = retry.title;
      status.replaceChildren(retry);
    }
  }
  function move(delta: number) {
    if (index + delta < 0 || index + delta >= count) return;
    void open(index + delta);
    if (
      !dialog.contains(document.activeElement) ||
      document.activeElement?.matches(':disabled')
    ) {
      dismiss.focus({ preventScroll: true });
    }
  }
  dialog.onkeydown = (e) => {
    if (
      e.defaultPrevented ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      (e.target as Element).closest(
        'video,audio,input,textarea,select,.mv-zoom',
      )
    )
      return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      move(e.key === 'ArrowLeft' ? -1 : 1);
    }
  };
  let touch: Touch | undefined;
  viewport.ontouchstart = (e) => {
    touch =
      e.touches.length === 1 &&
      !(e.target as Element).closest('video,audio,button,a,input,.mv-zoom')
        ? e.touches[0]
        : undefined;
  };
  viewport.ontouchcancel = () => {
    touch = undefined;
  };
  viewport.ontouchend = (e) => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.clientX;
    const dy = e.changedTouches[0].clientY - touch.clientY;
    touch = undefined;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy))
      move(dx < 0 ? 1 : -1);
  };
  dialog.onclose = () => {
    if (dialog.open || !dialog.isConnected) return;
    onChange?.(null);
    turn++;
    stop();
    viewport.replaceChildren();
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    trigger = null;
  };
  return {
    open,
    close: () => dialog.close(),
    destroy() {
      turn++;
      stop();
      trigger = null;
      dialog.close();
      dialog.remove();
    },
  };
}
