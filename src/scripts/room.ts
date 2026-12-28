import { mountCabinets } from './kitchen-cabinets';
import { writeEmail, localizeEmail } from './contact';
import { entrance, rooms } from './house';
import { paintEffect, resetEffects } from './room-effects';
import { guestbook } from './guestbook';
import { openDrawer } from './blocks';
import { openShelf, relabelShelf } from './shelf';
import { readCopy } from '../lib/room-copy';
import { preferredLanguage, followLanguage } from './language';
import type { television } from './television';
const main = document.querySelector('main')!,
  pan = document.querySelector<HTMLElement>('#pan')!,
  camera = pan.firstElementChild as HTMLElement;
const scene = document.querySelector<HTMLImageElement>('#scene')!,
  tip = document.querySelector('output')!,
  reader = document.querySelector<HTMLDialogElement>(
    'dialog[aria-labelledby="name"]',
  )!;
let en = preferredLanguage() === 'en';
const say = (cn: string, english: string) => (en ? english : cn);
const makeLabels = () => ({
  dining: say('餐桌记忆', 'Meals & memories'),
  kitchen: say('食谱', 'Recipes'),
  books: say('书架', 'Bookshelf'),
  music: say('唱片机', 'Turntable'),
  desk: say('相册', 'Photo album'),
  cabinet: say('陈列柜', 'Keepsakes'),
});
let labels = makeLabels();
type Kind = keyof typeof labels;
type Item = {
  kind: Kind;
  audio?: string;
  name: string;
  image: string;
  link: string;
  note: string;
};
const items: Item[] = JSON.parse(main.dataset.items!);
let group: Item[] = [],
  selection = 0,
  active: Kind | null = null,
  // Choose once so rotating a phone or changing rooms keeps the visitor's choice.
  frontView = matchMedia(
    '(min-width: 768px) and (pointer: fine), (min-width: 1024px)',
  ).matches;
let tv: ReturnType<typeof television> | undefined;
async function syncTV() {
  if (main.dataset.room !== 'living' || reader.open) {
    tv?.setVisible(false);
    return;
  }
  if (!tv) {
    // Only start the TV once the living room is visible. A quick room
    // change can replace the image or open a collection while loading.
    const film = spots.querySelector<HTMLButtonElement>('#film')!;
    film.disabled = true;
    try {
      await scene.decode();
      // Decoding alone doesn't mean the room has been painted. Give the
      // browser a full frame to display it before starting TV requests.
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      if (!film.isConnected || reader.open) return;
      const { television } = await import('./television');
      if (!film.isConnected || reader.open) return;
      tv ??= television(camera, say);
    } catch {
      if (film.isConnected)
        notice(say('电视加载失败，点击重试', 'TV unavailable. Tap to retry.'));
      return;
    } finally {
      film.disabled = false;
    }
  }
  tv.track();
  tv.setVisible(true);
}
const picker = document.querySelector<HTMLElement>('#room-picker')!;
const roomLinks = picker.querySelectorAll<SVGAElement>('a');
const menu = document.querySelector<HTMLDetailsElement>('#room-menu')!;
const trigger = menu.querySelector('summary')!;
const switchView = menu.querySelector('button')!;
const spots = document.querySelector<HTMLElement>('#spots')!;
const toggles = new Set<string>();
let hintTimer = 0;
pan.addEventListener('click', (event) => {
  if (event.target !== camera && event.target !== pan) return;
  clearTimeout(hintTimer);
  spots.classList.add('show-hints');
  hintTimer = window.setTimeout(
    () => spots.classList.remove('show-hints'),
    2400,
  );
});
let timeout = 0;
function notice(text: string) {
  tip.textContent = text;
  tip.hidden = false;
  clearTimeout(timeout);
  timeout = window.setTimeout(() => (tip.hidden = true), 3000);
}
function open(k: Kind, index = 0) {
  group = items.filter((item) => item.kind === k);
  selection = index;
  active = k;
  tv?.setVisible(false);
  display();
  reader.showModal();
}
const directActions = new Set([
  'film',
  'drawer',
  'books',
  'home',
  'globe',
  'computer',
  'guest',
  'pen',
  'livingDoor',
  'studyExit',
  'diary',
  'oldest',
  'clock',
  'photo',
  'music',
  'desk',
  'cabinet',
  'dining',
  'kitchen',
]);
function setEffect(button: HTMLButtonElement, active: boolean) {
  const key = button.dataset.action!;
  const room = main.dataset.room!;
  const state = room + ':' + key;
  if (active) toggles.add(state);
  else toggles.delete(state);
  for (const target of spots.querySelectorAll<HTMLElement>(
    `[data-action="${key}"]`,
  )) {
    target.ariaPressed = String(active);
  }
  if (key === 'lamp') camera.classList.toggle('dim', active);
  else paintEffect(button, room, frontView, active);
}
function activate(button: HTMLButtonElement) {
  const key = button.dataset.action!;
  menu.open = false;
  switch (key) {
    case 'film':
      return tv ? tv.approach() : syncTV();
    case 'drawer':
      return openDrawer(en);
    case 'books':
      return openShelf(
        items.filter((i) => i.kind === 'books'),
        button,
        (k) => open(k),
      );
    case 'home':
      return location.assign(main.dataset.home!);
    case 'globe':
      return location.assign(main.dataset.earth!);
    case 'computer':
      return location.assign(
        menu.querySelector<HTMLAnchorElement>('[data-universe]')!.href,
      );
    case 'guest':
      return guestbook(en, 'read');
    case 'pen':
      return guestbook(en, 'write');
    case 'livingDoor':
      location.hash = 'living';
      return;
    case 'diary':
    case 'oldest':
      return location.assign(camera.dataset[key]!);
    case 'clock':
      return notice(new Date().toLocaleTimeString(en ? 'en' : 'zh-CN'));
    case 'photo':
      return open(
        'dining',
        Math.max(
          0,
          items.filter((i) => i.kind === 'dining').findIndex((i) => i.image),
        ),
      );
    case 'studyExit':
      location.hash = entrance.key;
      return;
    case 'music':
    case 'desk':
    case 'cabinet':
    case 'dining':
    case 'kitchen':
      return open(key);
    default: {
      const active = button.ariaPressed !== 'true';
      if (key === 'drain' && active)
        setEffect(spots.querySelector<HTMLButtonElement>('#shower')!, false);
      if (key === 'shower' && active)
        setEffect(spots.querySelector<HTMLButtonElement>('#drain')!, false);
      setEffect(button, active);
      if (key === 'coffee')
        notice(
          active
            ? say('咖啡冲煮中…', 'Brewing…')
            : say('咖啡好了。', 'Coffee is ready.'),
        );
    }
  }
}
function centerScene() {
  // In portrait, frame the study around the small print so the dial clears it.
  const print = frontView && pan.clientWidth < pan.clientHeight
    ? spots.querySelector<HTMLElement>('#smallArt')
    : null;
  const center = print ? print.offsetLeft : camera.offsetWidth / 2;
  pan.scrollLeft = center - pan.clientWidth / 2;
  pan.scrollTop = (pan.scrollHeight - pan.clientHeight) / 2;
}
function renderRoom() {
  const room = rooms.find((r) => '#' + r.key === location.hash) ?? entrance;
  main.dataset.room = room.key;
  menu.open = false;
  tip.hidden = true;
  const current = picker.querySelector<SVGAElement>(`a[href="#${room.key}"]`)!;
  picker.querySelector('[aria-current]')?.removeAttribute('aria-current');
  current.setAttribute('aria-current', 'location');
  picker.style.setProperty(
    '--angle',
    (360 * rooms.indexOf(room)) / rooms.length + 'deg',
  );
  main.classList.toggle('front-view', frontView);
  camera.classList.toggle('dim', toggles.has(room.key + ':lamp'));
  scene.alt = say(room.zh, room.en);
  notice(say('正在加载', 'Loading ') + scene.alt + '…');
  scene.onload = () => notice(scene.alt);
  scene.onerror = () => notice(say('房间加载失败', 'Room unavailable'));
  scene.src = (frontView ? current.dataset.front : current.dataset.src)!;
  spots.classList.remove('show-hints');
  resetEffects(frontView);
  spots.replaceChildren(
    ...room.spots.map(
      ([key, x, y, fx, fy, zh, english, size, action = key]) => {
        const spot = document.createElement('button');
        spot.id = key;
        if (size) {
          spot.style.width = size[frontView ? 2 : 0] + '%';
          spot.style.height = size[frontView ? 3 : 1] + '%';
        }
        if (action !== key || !directActions.has(action))
          spot.classList.add('detail');
        spot.ariaLabel = say(zh, english);
        spot.style.left = (frontView ? fx : x) + '%';
        spot.style.top = (frontView ? fy : y) + '%';
        if (key === 'phone') {
          spot.onclick = () => writeEmail(en);
          return spot;
        }
        spot.dataset.action = action;
        if (!directActions.has(action)) spot.ariaPressed = 'false';
        spot.onclick = () => activate(spot);
        return spot;
      },
    ),
  );
  camera.querySelector('.kitchen-joinery')?.remove();
  if (room.key === 'kitchen' && frontView) mountCabinets(camera, scene, spots, en);
  for (const target of spots.querySelectorAll<HTMLButtonElement>(
    '[aria-pressed]',
  )) {
    if (toggles.has(room.key + ':' + target.dataset.action))
      setEffect(target, true);
  }
  centerScene();
  void syncTV();
  updateViewLabel();
}
// Neighbouring hit areas can overlap on phones. Use the closest artwork
// anchor for pointer clicks; keyboard activation always keeps its target.
spots.addEventListener(
  'click',
  (event) => {
    if (!event.detail) return;
    const bounds = camera.getBoundingClientRect();
    const candidates = document
      .elementsFromPoint(event.clientX, event.clientY)
      .filter(
        (el): el is HTMLButtonElement | HTMLAnchorElement =>
          el.parentElement === spots,
      );
    if (candidates.length < 2) return;
    function distance(el: HTMLElement) {
      return Math.hypot(
        bounds.left +
          (parseFloat(el.style.left) * bounds.width) / 100 -
          event.clientX,
        bounds.top +
          (parseFloat(el.style.top) * bounds.height) / 100 -
          event.clientY,
      );
    }
    const nearest = candidates.sort((a, b) => distance(a) - distance(b))[0];
    if (nearest === event.target) return;
    event.preventDefault();
    event.stopPropagation();
    nearest.click();
  },
  true,
);
window.addEventListener('hashchange', () => {
  document
    .querySelectorAll<HTMLDialogElement>('dialog[open]')
    .forEach((d) => d.close());
  renderRoom();
});
function closeMenu() {
  menu.open = false;
  trigger.focus();
}
switchView.onclick = () => {
  frontView = !frontView;
  renderRoom();
  closeMenu();
};
document.addEventListener('pointerdown', (e) => {
  if (!menu.contains(e.target as Node)) menu.open = false;
});
function stopRecord() {
  reader.querySelector('video')?.pause();
  const audio = reader.querySelector('audio');
  main.classList.remove('record-paused');
  if (!audio) return;
  audio.onerror = null;
  audio.onplaying = audio.onpause = audio.onwaiting = audio.onended = null;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  audio.remove();
}
function display() {
  stopRecord();
  const item = group[selection],
    article = reader.querySelector('article')!;
  reader.dataset.kind = active!;
  const cover = document.createElement('figure'),
    name = document.createElement('h1'),
    note = document.createElement('p');
  name.id = 'name';
  const copy = item && readCopy(item);
  name.textContent = (en && copy?.nameEn) || copy?.name || labels[active!];
  note.textContent = item
    ? (en && copy?.noteEn) || copy!.note
    : active === 'desk'
      ? say('第一张照片，还在路上。', 'The first photograph is yet to come.')
      : say('这里还没有收藏。', 'Nothing collected here yet.');
  if (item?.image) {
    const image = new Image();
    image.src = item.image;
    image.alt = '';
    cover.append(image);
  } else
    cover.textContent = item ? name.textContent : active === 'desk' ? '✧' : '';
  article.replaceChildren(cover, name, note);
  if (active === 'desk') {
    const page = document.createElement('div');
    page.append(name, note);
    article.append(page);
  }
  if (active === 'music' && item) {
    main.classList.add('record-paused');
    const unavailable = () => {
      main.classList.add('record-paused');
      const status = document.createElement('p');
      status.role = 'status';
      status.textContent = say('暂无可播放音频', 'Audio unavailable');
      article.append(status);
    };
    if (item.audio) {
      const audio = new Audio();
      audio.controls = true;
      audio.setAttribute('aria-label', item.name);
      audio.onerror = () => {
        audio.hidden = true;
        unavailable();
      };
      audio.onplaying = () => main.classList.remove('record-paused');
      audio.onpause =
        audio.onwaiting =
        audio.onended =
          () => main.classList.add('record-paused');
      audio.src = item.audio;
      article.append(audio);
      // Keep native controls available if the browser requires another tap.
      void audio.play().catch(() => {});
    } else unavailable();
  }
  if (item?.link && /\.(mp4|webm)(?:[?#]|$)/i.test(item.link)) {
    const video = document.createElement('video');
    video.src = item.link;
    video.controls = video.playsInline = true;
    article.append(video);
  } else if (item?.link) {
    const a = document.createElement('a');
    a.href = item.link;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = item.link.startsWith('/')
      ? say('阅读原文 ↗', 'Read entry ↗')
      : say('打开链接 ↗', 'Open link ↗');
    (active === 'desk' ? article.lastElementChild! : article).append(a);
  }
  article.scrollTop = 0;
  reader.querySelector('footer')!.hidden = group.length < 2;
  reader.querySelector('footer span')!.textContent =
    `${selection + 1} / ${group.length}`;
}
function move(step: number) {
  if (group.length) {
    selection = (selection + step + group.length) % group.length;
    display();
  }
}
function updateViewLabel() {
  switchView.querySelector('span')!.textContent = frontView
    ? say('切换到 2.5D 视角', 'Switch to 2.5D view')
    : say('切换到正视图', 'Switch to front view');
}
const originalTitle = document.title;
const description = document.querySelector<HTMLMetaElement>(
  'meta[name=description]',
)!;
const originalDescription = description.content;
function localize(language: 'zh' | 'en') {
  localizeEmail(language === 'en');
  en = language === 'en';
  document.documentElement.lang = en ? 'en' : 'zh-CN';
  document.title = say(originalTitle, 'My Room · Ethanverse');
  description.content = say(
    originalDescription,
    'Explore my books, records, films, letters and keepsakes.',
  );
  labels = makeLabels();
  picker.ariaLabel = say('选择房间', 'Choose room');
  rooms.forEach((r, i) => {
    const link = roomLinks[i];
    link.setAttribute('aria-label', say(r.zh, r.en));
    link.querySelector('text')!.textContent = say(
      r.zh,
      r.en.replace(' room', ''),
    );
  });
  renderRoom();
  relabelShelf(en);
  if (active === 'desk') display();
  trigger.ariaLabel = say('菜单', 'Menu');
  menu.querySelector('a span')!.textContent = say('返回桌面', 'Back to home');
  menu.querySelector('[data-universe] span')!.textContent = say(
    '导航栏',
    'Navigation',
  );
  for (const [selector, title, action] of [
    ['.close', say('关闭', 'Close'), () => reader.close()],
    ['#prev', say('上一件', 'Previous'), () => move(-1)],
    ['#next', say('下一件', 'Next'), () => move(1)],
  ] as const) {
    const button = reader.querySelector<HTMLButtonElement>(selector)!;
    button.ariaLabel = title;
    button.onclick = action;
  }
}
followLanguage(localize);
let swipeX = 0;
reader.addEventListener('touchstart', (event) => {
  swipeX = event.touches[0].clientX;
});
reader.addEventListener('touchend', (event) => {
  const delta = event.changedTouches[0].clientX - swipeX;
  if (active === 'desk' && Math.abs(delta) > 55) move(delta < 0 ? 1 : -1);
});
reader.onclick = (e) => {
  const b = reader.getBoundingClientRect();
  if (
    e.target === reader &&
    (e.clientX < b.left ||
      e.clientX > b.right ||
      e.clientY < b.top ||
      e.clientY > b.bottom)
  )
    reader.close();
};
reader.onclose = () => {
  if (reader.open) return;
  stopRecord();
  active = null;
  void syncTV();
  reader.querySelector('article')!.replaceChildren();
};
document.addEventListener('keydown', (e) => {
  if (
    (!reader.open && document.querySelector('dialog[open]')) ||
    e.defaultPrevented ||
    tv?.near()
  )
    return;
  if (menu.open && e.key === 'Escape') {
    e.preventDefault();
    closeMenu();
    return;
  }
  if (reader.open) {
    if (e.key === 'ArrowLeft') move(-1);
    if (e.key === 'ArrowRight') move(1);
  } else if (e.key === 'Escape') {
    if (main.dataset.room === entrance.key) location.assign(main.dataset.home!);
    else location.hash = entrance.key;
  }
});
window.addEventListener('resize', () => {
  if (frontView) centerScene();
  if (main.dataset.room === 'living') tv?.track();
});
window.addEventListener('pagehide', () =>
  reader
    .querySelectorAll('audio,video')
    .forEach((el) => (el as HTMLMediaElement).pause()),
);
localize(preferredLanguage());
