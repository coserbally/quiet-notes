import '../styles/corridor.css';
import type { Note, Asset } from '../lib/archive';
import { dayOf } from '../lib/archive';
import covers from '../data/archive-landscapes.json';
import { createViewer } from './memory-viewer';

export type Frame = { id: string; day: string; photo?: Asset; photos?: number };
type Options = {
  frames: Frame[];
  load: (i: number) => Promise<Note>;
  media: (key: string) => Promise<string>;
  tr: (zh: string, en: string) => string;
  controls: (note: Note) => HTMLElement;
  tools: () => HTMLElement[];
  report: (err: unknown) => void;
};
const get = (id: string) => document.getElementById(id)!;
const stage = get('corridor');
const reel = get('time-reel');
const cover = get('time-cover');
const year = get('time-year');
const scale = get('time-scale');
const mobile = matchMedia(
  '(max-width: 850px), (pointer: coarse) and (max-width: 1100px)',
);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const behavior = (): ScrollBehavior => (reduced.matches ? 'instant' : 'smooth');
const two = (n: number) => String(n).padStart(2, '0');
function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  text = '',
) {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
function button(text: string, run: () => void) {
  const b = make('button', '', text);
  b.type = 'button';
  b.onclick = run;
  return b;
}
export function translateCover() {
  const english = document.documentElement.lang === 'en';
  for (const part of cover.querySelectorAll<HTMLElement>('[data-copy-zh]'))
    part.textContent = (english ? part.dataset.copyEn : part.dataset.copyZh)!;
  document
    .querySelector('meta[name=description]')
    ?.setAttribute('content', cover.querySelector('p')!.textContent!);
}
get('time-enter').onclick = () => {
  const target = stage.hidden ? document.querySelector('main-archive')! : stage;
  target.scrollIntoView({ behavior: behavior() });
  if (!stage.hidden) stage.focus({ preventScroll: true });
};

export function createCorridor({
  frames,
  load,
  media,
  tr,
  controls,
  tools,
  report,
}: Options) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const years = [...new Set(frames.map((f) => f.day.slice(0, 4)))];
  const starts = years.map((y) => frames.findIndex((f) => f.day.startsWith(y)));
  const entries: HTMLButtonElement[] = [];
  const visible = new Set<HTMLButtonElement>();
  const today = dayOf(new Date());
  const past = frames.flatMap((f, i) => (f.day < today ? [i] : []));
  const anniversaries = past.filter(
    (i) => frames[i].day.slice(5) === today.slice(5),
  );
  let active = 0,
    lastYear = '',
    lastPick = -1,
    anniversary = 0,
    raf = 0;
  let before = location.hash;
  const viewer = createViewer({
    tr,
    load,
    media,
    controls,
    count: frames.length,
    onChange(i) {
      if (signal.aborted) return;
      history.replaceState(
        null,
        '',
        location.pathname +
          location.search +
          (i === null ? before : '#' + encodeURIComponent(frames[i].id)),
      );
    },
  });
  function open(i: number, source?: HTMLElement, initial?: number) {
    before =
      location.hash === '#' + encodeURIComponent(frames[i].id)
        ? ''
        : location.hash;
    return viewer.open(i, source, initial).catch(report);
  }
  function rediscover() {
    const choices = past.length > 1 ? past.filter((i) => i !== lastPick) : past;
    lastPick = choices[Math.floor(Math.random() * choices.length)];
    return open(lastPick);
  }
  let coverFrame = -1;
  async function backdrop() {
    // Only resolve curated frames through the viewer's current, scoped index.
    const choices = covers.filter((c) => frames.some((f) => f.id === c.id));
    while (choices.length && !signal.aborted) {
      const [choice] = choices.splice(
        Math.floor(Math.random() * choices.length),
        1,
      );
      try {
        const frame = frames.findIndex((f) => f.id === choice.id);
        const n = await load(frame);
        const photo = n.media[choice.index];
        if (!photo?.type.startsWith('image/')) continue;
        const img = new Image();
        img.alt = '';
        img.fetchPriority = 'high';
        img.style.objectPosition = '50% ' + choice.y + '%';
        img.src = await media(photo.key);
        await img.decode();
        if (signal.aborted) return;
        coverFrame = frame;
        cover.querySelector('.time-film')!.replaceChildren(img);
        const source = get('time-source');
        source.hidden = false;
        source.textContent = frames[frame].day.replaceAll('-', ' . ') + '　↗';
        source.ariaLabel =
          tr('走进封面那一天', 'Open this day') + ' ' + frames[frame].day;
        source.onclick = () => open(coverFrame, undefined, choice.index);
        return;
      } catch {
        /* Try another visible landscape, then retain the original site cover. */
      }
    }
  }
  void backdrop();
  const dateFmt = new Intl.DateTimeFormat(tr('zh-CN', 'en-GB'), {
    month: 'short',
    day: 'numeric',
    timeZone: 'Asia/Shanghai',
  });
  const clockFmt = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Shanghai',
  });
  const hydrated = new WeakSet<HTMLElement>();
  async function develop(b: HTMLButtonElement) {
    if (hydrated.has(b)) return;
    hydrated.add(b);
    const i = Number(b.dataset.index);
    try {
      const n = await load(i);
      if (signal.aborted) return;
      const time = make(
        'time',
        '',
        dateFmt.format(new Date(n.date)) +
          '　' +
          clockFmt.format(new Date(n.date)),
      );
      time.dateTime = n.date;
      const photo = n.media.find((m) => m.type.startsWith('image/'));
      const meta = make('span', 'time-meta');
      meta.append(time);
      const symbols = [
        n.media.some((m) => m.type.startsWith('video/'))
          ? tr('▷ 影片', '▷ Film')
          : '',
        n.media.some((m) => m.type.startsWith('audio/'))
          ? tr('♫ 录音', '♫ Audio')
          : '',
        n.opensOn ? tr('已开启的胶囊', 'Opened capsule') : '',
        n.visibility === 'private' ? tr('私密', 'Private') : '',
      ].filter(Boolean);
      if (symbols.length) meta.append(make('span', '', symbols.join(' · ')));
      const copy = make(
        'span',
        'time-copy',
        n.body || n.place || n.mood || n.category || n.link,
      );
      b.replaceChildren();
      if (photo) {
        const still = make('span', 'time-still'),
          img = make('img', '');
        img.alt = n.place || tr('记忆照片', 'Memory photograph');
        img.loading = 'lazy';
        img.decoding = 'async';
        img.draggable = false;
        still.append(img);
        const photos = n.media.filter((m) =>
          m.type.startsWith('image/'),
        ).length;
        if (photos > 1)
          still.append(make('span', 'time-count', '1 / ' + two(photos)));
        b.append(still);
        const need =
          Math.min(2, devicePixelRatio) *
          Math.max(b.clientWidth, innerHeight * 0.44);
        const preview =
          photo.thumb &&
          (need <= 920 || !matchMedia('(min-width: 1600px)').matches)
            ? photo.thumb
            : photo.key;
        void media(preview)
          .catch(() =>
            preview !== photo.key ? media(photo.key) : Promise.reject(),
          )
          .then((src) => {
            if (signal.aborted) return;
            img.onload = () => {
              still.classList.add('developed');
              schedule();
            };
            img.onerror = () => still.remove();
            img.src = src;
          })
          .catch(() => still.remove());
      }
      b.append(meta, copy);
      if (n.place && n.body) b.append(make('span', 'time-place', n.place));
      b.classList.add('ready');
      schedule();
    } catch {
      if (signal.aborted) return;
      b.replaceChildren(
        make('span', 'time-meta', frames[i].day),
        make('span', 'time-copy', tr('重新载入', 'Try again')),
      );
      b.classList.add('ready');
      hydrated.delete(b);
    }
  }
  const observer = new IntersectionObserver(
    (changes) => {
      for (const item of changes) {
        const b = item.target as HTMLButtonElement;
        if (item.isIntersecting) {
          visible.add(b);
          void develop(b);
        } else visible.delete(b);
      }
      schedule();
    },
    { rootMargin: '360px' },
  );
  // A late photo above a mobile destination can change its position.
  // Anchor only explicit jumps, handing control back on any user gesture.
  let anchor: HTMLElement | undefined;
  const unlock = () => {
    anchor = undefined;
  };
  for (const event of ['touchstart', 'pointerdown', 'wheel', 'keydown'])
    window.addEventListener(event, unlock, { passive: true, signal });
  const resize = new ResizeObserver(() => {
    if (
      anchor &&
      mobile.matches &&
      !stage.hidden &&
      !document.querySelector('dialog[open]')
    )
      anchor.scrollIntoView({ block: 'center', behavior: 'instant' });
    schedule();
  });
  resize.observe(reel);
  function jump(i: number, instant = false) {
    const b = entries[i];
    if (!b) return;
    const motion = instant ? 'instant' : behavior();
    if (mobile.matches) {
      const far = Math.abs(b.getBoundingClientRect().top) > innerHeight * 2;
      anchor = b;
      b.scrollIntoView({ block: 'center', behavior: far ? 'instant' : motion });
    } else
      reel.scrollTo({
        left: b.offsetLeft - reel.clientWidth * 0.065,
        behavior: motion,
      });
    active = i;
    showYear(i);
  }
  function showYear(i: number) {
    if (!frames[i]) return;
    const y = frames[i].day.slice(0, 4);
    if (y === lastYear) return;
    const ix = years.indexOf(y);
    year.textContent = y;
    if (lastYear && !reduced.matches)
      year.animate(
        [
          {
            transform: 'translateY(' + (y < lastYear ? '32%' : '-32%') + ')',
            opacity: 0,
          },
          { transform: 'translateY(0)', opacity: 1 },
        ],
        { duration: 480, easing: 'cubic-bezier(.22,.68,.2,1)' },
      );
    lastYear = y;
    const chapter = stage.querySelector('.time-chapter')!;
    chapter.replaceChildren(
      make(
        'span',
        '',
        tr('第 ' + two(ix + 1) + ' 章', 'Chapter ' + two(ix + 1)),
      ),
      make(
        'span',
        '',
        (starts[ix + 1] ?? frames.length) -
          starts[ix] +
          tr(
            ' 则记忆',
            (starts[ix + 1] ?? frames.length) - starts[ix] === 1
              ? ' memory'
              : ' memories',
          ),
      ),
    );
    Array.from(scale.children).forEach((child, j) =>
      child.setAttribute('aria-current', String(ix === j)),
    );
    const marker = scale.children[ix] as HTMLElement;
    if (marker && scale.scrollWidth > scale.clientWidth)
      scale.scrollTo({ left: marker.offsetLeft - 18, behavior: behavior() });
  }
  function sync() {
    raf = 0;
    if (stage.hidden || !frames.length) return;
    const vertical = mobile.matches;
    let distance = Infinity,
      nearest = active;
    for (const item of visible) {
      const r = item.getBoundingClientRect();
      const d = vertical
        ? r.top + r.height / 2 - innerHeight * 0.47
        : r.left + r.width / 2 - innerWidth * 0.25;
      if (Math.abs(d) < distance) {
        distance = Math.abs(d);
        nearest = Number(item.dataset.index);
      }
      if (!reduced.matches && !vertical)
        item.style.setProperty(
          '--parallax',
          Math.round(Math.max(-14, Math.min(14, d * 0.014))) + 'px',
        );
    }
    if (
      (vertical && stage.getBoundingClientRect().bottom <= innerHeight + 3) ||
      (!vertical &&
        reel.scrollWidth > reel.clientWidth &&
        reel.scrollLeft + reel.clientWidth >= reel.scrollWidth - 3)
    )
      nearest = frames.length - 1;
    if (!vertical && reel.scrollLeft < 2) nearest = 0;
    active = nearest;
    showYear(active);
    const progress =
      (active - (starts[years.indexOf(lastYear)] || 0)) /
      Math.max(
        1,
        (starts[years.indexOf(lastYear) + 1] ?? frames.length) -
          starts[years.indexOf(lastYear)] -
          1,
      );
    scale.style.setProperty(
      '--progress',
      Math.max(0, Math.min(100, progress * 100)) + '%',
    );
  }
  function schedule() {
    if (!raf && !signal.aborted) raf = requestAnimationFrame(sync);
  }
  const toolsBox = get('time-tools');
  toolsBox.replaceChildren();
  if (anniversaries.length)
    toolsBox.append(
      button(tr('那年的今天', 'On this day'), () =>
        open(anniversaries[anniversary++ % anniversaries.length]),
      ),
    );
  if (past.length) {
    const random = button('✧  ' + tr('随机回忆', 'Rediscover'), rediscover);
    toolsBox.append(random);
    if (!mobile.matches && innerWidth >= 1180) {
      const strip = make('span', 'time-strip');
      strip.ariaHidden = 'true';
      random.prepend(strip);
      for (const shot of covers) {
        const i = frames.findIndex((f) => f.id === shot.id && f.day < today);
        if (i < 0) continue;
        const img = new Image();
        img.alt = '';
        img.loading = 'lazy';
        strip.append(img);
        void load(i)
          .then((n) => {
            const photo = n.media[shot.index];
            if (!photo?.type.startsWith('image/')) throw Error();
            return media(photo.thumb || photo.key);
          })
          .then((src) => {
            if (!signal.aborted) img.src = src;
          })
          .catch(() => img.remove());
      }
    }
  }
  toolsBox.append(...tools());
  scale.replaceChildren();
  reel.replaceChildren();
  reel.ariaLabel = tr('时光长廊', 'Memory walk');
  stage.ariaLabel = tr('时光档案', 'Time Archive');
  stage.hidden = false;
  if (!frames.length) {
    year.textContent = tr('时光档案', 'Time Archive');
    stage.querySelector('.time-chapter')!.replaceChildren();
    reel.append(
      make(
        'p',
        'time-empty',
        tr('暂时没有可见的记忆。', 'No memories to show yet.'),
      ),
    );
  }
  let pair: HTMLElement | undefined;
  frames.forEach((f, i) => {
    const chapter = starts.indexOf(i);
    if (chapter >= 0) {
      pair = undefined;
      const marker = button(years[chapter], () => jump(i));
      marker.append(make('span', 'time-ticks'));
      scale.append(marker);
      if (i > 0) reel.append(make('div', 'time-divider', years[chapter]));
    }
    const photo = !!(f.photo || f.photos);
    const b = button('', () => (hydrated.has(b) ? open(i, b) : develop(b)));
    b.className = 'time-frame ' + (photo ? 'with-print' : 'with-words');
    b.dataset.index = String(i);
    b.append(make('span', 'time-meta', f.day));
    if (!photo && pair) {
      pair.append(b);
      pair = undefined;
    } else {
      const column = make('div', 'time-column ' + (photo ? 'print' : 'words'));
      column.append(b);
      reel.append(column);
      pair = photo ? undefined : column;
    }
    entries.push(b);
    observer.observe(b);
  });
  const arrows = stage.querySelector('.time-arrows')!;
  // Use column positions rather than the year indicator, which can
  // point to the last memory while multiple columns fit on screen.
  function step(dir: number) {
    const origin = reel.scrollLeft + reel.clientWidth * 0.065;
    const columns = [...reel.querySelectorAll<HTMLElement>('.time-column')];
    const target = (dir === 1 ? columns : columns.reverse()).find(
      (c) => (c.offsetLeft - origin) * dir > 10,
    );
    if (target)
      jump(Number((target.firstElementChild as HTMLElement).dataset.index));
    else if (dir < 0) reel.scrollTo({ left: 0, behavior: behavior() });
  }
  const backward = button('←', () => step(-1));
  const forward = button('→', () => step(1));
  backward.ariaLabel = tr('上一段', 'Previous');
  forward.ariaLabel = tr('下一段', 'Next');
  arrows.replaceChildren(...(frames.length ? [backward, forward] : []));
  showYear(0);
  reel.addEventListener(
    'keydown',
    (e) => {
      if (mobile.matches || !['ArrowRight', 'ArrowLeft'].includes(e.key))
        return;
      e.preventDefault();
      step(e.key === 'ArrowRight' ? 1 : -1);
    },
    { signal },
  );
  reel.addEventListener(
    'wheel',
    (e) => {
      if (
        mobile.matches ||
        e.ctrlKey ||
        e.shiftKey ||
        Math.abs(e.deltaX) >= Math.abs(e.deltaY)
      )
        return;
      const r = stage.getBoundingClientRect();
      if (r.top > 1 || r.bottom < innerHeight - 2) return;
      const dx =
        e.deltaY *
        (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? reel.clientWidth : 1);
      const left = reel.scrollLeft;
      if (
        (dx < 0 && left <= 0) ||
        (dx > 0 && left + reel.clientWidth >= reel.scrollWidth - 1)
      )
        return;
      e.preventDefault();
      reel.scrollLeft += dx;
    },
    { passive: false, signal },
  );
  let drag: { x: number; left: number; id: number } | undefined;
  let moved = false;
  reel.addEventListener(
    'pointerdown',
    (e) => {
      if (mobile.matches || e.pointerType === 'touch' || e.button !== 0) return;
      moved = false;
      drag = { x: e.clientX, left: reel.scrollLeft, id: e.pointerId };
    },
    { signal },
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      if (!moved && Math.abs(dx) < 6) return;
      if (!moved) reel.setPointerCapture(drag.id);
      moved = true;
      reel.classList.add('dragging');
      reel.scrollLeft = drag.left - dx;
    },
    { signal },
  );
  const release = () => {
    drag = undefined;
    reel.classList.remove('dragging');
  };
  for (const name of ['pointerup', 'pointercancel', 'blur'])
    window.addEventListener(name, release, { signal });
  reel.addEventListener(
    'click',
    (e) => {
      if (moved && e.detail) {
        e.preventDefault();
        e.stopPropagation();
        moved = false;
      }
    },
    { capture: true, signal },
  );
  for (const target of [window, reel])
    target.addEventListener('scroll', schedule, { passive: true, signal });
  window.addEventListener('resize', schedule, { signal });
  mobile.addEventListener(
    'change',
    () => {
      if (!stage.hidden && stage.getBoundingClientRect().top < 1)
        jump(active, true);
    },
    { signal },
  );
  schedule();
  return {
    resume: () => {
      if (mobile.matches) jump(active, true);
      else stage.scrollIntoView();
    },
    current: () => frames[active]?.day || today,
    rediscover: past.length ? rediscover : undefined,
    show(id: string) {
      const index = frames.findIndex((f) => f.id === id);
      if (index < 0) return false;
      void open(index);
      return true;
    },
    locate(id: string) {
      const i = frames.findIndex(
        (f) =>
          f.id === id || f.day === id || 'month-' + f.day.slice(0, 7) === id,
      );
      if (i < 0) return false;
      stage.scrollIntoView({ behavior: 'instant' });
      jump(i, true);
      if (frames[i].id === id) void open(i);
      return true;
    },
    destroy() {
      lifetime.abort();
      observer.disconnect();
      resize.disconnect();
      get('time-source').hidden = true;
      get('time-source').onclick = null;
      cancelAnimationFrame(raf);
      viewer.destroy();
      reel.replaceChildren();
      toolsBox.replaceChildren();
      cover.querySelector('.time-film')!.replaceChildren();
    },
  };
}
