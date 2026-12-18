import { house } from './house';
import { openDrawer } from './blocks';
import { openShelf, relabelShelf } from './shelf';
import { readCopy } from '../lib/room-copy';
import { preferredLanguage, followLanguage } from './language';
import { television } from './television';
const main = document.querySelector('main')!,
  pan = document.querySelector<HTMLElement>('#pan')!,
  camera = pan.firstElementChild as HTMLElement;
const scene = document.querySelector<SVGSVGElement>('#scene')!,
  tip = document.querySelector('output')!,
  reader = document.querySelector<HTMLDialogElement>('dialog[aria-labelledby="name"]')!;
let en = preferredLanguage() === 'en';
const say = (cn: string, english: string) => (en ? english : cn);
const makeLabels = () => ({
  drawer: say('书桌抽屉', 'Desk drawer'),
  globe: say('漫步世间', 'Travel the World'),
  books: say('书架', 'Bookshelf'),
  music: say('唱片机', 'Turntable'),
  film: say('复古电视', 'Television'),
  desk: say('相册', 'Photo album'),
  cabinet: say('陈列柜', 'Keepsakes'),
  lamp: say('台灯', 'Desk lamp'),
  home: say('返回首页', 'Return home'),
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
type Shape = [number, number, string];
// Each silhouette is cut from the same perspective atlas. The first pair is the optical focus.
const isometric: Record<Kind, Shape> = {
  drawer: [245, 464, '225,423 266,408 266,505 225,522'],
  globe: [510, 355, '474,319 547,319 547,391 474,391'],
  books: [549, 282, '438,104 493,93 673,162 668,492 633,509 454,440 442,322'],
  music: [142, 463, '43,478 153,422 215,461 226,476 221,581 103,633 42,589'],
  film: [740, 388, '676,333 724,317 823,348 823,436 745,463 677,441'],
  desk: [276, 374, '228,377 252,360 288,351 324,372 266,397'],
  cabinet: [784, 566, '703,479 820,436 866,451 864,654 747,717 704,700'],
  lamp: [
    218,
    336,
    '180,396 184,302 209,285 251,308 252,344 208,350 222,395 204,402',
  ],
  home: [91, 325, '54,288 125,257 125,366 54,398'],
};
const front: Record<Kind, Shape> = {
  drawer: [673, 593, '596,548 747,548 747,644 596,644'],
  globe: [94, 535, '55,490 133,490 133,578 55,578'],
  books: [135, 378, '30,171 239,171 233,744 27,763'],
  music: [
    436,
    513,
    '244,543 350,541 370,424 521,424 525,540 561,540 548,759 244,763',
  ],
  film: [1274, 525, '1144,420 1427,420 1427,620 1144,620'],
  desk: [838, 524, '747,541 755,509 828,503 846,508 915,508 930,541'],
  cabinet: [1556, 404, '1436,149 1667,149 1666,763 1444,760'],
  lamp: [
    989,
    412,
    '910,411 933,333 989,332 1047,370 1067,527 999,526 1026,414',
  ],
  home: [409, 281, '322,169 499,169 499,387 322,387'],
};
let frontView = false,
  shapes = isometric,
  width = 900,
  height = 900,
  lit = true;
let active: Kind | null = null,
  selection = 0,
  group: Item[] = [];
const kinds = Object.keys(labels) as Kind[];
// The globe is a link on top of the bookcase, not a cutout in the room.
const cutouts = kinds.filter(k => k !== 'globe' && k !== 'drawer');
const brassGlobe = `
  <linearGradient id="brass">
    <stop stop-color="#62310e"/><stop offset=".22" stop-color="#c68737"/>
    <stop offset=".36" stop-color="#ffe1a0"/><stop offset=".55" stop-color="#ae6d27"/>
    <stop offset=".82" stop-color="#592c11"/><stop offset="1" stop-color="#dca455"/>
  </linearGradient>
  <g transform="translate(94 520)">
    <ellipse cx="5" cy="51" rx="25" ry="4" fill="#180b04" opacity=".65"/>
    <g fill="url(#brass)" stroke="#572c11" stroke-width=".7">
      <ellipse cy="50" rx="18" ry="4"/>
      <path d="M-16 49Q-3 46-3 41V26H3V41Q3 46 16 49Q0 54-16 49Z"/>
      <ellipse cy="38" rx="5" ry="2"/>
      <circle r="6"/>
    </g>
    <g fill="none" stroke="url(#brass)">
      <circle r="26" stroke-width="3"/>
      <g transform="rotate(18)" stroke-width="2">
        <path d="M0-31V30" stroke="#c48b43"/>
        <circle r="21"/>
        <ellipse rx="10" ry="21"/>
        <ellipse rx="24" ry="6" stroke-width="3"/>
        <ellipse rx="21" ry="8" transform="rotate(-49)"/>
      </g>
    </g>
    <circle cx="9" cy="-29" r="2.5" fill="url(#brass)"/>
  </g>`;
function light() {
  const hour = new Date().getHours();
  main.dataset.time =
    hour < 6 || hour >= 20 ? 'night' : hour < 8 || hour >= 17 ? 'dusk' : 'day';
  main.classList.toggle('lit', lit);
  scene.querySelector('#lamp')?.setAttribute('aria-pressed', String(lit));
}
function props(kind: Kind) {
  if (kind === 'desk') {
    const photos = items.filter(item => item.kind === kind && item.image).slice(0, 2);
    const transforms = frontView
      ? ['matrix(1 -.035 -.22 .46 772 515)', 'matrix(1 .035 .22 .46 852 512)']
      : ['matrix(.55 -.22 .46 .23 238 376)', 'matrix(.55 -.19 .46 .23 266 365)'];
    return photos.map((item, i) => {
      const src = encodeURI(item.image).replaceAll('&', '&amp;');
      return `<g data-index="${i}" transform="${transforms[i]}">
        <rect width="55" height="39" fill="#fff8e8" stroke="#b99973"/>
        <image href="${src}" x="2" y="2" width="51" height="34" preserveAspectRatio="xMidYMid slice"/>
      </g>`;
    }).join('');
  }
  const count = Math.min(
    items.filter((item) => item.kind === kind).length,
    kind === 'cabinet' ? 3 : 6,
  );
  const colors = [
    '#803b26',
    '#294543',
    '#a37034',
    '#392f2d',
    '#495439',
    '#955440',
  ];
  return Array.from({ length: count }, (_, i) => {
    const c = colors[i];
    if (kind === 'music') {
      const [x, y, angle, s] = frontView ? [377, 701, 0, 2.3] : [143, 582, -23, 1];
      return `<g class="spine" data-index="${i}" transform="translate(${x} ${y}) skewY(${angle}) scale(${s}) translate(${i * 5} 0)"><g><rect y="-45" width="5" height="45" fill="${c}" stroke="#271b15"/><path d="M1 -40h3 M1 -36h3 M1 -6h3" stroke="#d3af71"/></g></g>`;
    }
    if (kind === 'cabinet') {
      const [x, y] = frontView
        ? [1497 + i * 46, 351]
        : [753 + i * 16, 561 - i * 6];
      const src = encodeURI(items.filter((a) => a.kind === kind)[i].image);
      return `<g data-index="${i}" transform="translate(${x} ${y}) skewY(${frontView ? 0 : -21}) scale(${frontView ? 2 : 0.83})"><rect width="19" height="23" y="-23" fill="#f0d8ad" stroke="#6c4126" stroke-width="2"/>${src ? `<image href="${src}" width="15" height="18" x="2" y="-21" preserveAspectRatio="xMidYMid slice"/>` : '<circle cx="10" cy="-12" r="6" fill="#917047"/>'}</g>`;
    }
    return '';
  }).join('');
}
const menu = document.querySelector<HTMLDetailsElement>('#room-menu')!;
const trigger = menu.querySelector('summary')!;
const switchView = menu.querySelector('button')!;

const tv = television(scene, say);
function closeMenu() {
  menu.open = false;
  trigger.focus({ preventScroll: true });
}
menu.ontoggle = () => {
  if (menu.open) tip.hidden = true;
};
document.addEventListener('pointerdown', (e) => {
  if (!menu.contains(e.target as Node)) menu.open = false;
});
document.addEventListener('focusin', (e) => {
  if (!menu.contains(e.target as Node)) menu.open = false;
});
switchView.onclick = () => {
  closeMenu();
  frontView = !frontView;
  setup();
  residence.showView();
};
function setup() {
  updateViewLabel();
  tip.hidden = true;
  scene.style.translate = '';
  scene.style.removeProperty('--near');
  shapes = frontView ? front : isometric;
  width = frontView ? 1672 : 900;
  height = frontView ? 941 : 900;
  main.classList.toggle('front-view', frontView);
  const [x, y] = shapes.lamp;
  const curtain = frontView
    ? '986,15 1169,13 1177,495 1070,491 926,450 978,248'
    : '139,154 231,115 212,217 167,318 178,389 139,424';
  scene.setAttribute('viewBox', `0 0 ${width} ${height}`);
  scene.innerHTML = `<defs><image id="atlas" width="${width}" height="${height}"/>
 <radialGradient id="amber"><stop stop-color="#ffce61" stop-opacity=".82"/><stop offset="1" stop-color="#ff9028" stop-opacity="0"/></radialGradient>
 <clipPath id="linen"><polygon points="${curtain}"/></clipPath>
 ${cutouts.map((k) => `<clipPath id="cut-${k}"><polygon points="${shapes[k][2]}"/></clipPath>`).join('')}
 <mask id="shell"><rect width="100%" height="100%" fill="white"/>
 ${cutouts.map((k) => `<polygon points="${shapes[k][2]}" fill="black" stroke="white" stroke-width="3"/>`).join('')}</mask>
 </defs><use href="#atlas" mask="url(#shell)"/>
 <polygon class="sky" points="${frontView ? '580,51 1144,51 1144,460 580,460' : '148,162 317,87 317,287 152,349'}"/>
 <g class="curtain" clip-path="url(#linen)"><use href="#atlas"/></g>
 ${cutouts.map((k) => `<g id="${k}" role="button" tabindex="0" aria-label="${labels[k]}" clip-path="url(#cut-${k})">${k==='film' && frontView ? '<polygon points="'+shapes.film[2]+'" fill="transparent"/>' : '<use href="#atlas"/>'+props(k)}</g>`).join('')}
 <g id="drawer" role="button" tabindex="0" aria-label="${labels.drawer}" fill="transparent">
   <polygon points="${shapes.drawer[2]}"/>
   ${frontView ? '' : '<polygon points="366,372 405,357 405,444 366,460"/>'}
 </g>
 <a id="globe" role="link" tabindex="0" aria-label="${labels.globe}">
   ${frontView ? brassGlobe : ''}
   <polygon points="${shapes.globe[2]}" fill="transparent"/>
 </a>
 <g pointer-events="none">
 <ellipse class="warmth" cx="${x}" cy="${y}" rx="${frontView ? 300 : 139}" ry="${frontView ? 270 : 134}" fill="url(#amber)"/>
 <g transform="${frontView ? 'translate(428 510) scale(1.55 .22)' : 'translate(146 459) scale(.88 .35)'}"><g class="disc"><circle r="41" fill="#191514"/><circle r="34" stroke="#534841" stroke-width="8" stroke-dasharray="39 66" fill="none"/><circle r="11" fill="#b96532"/><circle r="2" fill="ivory"/></g></g>
 <linearGradient id="wall"><stop stop-color="#916647"/><stop offset="1" stop-color="#ba875a"/></linearGradient>
 ${frontView ? '<path fill="url(#wall)" d="M1145 421H1426V619H1145Z"/>' : ''}
 </g>`;
  scene.querySelector('#globe')!.setAttribute('href', main.dataset.earth!);
  const atlas = scene.querySelector('#atlas')!;
  atlas.addEventListener('load', () => {
    main.classList.add('ready');
  });
  atlas.setAttribute(
    'href',
    (frontView ? main.dataset.desktop : main.dataset.mobile)!,
  );
  for (const k of kinds) {
    const node = scene.querySelector<SVGGElement>('#' + k)!;
    function show() {
      if (active || menu.open) return;
      const box = scene.getBoundingClientRect();
      tip.textContent = labels[k];
      tip.hidden = false;
      tip.style.left =
        Math.max(
          58,
          Math.min(
            innerWidth - 58,
            box.left + (box.width * shapes[k][0]) / width,
          ),
        ) + 'px';
      tip.style.top =
        Math.max(12, box.top + (box.height * shapes[k][1]) / height - 72) +
        'px';
    }
    node.onpointerenter = (e) => {
      if (e.pointerType === 'mouse') show();
    };
    node.onfocus = () => {
      if (node.matches(':focus-visible')) show();
    };
    node.onblur = node.onpointerleave = () => (tip.hidden = true);
    if (k === 'globe') continue;
    node.onclick = (e) =>
      open(
        k,
        Number(
          (e.target as Element)
            .closest('[data-index]')
            ?.getAttribute('data-index') || 0,
        ),
      );
    node.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open(k, 0);
      }
    };
  }
  light();
  pan.scrollLeft = (pan.scrollWidth - pan.clientWidth) / 2;
  zoom();
  tv.track();
}
function zoom() {
  if (!active || active === 'desk') {
    camera.style.transform = '';
    return;
  }
  const [x, y] = shapes[active],
    scale = frontView ? 1.65 : 2.3;
  const destX =
    innerWidth * (innerWidth < 740 ? 0.5 : x < width / 2 ? 0.27 : 0.73);
  const destY = innerHeight * (innerWidth < 740 ? 0.23 : 0.5);
  reader.classList.toggle('left', x > width / 2);
  const dx =
    destX +
    pan.scrollLeft -
    camera.offsetLeft -
    ((camera.clientWidth * x) / width) * scale;
  const dy =
    destY - camera.offsetTop - ((camera.clientHeight * y) / height) * scale;
  camera.style.transform = `translate(${dx}px,${dy}px) scale(${scale})`;
}
function open(k: Kind, index: number) {
  if (k === 'drawer') return openDrawer(en);
  tip.hidden = true;
  if (k === 'books') {
    openShelf(items.filter(item => item.kind === 'books'), scene.querySelector('#books')!,
      kind => open(kind, 0));
    return;
  }
  if (k === 'film') {
    closeMenu();
    tv.approach();
    return;
  }
  if (k === 'home') {
    location.assign(main.dataset.home!);
    return;
  }
  if (k === 'lamp') {
    lit = !lit;
    light();
    return;
  }
  group = items.filter((item) => item.kind === k);
  selection = index;
  active = k;
  main.dataset.focus = k;
  scene.style.translate = '';
  scene.style.removeProperty('--near');
  zoom();
  display();
  reader.showModal();
}
function stopRecord() {
  const audio = reader.querySelector('audio');
  if (!audio) return;
  audio.onplaying = audio.onpause = audio.onwaiting = audio.onended = null;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  audio.remove();
  main.classList.remove('record-paused');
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
    : active === 'desk' ? say('第一张照片，还在路上。', 'The first photograph is yet to come.')
    : say('这里还没有收藏。', 'Nothing collected here yet.');
  if (item?.image) {
    const image = new Image();
    image.src = item.image;
    image.alt = '';
    cover.append(image);
  } else cover.textContent = item ? name.textContent : active === 'desk' ? '✧' : '';
  article.replaceChildren(cover, name, note);
  if (active === 'desk') {
    const page = document.createElement('div');
    page.append(name, note);
    article.append(page);
  }
  if (active === 'music' && item) {
    if (item.audio) {
      const audio = new Audio();
      audio.controls = true;
      audio.setAttribute('aria-label', item.name);
      main.classList.add('record-paused');
      audio.onplaying = () => main.classList.remove('record-paused');
      audio.onpause = audio.onwaiting = audio.onended = () =>
        main.classList.add('record-paused');
      audio.src = item.audio;
      article.append(audio);
      // Keep native controls available if the browser requires another tap.
      void audio.play().catch(() => {});
    }
    const disc = scene.querySelector('.disc')!;

    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      disc.animate(
        [
          { transform: 'translate(-15px,-125px)', opacity: 0 },
          { transform: 'translate(0,0)', opacity: 1 },
        ],
        { duration: 850, easing: 'ease-out' },
      );
  }
  if (item?.link) {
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
  scene
    .querySelectorAll('.selected')
    .forEach((el) => el.classList.remove('selected'));
  scene
    .querySelector(`#${active} [data-index="${selection}"]`)
    ?.classList.add('selected');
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
const description = document.querySelector<HTMLMetaElement>('meta[name=description]')!;
const originalDescription = description.content;
function localize(language: 'zh' | 'en') {
  en = language === 'en';
  document.documentElement.lang = en ? 'en' : 'zh-CN';
  document.title = say(originalTitle, 'My Room · Ethanverse');
  description.content = say(originalDescription, 'Explore my books, records, films, letters and keepsakes.');
  labels = makeLabels();
  residence.localize(en);
  relabelShelf(en);
  if (active === 'desk') display();
  tip.hidden = true;
  for (const kind of kinds) scene.querySelector('#' + kind)?.setAttribute('aria-label', labels[kind]);
  updateViewLabel();
  trigger.ariaLabel = say('菜单', 'Menu');
  menu.querySelector('a span')!.textContent = say('返回桌面', 'Back to home');
  menu.querySelector('[data-universe] span')!.textContent = say('导航栏', 'Navigation');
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
reader.addEventListener('touchstart', event => { swipeX = event.touches[0].clientX; });
reader.addEventListener('touchend', event => {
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
  stopRecord();
  active = null;
  delete main.dataset.focus;
  zoom();
  scene
    .querySelectorAll('.selected')
    .forEach((el) => el.classList.remove('selected'));
  reader.querySelector('article')!.replaceChildren();
};
document.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLSelectElement) return;
  if ((!reader.open && document.querySelector('#volume[open], #bookcase[open]')) || e.defaultPrevented || tv.near()) return;
  if (menu.open && e.key === 'Escape') {
    e.preventDefault();
    closeMenu();
    return;
  }
  if (reader.open) {
    if (e.key === 'ArrowLeft') move(-1);
    if (e.key === 'ArrowRight') move(1);
  } else if (e.key === 'Escape') {
    if (main.dataset.room === 'study') location.assign(main.dataset.home!);
    else location.hash = 'study';
  }
});
main.onpointermove = (e) => {
  if (
    active ||
    menu.open ||
    !frontView ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return;
  const x = e.clientX / innerWidth - 0.5,
    y = e.clientY / innerHeight - 0.5;
  scene.style.translate = `${-10 * x}px ${-7 * y}px`;
  scene.style.setProperty('--near', `${-2 * x}px ${-2 * y}px`);
};
window.onresize = () => {
  tip.hidden = true;
  zoom();
  tv.track();
};
let timer: number;
function visibility() {
  clearInterval(timer);
  main.classList.toggle('paused', document.hidden);
  if (!document.hidden) {
    light();
    timer = window.setInterval(light, 60000);
  }
}
document.onvisibilitychange = visibility;
window.onpagehide = () => {
  clearInterval(timer);
  reader.querySelector('audio')?.pause();
};
window.onpageshow = visibility;
setup();
const residence = house(visible => {
  tip.hidden = true;
  menu.open = false;
  pan.inert = !visible;
  tv.setVisible(visible);
  if (visible) tv.track();
});
localize(preferredLanguage());
visibility();
