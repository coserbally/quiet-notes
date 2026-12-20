import { readCopy } from '../lib/room-copy';
import '../styles/shelf.css';

type Volume = {
  name: string;
  image: string;
  note: string;
  link: string;
  article?: string;
};
const book = document.querySelector<HTMLDialogElement>('#volume')!;
const leaf = book.querySelector<HTMLElement>('.text-leaf')!;
const close = book.querySelector('button')!;
let english = false;
let current: Volume | undefined;
let titles: (() => void)[] = [];
const title = (v: Volume) => (english && readCopy(v).nameEn) || v.name;
const note = (v: Volume) => (english && readCopy(v).noteEn) || readCopy(v).note;
close.onclick = () => book.close();
book.onclose = () => {
  current = undefined;
  leaf.replaceChildren();
};
book.onclick = (event) => {
  if (event.target === book) book.close();
};
export function relabelShelf(en: boolean) {
  english = en;
  labelCase();
  close.ariaLabel = en ? 'Close book' : '合上书本';
  titles.forEach((update) => update());
  if (current) {
    book.querySelector('h1')!.textContent = title(current);
    book.querySelector('.title-leaf p')!.textContent = current.article
      ? note(current)
      : '';
    const text = leaf.querySelector('[data-description]');
    if (text) text.textContent = note(current);
    const link = leaf.querySelector('[data-source]');
    if (link) link.textContent = en ? 'Read original ↗' : '阅读原文 ↗';
  }
}
function read(v: Volume, spine: HTMLElement) {
  current = v;
  const cover = book.querySelector('img')!;
  cover.hidden = !v.image;
  if (v.image) cover.src = v.image;
  const content = [
    ...document.querySelectorAll<HTMLTemplateElement>(
      'template[data-research]',
    ),
  ].find((t) => t.dataset.research === v.article);
  leaf.replaceChildren();
  if (content) leaf.append(content.content.cloneNode(true));
  else {
    const p = document.createElement('p');
    p.dataset.description = '';
    leaf.append(p);
  }
  // A source-only note already points to the paper. Avoid a second
  // “Read more” link that just opens the same note on the blog.
  const source = leaf.querySelector<HTMLAnchorElement>('p > a:only-child');
  if (
    source && source.textContent === '阅读原文' && source.protocol === 'https:' &&
    leaf.childElementCount === 2 && leaf.firstElementChild?.matches('h2') &&
    source.parentElement?.textContent === source.textContent
  ) {
    source.dataset.source = '';
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
  } else if (v.link) {
    const a = document.createElement('a');
    a.href = v.link;
    a.dataset.source = '';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    leaf.append(a);
  }
  relabelShelf(english);
  const r = spine.getBoundingClientRect();
  book.style.setProperty(
    '--from-x',
    r.left + r.width / 2 - innerWidth / 2 + 'px',
  );
  book.style.setProperty(
    '--from-y',
    r.top + r.height / 2 - innerHeight / 2 + 'px',
  );
  book.showModal();
  book.scrollTop = leaf.scrollTop = 0;
}
const rack = document.querySelector<HTMLDialogElement>('#bookcase')!;
const dismiss = rack.querySelector('button')!;
const row = rack.querySelector<HTMLElement>('#volumes')!;
dismiss.onclick = () => rack.close();
rack.onclick = (event) => {
  if (event.target === rack) rack.close();
};
function labelCase() {
  rack.querySelector('#shelf-label')!.textContent = english
    ? 'Bookshelf'
    : '书架';
  dismiss.ariaLabel = english ? 'Back to room' : '返回房间';
  const labels = english
    ? ['Travel the World', 'Photo album', 'Turntable', 'Keepsakes']
    : ['漫步世间', '相册', '唱片机', '陈列柜'];
  rack
    .querySelectorAll('.objects span')
    .forEach((el, i) => (el.textContent = labels[i]));
}
export function openShelf(
  volumes: Volume[],
  origin: HTMLElement,
  activate: (kind: 'desk' | 'music' | 'cabinet') => void,
) {
  titles = [];
  row.replaceChildren();
  const colors = [
    '#783423',
    '#204740',
    '#915323',
    '#413349',
    '#425339',
    '#77303c',
  ];
  volumes.forEach((v, i) => {
    const button = document.createElement('button');
    button.className = 'binding';
    button.style.setProperty('--cloth', colors[i % colors.length]);
    const name = document.createElement('strong');
    const number = document.createElement('small');
    number.textContent = String(i + 1).padStart(2, '0');
    button.append(name, number);
    titles.push(() => {
      button.title = name.textContent = title(v);
    });
    button.onclick = () => read(v, button);
    row.append(button);
  });
  if (!volumes.length)
    titles.push(
      () =>
        (row.textContent = english ? 'No published notes yet' : '暂无公开笔记'),
    );
  rack
    .querySelectorAll<HTMLButtonElement>('[data-object]')
    .forEach((button) => {
      button.onclick = () =>
        activate(button.dataset.object as 'desk' | 'music' | 'cabinet');
    });
  relabelShelf(english);
  const bounds = origin.getBoundingClientRect();
  const center = {x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2};
  rack.style.setProperty('--dx', center.x - innerWidth / 2 + 'px');
  rack.style.setProperty('--dy', center.y - innerHeight / 2 + 'px');
  rack.showModal();
  row.scrollLeft = 0;
}
