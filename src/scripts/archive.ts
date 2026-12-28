import { createCorridor, translateCover, type Frame } from './corridor';
import {
  dayOf,
  monthDays,
  pad,
  mediaKinds,
  type Day,
  type Note,
} from '../lib/archive';
const root = document.querySelector<HTMLElement>('main-archive')!;
const live = root.dataset.live === '1';
const studio = !!document.body.dataset.studio;
const base = document.body.dataset.base!.replace(/\/$/, '');
const apiRoot = document.body.dataset.api!.replace(/\/$/, '') + '/archive/';
const index: { id: string; day: string; photos: number }[] = JSON.parse(
  root.dataset.index!,
);
const $ = (id: string) => document.getElementById(id)!;
const cal = $('almanac'),
  actions = $('archive-actions'),
  panel = $('archive-panel'),
  pages = $('archive-pages'),
  status = $('archive-status'),
  dialog = $('archive-dialog') as HTMLDialogElement;
const en = () => document.documentElement.lang === 'en';
const tr = (zh: string, english: string) => (en() ? english : zh);
const today = () => dayOf(new Date());
const dateLabel = (s: string) =>
  new Date(s + 'T12:00:00Z').toLocaleDateString(tr('zh-CN', 'en-GB'), {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });
function el<K extends keyof HTMLElementTagNameMap>(tag: K, txt = '', cls = '') {
  const node = document.createElement(tag);
  node.textContent = txt;
  node.className = cls;
  return node;
}
const box = (cls = '') => el('div', '', cls);
const hint = (s: string) => el('div', s, 'sub');
function report(err: unknown) {
  const msg =
    err instanceof Error && err.message === '409'
      ? tr(
          '记录版本已更新或附件无效，请刷新后重试。',
          'Record changed or attachment invalid. Refresh and try again.',
        )
      : err instanceof Error && err.message === '413'
        ? tr('附件过大，请减小文件。', 'Files are too large.')
        : tr(
            '未能完成，请检查权限和连接后重试。',
            'Could not finish. Check access and connection.',
          );
  status.textContent = msg;
  if (dialog.open) {
    dialog.querySelector('[role=status]')?.remove();
    const s = hint(msg);
    s.role = 'status';
    dialog.append(s);
  }
}
function btn(label: string, fn: () => unknown, cls = '') {
  const b = el('button', label, cls);
  b.type = 'button';
  b.onclick = async () => {
    if (b.disabled) return;
    b.disabled = true;
    try {
      await fn();
    } catch (e) {
      report(e);
    } finally {
      b.disabled = false;
    }
  };
  return b;
}
function input(name: string, type = 'text', value = '') {
  const f = el('input');
  f.type = type;
  f.name = name;
  f.value = value;
  return f;
}
function select(name: string, values: string[], labels: string[], v = '') {
  const s = el('select');
  s.name = name;
  values.forEach((value, i) => s.add(new Option(labels[i], value)));
  s.value = v;
  return s;
}
function field(label: string, child: HTMLElement) {
  const l = el('label', label);
  l.append(child);
  return l;
}
function modal(title: string) {
  const h = box('row spread');
  h.append(
    el('h3', title),
    btn(tr('关闭', 'Close'), () => dialog.close()),
  );
  dialog.replaceChildren(h);
  if (!dialog.open) dialog.showModal();
}
const token = () =>
  sessionStorage.getItem(studio ? 'writingSession' : 'archiveViewer') || '';
async function request(path: string, body?: unknown) {
  const multipart = body instanceof FormData;
  const res = await fetch(apiRoot + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(token() ? { Authorization: 'Bearer ' + token() } : {}),
      ...(body !== undefined && !multipart
        ? { 'Content-Type': 'application/json' }
        : {}),
    },
    body: multipart ? body : JSON.stringify(body),
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
  if (res.status === 401 && token()) {
    sessionStorage.removeItem(studio ? 'writingSession' : 'archiveViewer');
    location.replace(base + '/moments/');
  }
  if (!res.ok) throw Error(String(res.status));
  return res;
}
const api = async <T>(path: string, body?: unknown): Promise<T> =>
  (await request(path, body)).json();
let owner = false,
  folded = matchMedia('(max-width:760px) and (max-height:700px)').matches,
  yearly = false,
  day = today(),
  year = Number(day.slice(0, 4)),
  month = Number(day.slice(5, 7)),
  seq = 0;
let days: Day[] = [],
  selection = new Map<string, Note>(),
  urls: string[] = [];
const revoke = () => {
  observer.disconnect();
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
};
const key = () => year + '-' + pad(month);
const marks = () => new Map(days.map((d) => [d.day, d]));
let skyTimer: number | undefined;
function sky() {
  clearTimeout(skyTimer);
  const now = new Date();
  const next = new Date(now);
  next.setHours(now.getHours() + 1, 0, 0, 0);
  skyTimer = window.setTimeout(sky, +next - +now);
  const h = new Date().getHours();
  document.body.dataset.light =
    h < 5 || h >= 20 ? 'night' : h < 8 ? 'dawn' : h < 17 ? 'day' : 'dusk';
}
sky();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    sky();
    calendar();
  } else {
    clearTimeout(skyTimer);
    root
      .querySelectorAll('video,audio')
      .forEach((v) => (v as HTMLMediaElement).pause());
  }
});
const localDays = new Map<string, Day>();
for (const m of index) {
  const v = localDays.get(m.day) ?? { day: m.day, count: 0, photos: 0 };
  v.count++;
  v.photos += m.photos;
  localDays.set(m.day, v);
}
async function loadMonth(k: string): Promise<Note[]> {
  if (!index.some((x) => x.day.startsWith(k))) return [];
  const r = await fetch(root.dataset.path + k + '.json');
  if (!r.ok) throw Error();
  return r.json();
}
// Only failed reads offer retry. Never replay an editor or submission action.
function readFailed(retry: () => Promise<void>) {
  status.replaceChildren(
    el('span', tr('时光档案暂时无法加载。', 'The archive could not load.')),
    ' ',
    btn(tr('重新加载', 'Try again'), retry, 'soft'),
  );
}
let corridor: ReturnType<typeof createCorridor> | undefined;
let releaseGallery = () => {};
let modern = false;
const gallery = $('corridor');

function closeGallery() {
  corridor?.destroy();
  corridor = undefined;
  releaseGallery();
}
function mode(inGallery: boolean) {
  root.dataset.mode = inGallery ? 'gallery' : 'index';
  gallery.hidden = !inGallery;
}
function galleryTools() {
  const buttons = [
    btn(tr('档案索引', 'Index'), async () => {
      mode(false);
      const target = corridor?.current() || today();
      await go(target);
      root.scrollIntoView({ block: 'start' });
    }),
  ];
  if (owner) {
    buttons.push(btn(tr('写记录', 'Write'), () => edit()));
    if (modern) buttons.push(btn(tr('时光胶囊', 'Time capsule'), capsules));
  } else if (live) buttons.push(guestButton());
  return buttons;
}
function viewerControls(n: Note) {
  const row = box('row');
  if (owner)
    row.append(
      hint(scopeLabels()[scopes.indexOf(n.visibility)]),
      btn(tr('编辑', 'Edit'), () => edit(n)),
      btn(tr('删除', 'Delete'), () => mutate([n], 'delete')),
    );
  if (n.visibility === 'public' && n.comments)
    row.append(btn(tr('留言', 'Comments'), () => comments(n)));
  return row;
}
async function translateRecord(n: Note) {
  const fields = ['body', 'place', 'category', 'tags', 'mood'] as const;
  const keys = fields.filter((k) => /[\u3400-\u9fff]/u.test(n[k] || ''));
  if (!keys.length || n.visibility !== 'public') return n;
  const copy = { ...n };
  try {
    for (const k of keys) {
      const parts = n[k]!.match(/[\s\S]{1,2900}/gu)!;
      const translated: string[] = [];
      for (let i = 0; i < parts.length; i += 3) {
        const res = await fetch(document.body.dataset.api + '/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texts: parts.slice(i, i + 3) }),
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) return copy;
        translated.push(...(await res.json()).texts);
      }
      copy[k] = translated.join('');
    }
  } catch {
    /* Keep original text if translation is unavailable. */
  }
  return copy;
}
async function boot() {
  translateCover();
  if (studio && !document.documentElement.classList.contains('is-owner'))
    return;
  owner = studio && live;
  const turn = ++seq;
  const oldLeft = $('time-reel').scrollLeft;
  const oldY = scrollY;
  const wasIndex = gallery.hidden;
  let id = '';
  try {
    id = decodeURIComponent(location.hash.slice(1));
  } catch {}
  status.textContent = tr('正在翻阅…', 'Opening…');
  try {
    const frames: Frame[] = [];
    const pending = new Map<string, Promise<Note[]>>();
    const legacy = new Map<string, Note>();
    modern = live;
    if (live) {
      let more = true;
      while (more) {
        try {
          const batch = await api<{ items: Frame[]; more: boolean }>(
            'timeline?offset=' + frames.length,
          );
          frames.push(...batch.items);
          more = batch.more && batch.items.length > 0;
        } catch (err) {
          // Keep the archive readable during the staged Worker rollout.
          if (frames.length || !(err instanceof Error) || err.message !== '404')
            throw err;
          modern = false;
          do {
            const notes = await api<Note[]>('list?offset=' + frames.length);
            for (const n of notes) {
              frames.push({
                id: n.id,
                day: dayOf(n.date),
                photo: n.media.find((m) => m.type.startsWith('image/')),
              });
              legacy.set(n.id, n);
            }
            more = notes.length === 30;
          } while (more && turn === seq);
        }
        if (turn !== seq) return;
      }
    } else frames.push(...index);
    if (turn !== seq) return;
    closeGallery();
    const assets = new Map<string, Promise<string>>();
    let disposed = false;
    releaseGallery = () => {
      disposed = true;
      for (const url of assets.values())
        void url.then((u) => URL.revokeObjectURL(u)).catch(() => {});
      assets.clear();
      pending.clear();
    };
    // Ephemeral per-view cache only. Never persist authenticated content.
    const media = (key: string) => {
      if (disposed) return Promise.reject(new Error('Closed'));
      if (!live) return Promise.resolve(key);
      if (!assets.has(key)) {
        const url = request('media?key=' + encodeURIComponent(key))
          .then((r) => r.blob())
          .then((data) => URL.createObjectURL(data))
          .catch((err) => {
            assets.delete(key);
            throw err;
          });
        assets.set(key, url);
      }
      return assets.get(key)!;
    };
    const original = async (i: number) => {
      const f = frames[i];
      if (legacy.has(f.id)) return legacy.get(f.id)!;
      const start = i - (i % 8);
      const k = live ? String(start) : f.day.slice(0, 7);
      if (!pending.has(k)) {
        const task = live
          ? api<Note[]>(
              'frames?ids=' +
                encodeURIComponent(
                  frames
                    .slice(start, start + 8)
                    .map((v) => v.id)
                    .join(','),
                ),
            )
          : loadMonth(k);
        pending.set(
          k,
          task.catch((err) => {
            pending.delete(k);
            throw err;
          }),
        );
        if (pending.size > 24) pending.delete(pending.keys().next().value!);
      }
      const note = (await pending.get(k)!).find((n) => n.id === f.id);
      if (!note || disposed) throw Error('Unavailable');
      return note;
    };
    // Render translations separately. Editors must always receive the original.
    const localized = new WeakMap<Note, Promise<Note>>();
    const originals = new WeakMap<Note, Note>();
    const load = async (i: number) => {
      const n = await original(i);
      if (!en() || n.visibility !== 'public') return n;
      if (!localized.has(n))
        localized.set(
          n,
          translateRecord(n).then((copy) => {
            originals.set(copy, n);
            return copy;
          }),
        );
      return localized.get(n)!;
    };
    status.textContent = '';
    mode(true);
    corridor = createCorridor({
      frames,
      load,
      media,
      tr,
      controls: (n) => viewerControls(originals.get(n) ?? n),
      tools: galleryTools,
      report,
    });
    if (id === 'new' && owner) {
      history.replaceState(null, '', location.pathname);
      edit();
    } else if (id && corridor.locate(id)) {
      return;
    } else if (/^month-\d{4}-\d\d$/.test(id) || /^\d{4}-\d\d-\d\d$/.test(id)) {
      mode(false);
      await go(id.startsWith('month-') ? id.slice(6) + '-01' : id);
      root.scrollIntoView();
    } else if (wasIndex) {
      mode(false);
      await go(day, yearly);
      scrollTo(0, oldY);
    } else {
      $('time-reel').scrollLeft = oldLeft;
      if (oldY) scrollTo(0, oldY);
    }
  } catch {
    if (turn === seq) readFailed(boot);
  }
}
async function capsules() {
  const title = tr('时光胶囊', 'Time capsule');
  modal(title);
  const sealed = await api<{ id: string; opensOn: string }[]>('capsules');
  if (
    !dialog.open ||
    !owner ||
    dialog.querySelector('h3')?.textContent !== title
  )
    return;
  dialog.append(
    el(
      'p',
      tr(
        '写给未来的自己。开启日北京时间零点前，任何人都无法查阅正文和附件。到期后按写下的日期收入私人档案。',
        'Write to your future self. No one can read the contents before midnight on the opening date (UTC+8). It then joins your private archive under the date you wrote it.',
      ),
    ),
    btn(
      tr('写一封信', 'Write a letter'),
      () => edit(undefined, true),
      'primary',
    ),
  );
  for (const item of sealed)
    dialog.append(
      el(
        'p',
        tr('已封存 · ', 'Sealed · ') +
          dateLabel(item.opensOn) +
          tr(' 开启', ''),
      ),
    );
}
function choose(k: string) {
  return go(days.find((d) => d.day.startsWith(k))?.day || k + '-01');
}
async function go(next: string, annual = false, focus = '') {
  if (
    !annual &&
    !focus &&
    next !== day &&
    location.hash &&
    location.hash !== '#new'
  )
    history.replaceState(null, '', '#' + next);
  if (focus && focus !== 'new')
    history.replaceState(null, '', '#' + encodeURIComponent(focus));
  const turn = ++seq;
  revoke();
  pages.replaceChildren();
  panel.replaceChildren();
  status.textContent = '';
  day = next;
  year = +day.slice(0, 4);
  month = +day.slice(5, 7);
  yearly = annual;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !month ||
    month > 12 ||
    year < 1000 ||
    year > 9999 ||
    +day.slice(-2) < 1 ||
    +day.slice(-2) > monthDays(year, month)
  )
    return void go(today());
  try {
    const data = live
      ? await api<Day[]>('days?year=' + year)
      : [...localDays.values()].filter((x) => x.day.startsWith(String(year)));
    if (turn !== seq) return;
    days = data;
    calendar();
    toolbar();
    if (annual) await review(turn);
    else await daily(turn, focus);
  } catch (error) {
    if (studio) throw error;
    if (turn === seq) readFailed(() => go(next, annual, focus));
  }
}
function jump(next: string) {
  history.replaceState(null, '', '#' + next);
  return go(next);
}
function move(delta: number) {
  if (yearly) delta = Math.sign(delta) * 12;
  const d = new Date(Date.UTC(year, month - 1 + delta, 1)),
    k = d.toISOString().slice(0, 7);
  if (yearly) return go(k + '-01', true);
  if (d.getUTCFullYear() !== year && live) return go(k + '-01');
  return choose(k);
}
function calendar() {
  const head = box('row spread');
  function arrow(text: string, n: number, label: string) {
    const b = btn(text, () => move(n), 'turn');
    b.ariaLabel = label;
    return b;
  }
  head.append(arrow('«', -12, tr('上一年', 'Previous year')));
  if (!yearly) head.append(arrow('‹', -1, tr('上个月', 'Previous month')));
  head.append(
    btn(
      yearly
        ? String(year)
        : new Date(year, month - 1).toLocaleDateString(tr('zh-CN', 'en-US'), {
            month: 'long',
            year: 'numeric',
          }),
      () => {
        folded = !folded;
        calendar();
      },
      'month-name',
    ),
  );
  if (!yearly) head.append(arrow('›', 1, tr('下个月', 'Next month')));
  head.append(arrow('»', 12, tr('下一年', 'Next year')));
  const grid = box('week' + (folded ? ' folded' : '')),
    map = marks();
  for (const w of tr('一 二 三 四 五 六 日', 'Mo Tu We Th Fr Sa Su').split(' '))
    grid.append(el('span', w));
  for (let i = 1; i <= monthDays(year, month); i++) {
    const s = key() + '-' + pad(i),
      v = map.get(s);
    const b = btn(
      String(i),
      () => jump(s),
      (v ? 'has ' : '') + (s === today() ? 'today' : ''),
    );
    if (i === 1)
      b.style.gridColumnStart = String(
        ((new Date(s + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1,
      );
    b.setAttribute('aria-pressed', String(s === day && !yearly));
    b.title =
      dateLabel(s) + (v ? ' · ' + v.count + tr(' 条记录', ' entries') : '');
    b.ariaLabel = b.title;
    grid.append(b);
  }
  const foot = box('row spread');
  foot.append(
    btn(tr('今天', 'Today'), () => jump(today()), 'soft'),
    btn(
      yearly ? tr('返回日历', 'Calendar') : tr('年度地图', 'Year map'),
      () => go(day, !yearly),
      'soft',
    ),
    btn(
      folded ? tr('展开', 'Expand') : tr('收起', 'Fold'),
      () => {
        folded = !folded;
        calendar();
      },
      'mobile',
    ),
  );
  if (yearly) {
    const months = box('distribution');
    const counts = Array.from({ length: 12 }, (_, i) =>
      days
        .filter((d) => d.day.startsWith(year + '-' + pad(i + 1)))
        .reduce((a, d) => a + d.count, 0),
    );
    for (const [i, n] of counts.entries()) {
      const b = btn(pad(i + 1), () => choose(year + '-' + pad(i + 1)));
      const bar = el('span');
      bar.style.width = (100 * n) / Math.max(...counts, 1) + '%';
      b.append(bar, el('small', String(n)));
      months.append(b);
    }
    foot.lastElementChild?.remove();
    cal.replaceChildren(head, foot, months);
  } else cal.replaceChildren(head, grid, foot);
}
let start = [0, 0];
cal.addEventListener(
  'touchstart',
  (e) => {
    start = [e.touches[0].clientX, e.touches[0].clientY];
  },
  { passive: true },
);
cal.addEventListener(
  'touchend',
  (e) => {
    const dx = e.changedTouches[0].clientX - start[0];
    if (
      Math.abs(dx) > 55 &&
      Math.abs(dx) > 1.6 * Math.abs(e.changedTouches[0].clientY - start[1])
    )
      void move((dx > 0 ? -1 : 1) * (yearly ? 12 : 1)).catch(report);
  },
  { passive: true },
);
async function random() {
  if (corridor?.rediscover) return corridor.rediscover();
  const eligible = index.filter((x) => x.day < today());
  const item = live
    ? await api<{ day: string; id: string } | null>('random')
    : eligible[Math.floor(Math.random() * eligible.length)];
  if (!item) {
    status.textContent = tr('还没有更早的记录。', 'No earlier entries yet.');
    return;
  }
  history.replaceState(null, '', '#' + item.id);
  await go(item.day, false, item.id);
}
function toolbar() {
  actions.replaceChildren(
    btn(tr('← 回到长廊', '← Gallery'), () => {
      history.replaceState(null, '', location.pathname + location.search);
      mode(true);
      corridor?.resume();
    }),
    btn(tr('随机回忆', 'Rediscover'), random),
    btn(tr('搜索', 'Search'), search),
  );
  if (owner) {
    actions.prepend(btn(tr('＋ 记录', '＋ Write'), () => edit(), 'primary'));
    actions.append(
      btn(tr('管理', 'Manage'), () => manage()),
      btn(tr('已选 ', 'Selected ') + selection.size, batch, 'soft'),
    );
  } else if (live) {
    actions.append(guestButton());
  }
}
function guestButton() {
  return btn(
    token() ? tr('退出受邀浏览', 'Sign out') : tr('受邀登录', 'Guest login'),
    async () => {
      if (token()) {
        await api('signout', {});
        sessionStorage.removeItem('archiveViewer');
        location.reload();
        return;
      }
      const nonce = crypto.randomUUID();
      sessionStorage.setItem('authNonce', nonce);
      location.assign(
        document.body.dataset.api +
          '/auth/start?viewer=1&nonce=' +
          nonce +
          '&redirect=' +
          encodeURIComponent(location.origin + base + '/auth/callback/'),
      );
    },
  );
}
async function daily(turn: number, focus: string) {
  const header = box('row spread sheet-nav'),
    body = box();
  const dates = days.map((x) => x.day).sort();
  async function neighbor(dir: number) {
    const other = live
      ? (await api<{ day?: string }>('neighbor?day=' + day + '&dir=' + dir)).day
      : dir < 0
        ? [...localDays.keys()]
            .filter((d) => d < day)
            .sort()
            .at(-1)
        : [...localDays.keys()].filter((d) => d > day).sort()[0];
    if (other) await jump(other);
    else
      status.textContent = tr('这个方向没有更多记录。', 'No further entries.');
  }
  const nav = box('row');
  nav.append(
    btn('‹ ' + tr('上一天', 'Earlier'), () => neighbor(-1)),
    btn(tr('下一天', 'Later') + ' ›', () => neighbor(1)),
  );
  header.append(el('h2', dateLabel(day)), nav);
  body.append(header);
  pages.append(body);
  if (!dates.includes(day))
    body.append(
      hint(tr('这一天，还没有留下记录。', 'No entries for this day.')),
    );
  else {
    const items = live
      ? await api<Note[]>('list?day=' + day)
      : (await loadMonth(key())).filter((x) => dayOf(x.date) === day);
    if (live)
      while (items.length < (marks().get(day)?.count || 0) && seq === turn) {
        const next = await api<Note[]>(
          'list?day=' + day + '&offset=' + items.length,
        );
        if (!next.length) break;
        items.push(...next);
      }
    if (seq !== turn) return;
    for (const item of items) body.append(entry(item));
    if (focus) {
      const target = document.getElementById(focus);
      if (target && body.contains(target))
        target.scrollIntoView({ block: 'nearest' });
    }
  }
  await anniversary(turn);
}
async function anniversary(turn: number) {
  const md = today().slice(5);
  const past = live
    ? await api<Note[]>('list?anniversary=' + md)
    : await localSearch(
        (n) => dayOf(n.date).slice(5) === md && dayOf(n.date) < today(),
        [
          ...new Set(
            index
              .filter((v) => v.day.endsWith(md))
              .map((v) => v.day.slice(0, 7)),
          ),
        ],
      );
  if (seq !== turn) return;
  if (!past.length) return;
  const list = box('memo');
  list.append(el('h3', tr('那年今日', 'On this day')));
  past.forEach((n) => list.append(summary(n)));
  pages.append(list);
}
function summary(n: Note) {
  return btn(
    dayOf(n.date) +
      ' · ' +
      (n.body || n.place || n.link || tr('影像与声音', 'Media')).slice(0, 80),
    () => corridor?.show(n.id) || go(dayOf(n.date), false, n.id),
  );
}
async function review(turn: number) {
  const out = box(),
    map = marks();
  out.append(
    el('h2', year + tr(' 年的生活地图', ' in review')),
    hint(
      days.reduce((a, d) => a + d.count, 0) +
        tr(' 条记录 · ', ' entries · ') +
        days.length +
        tr(' 天 · ', ' days · ') +
        days.reduce((a, d) => a + d.photos, 0) +
        tr(' 张照片', ' photos'),
    ),
  );
  const table = box('map');
  for (let m = 1; m <= 12; m++) {
    const r = box('strip'),
      k = year + '-' + pad(m),
      count = days
        .filter((d) => d.day.startsWith(k))
        .reduce((a, d) => a + d.count, 0);
    const label = btn(pad(m), () => choose(k));
    label.style.padding = '0';
    label.title = count + tr(' 条记录', ' entries');
    r.append(label);
    for (let i = 1; i <= monthDays(year, m); i++) {
      const s = k + '-' + pad(i),
        n = map.get(s)?.count || 0,
        b = btn('', () => jump(s), 'tile');
      b.dataset.n = String(Math.min(3, n));
      b.title = dateLabel(s) + ' · ' + n + tr(' 条记录', ' entries');
      b.ariaLabel = b.title;
      r.append(b);
    }
    table.append(r);
  }
  out.append(
    table,
    hint(
      tr('每月记录数（1 至 12 月）', 'Entries by month (Jan–Dec)') +
        '   ' +
        Array.from({ length: 12 }, (_, i) =>
          days
            .filter((d) => d.day.startsWith(year + '-' + pad(i + 1)))
            .reduce((a, d) => a + d.count, 0),
        ).join(' · '),
    ),
  );
  pages.append(out);
  if (!days.length) return;
  const top = [...days]
    .sort(
      (a, b) =>
        b.count - a.count || b.photos - a.photos || a.day.localeCompare(b.day),
    )
    .slice(0, 3);
  out.append(el('h3', tr('记录最多的日子', 'Most documented days')));
  for (const d of top) {
    const note = live
      ? (await api<Note[]>('list?day=' + d.day + '&limit=1'))[0]
      : (await loadMonth(d.day.slice(0, 7))).find(
          (n) => dayOf(n.date) === d.day,
        );
    if (turn !== seq) return;
    if (note) out.append(summary(note));
  }
  const photos = live
    ? await api<Note[]>(
        'list?from=' + year + '-01-01&to=' + year + '-12-31&type=image&limit=4',
      )
    : await localSearch(
        (n) => n.media.some((m) => m.type.startsWith('image/')),
        [
          ...new Set(
            days.filter((d) => d.photos).map((d) => d.day.slice(0, 7)),
          ),
        ],
        4,
      );
  if (turn !== seq) return;
  for (const n of photos)
    out.append(
      entry(
        {
          ...n,
          media: n.media.filter((m) => m.type.startsWith('image/')).slice(0, 1),
        },
        true,
      ),
    );
}
async function localSearch(
  match: (n: Note) => boolean,
  months = [...new Set(index.map((d) => d.day.slice(0, 7)))],
  limit = Infinity,
) {
  const hits: Note[] = [];
  for (const k of months) {
    hits.push(...(await loadMonth(k)).filter(match));
    if (hits.length >= limit) break;
  }
  return hits.slice(0, limit);
}
function search() {
  const f = el('form', '', 'form'),
    q = input('q', 'search'),
    from = input('from', 'date'),
    to = input('to', 'date'),
    cat = input('category');
  const type = select(
    'type',
    ['', 'text', 'image', 'video', 'audio', 'link', 'place'],
    tr(
      '全部 文字 图片 视频 音频 链接 位置',
      'All Text Photos Video Audio Links Places',
    ).split(' '),
  );
  const submit = el('button', tr('查找', 'Find'), 'primary');
  f.append(
    field(tr('关键词或标签', 'Text or tag'), q),
    field(tr('从', 'From'), from),
    field(tr('至', 'To'), to),
    field(tr('分类', 'Category'), cat),
    field(tr('类型', 'Media'), type),
  );
  if (owner)
    f.append(
      field(
        tr('来源', 'Source'),
        select(
          'source',
          ['', 'wechat', 'web', 'legacy'],
          tr('全部 微信 网站 历史', 'All WeChat Web Legacy').split(' '),
        ),
      ),
    );
  f.append(submit);
  panel.replaceChildren(f);
  q.focus();
  f.onsubmit = (e) => {
    e.preventDefault();
    const params = new URLSearchParams();
    new FormData(f).forEach((v, k) => {
      if (v) params.set(k, String(v));
    });
    const results = box();
    pages.replaceChildren(results);
    seq++;
    revoke();
    async function more(offset: number) {
      const hits = live
        ? await api<Note[]>('find', {
            ...Object.fromEntries(params),
            offset: String(offset),
          })
        : await localSearch(
            (n) =>
              (!from.value || dayOf(n.date) >= from.value) &&
              (!to.value || dayOf(n.date) <= to.value) &&
              (!type.value || mediaKinds(n).includes(type.value)) &&
              (!cat.value || cat.value === n.category) &&
              [n.body, n.place, n.link, n.tags, n.category]
                .join(' ')
                .toLowerCase()
                .includes(q.value.toLowerCase()),
          );
      if (!results.isConnected) return;
      if (!hits.length && !offset)
        results.append(hint(tr('没有匹配的记录。', 'No matching entries.')));
      hits.forEach((n) => results.append(summary(n)));
      if (live && hits.length === 30) {
        const next = btn(tr('更多', 'More'), async () => {
          await more(offset + 30);
          next.remove();
        });
        results.append(next);
      }
    }
    void more(0).catch(report);
  };
}
const scopes = ['private', 'invited', 'public'];
const scopeLabels = () => [
  tr('仅自己', 'Only me'),
  tr('受邀可见', 'Invited'),
  tr('公开', 'Public'),
];
const observer = new IntersectionObserver(
  (changes) => {
    for (const change of changes)
      if (change.isIntersecting) {
        const node = change.target as HTMLImageElement;
        observer.unobserve(node);
        void blob(node.dataset.key!)
          .then((url) => {
            if (node.isConnected) {
              node.src = url;
            }
          })
          .catch(report);
      }
  },
  { rootMargin: '200px' },
);
async function blob(key: string) {
  const data = await (
    await request('media?key=' + encodeURIComponent(key))
  ).blob();
  const u = URL.createObjectURL(data);
  urls.push(u);
  return u;
}
function entry(n: Note, preview = false, full = false) {
  const item = el('article', '', 'entry');
  if (!preview) item.id = n.id;
  const head = box('row spread');
  const time = new Date(n.date).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Shanghai',
  });
  head.append(
    el('span', (preview || full ? dayOf(n.date) + ' · ' : '') + time, 'stamp'),
  );
  if (owner && !preview) {
    const tools = box('row'),
      check = input('choose', 'checkbox');
    check.checked = selection.has(n.id);
    check.ariaLabel = tr('选择', 'Select');
    check.onchange = () => {
      if (check.checked && selection.size >= 40) {
        check.checked = false;
        status.textContent = tr(
          '每次最多选择 40 条。',
          'Select up to 40 entries.',
        );
        return;
      }
      if (check.checked) selection.set(n.id, n);
      else selection.delete(n.id);
      toolbar();
    };
    tools.append(
      check,
      hint(scopeLabels()[scopes.indexOf(n.visibility)]),
      btn(tr('编辑', 'Edit'), () => edit(n)),
      btn(tr('删除', 'Delete'), () => mutate([n], 'delete')),
    );
    head.append(tools);
  } else if (studio && !live) {
    for (const [key, title] of [
      ['edit', tr('编辑', 'Edit')],
      ['permission', tr('权限', 'Access')],
      ['trash', tr('删除', 'Delete')],
    ]) {
      const b = el('button', title);
      b.dataset.kind = 'moments';
      b.dataset[key] = n.id;
      head.append(b);
    }
  }
  item.append(head);
  if (!preview && corridor)
    head.prepend(
      btn(tr('展开记忆', 'Open memory'), () => corridor?.show(n.id)),
    );
  if (n.body) item.append(el('p', n.body));
  if (n.link && /^https?:\/\//i.test(n.link)) {
    const a = el('a', n.link);
    a.href = n.link;
    a.rel = 'noopener noreferrer';
    a.target = '_blank';
    item.append(a);
  }
  const pictures = box('pictures');
  for (const m of n.media) {
    if (m.type.startsWith('image/')) {
      const a = el('a') as HTMLAnchorElement & {
          original?: () => Promise<string>;
        },
        img = el('img');
      img.alt = tr('记录照片', 'Archive photo');
      img.loading = 'lazy';
      a.dataset.photo = '';
      if (live) {
        img.dataset.key = m.thumb || m.key;
        observer.observe(img);
        a.href = '#';
        a.original = async () => {
          const url = await blob(m.key);
          delete a.original;
          return url;
        };
      } else {
        a.href = m.key;
        img.src = m.thumb || m.key;
      }
      a.append(img);
      pictures.append(a);
    } else {
      const player = el(m.type.startsWith('video/') ? 'video' : 'audio');
      player.controls = true;
      player.preload = 'none';
      const play = btn(tr('加载并播放', 'Load and play'), async () => {
        player.src = live ? await blob(m.key) : m.key;
        play.replaceWith(player);
        if (!player.canPlayType(m.type)) {
          const download = el('a', tr('下载原文件', 'Download original'));
          download.href = player.src;
          download.download = m.key;
          item.append(download);
        } else await player.play();
      });
      item.append(play);
    }
  }
  if (pictures.childElementCount) item.append(pictures);
  item.append(
    hint(
      [
        n.place ? '⌖ ' + n.place : '',
        n.mood,
        n.category,
        n.tags,
        owner && n.source === 'wechat' ? tr('来自微信', 'WeChat') : '',
      ]
        .filter(Boolean)
        .join(' · '),
    ),
  );
  if (n.comments && n.visibility === 'public' && !preview)
    item.append(btn(tr('留言', 'Comments'), () => comments(n)));
  return item;
}
async function comments(n: Note) {
  const rows = await api<{ message: string }[]>('comments?id=' + n.id);
  modal(tr('留言', 'Comments'));
  rows.forEach((c) => dialog.append(el('p', c.message)));
  const text = el('textarea');
  text.maxLength = 500;
  text.placeholder = tr('审核通过后展示', 'Shown after review');
  dialog.append(
    text,
    btn(
      tr('送审', 'Submit for review'),
      async () => {
        await api('comment', { id: n.id, message: text.value });
        dialog.close();
        status.textContent = tr('已送审。', 'Awaiting review.');
      },
      'primary',
    ),
  );
}
async function refresh() {
  selection.clear();
  dialog.close();
  await boot();
}
function edit(n?: Note, seal = false) {
  modal(
    seal ? tr('写给未来', 'To my future self') : tr('时光档案', 'Time Archive'),
  );
  const form = el('form', '', 'form'),
    body = el('textarea'),
    date = input(
      'date',
      'datetime-local',
      new Date(+new Date(n?.date || Date.now()) + 28800000)
        .toISOString()
        .slice(0, 19),
    );
  const mood = input('mood', 'text', n?.mood);
  mood.maxLength = 300;
  const opens = input('opensOn', 'date');
  opens.min = dayOf(new Date(Date.now() + 86400000));
  opens.required = seal;
  date.step = '1';
  date.required = true;
  body.value = n?.body || '';
  body.maxLength = 50000;
  const place = input('place', 'text', n?.place),
    link = input('link', 'url', n?.link),
    cat = input('category', 'text', n?.category),
    tags = input('tags', 'text', n?.tags),
    scope = select(
      'visibility',
      scopes,
      scopeLabels(),
      n?.visibility || 'private',
    ),
    allow = input('comments', 'checkbox'),
    files = input('files', 'file');
  files.multiple = true;
  files.accept =
    'image/jpeg,image/png,image/webp,image/gif,audio/mpeg,audio/wav,audio/mp4,video/mp4,video/webm';
  allow.checked = !!n?.comments;
  const rights = field(tr('允许公开留言', 'Allow public comments'), allow);
  scope.onchange = () => {
    rights.hidden = scope.value !== 'public';
  };
  rights.hidden = scope.value !== 'public';
  const keep = (n?.media || []).map((m) => {
    const c = input('keep', 'checkbox');
    c.checked = true;
    return { m, c };
  });
  form.append(
    seal
      ? field(tr('开启日期（北京）', 'Open on (UTC+8)'), opens)
      : field(tr('时间（北京）', 'Time (UTC+8)'), date),
    ...(modern ? [field(tr('心情（选填）', 'Mood (optional)'), mood)] : []),
    field(tr('正文', 'Text'), body),
    field(tr('位置', 'Place'), place),
    field(tr('链接', 'Link'), link),
    field(tr('分类', 'Category'), cat),
    field(tr('标签', 'Tags'), tags),
    ...keep.map(({ c, m }, i) =>
      field(tr('保留附件 ', 'Keep ') + (i + 1) + ' · ' + m.type, c),
    ),
    field(tr('添加照片、音频或视频', 'Add photos, audio or video'), files),
    ...(seal ? [] : [field(tr('谁可以看', 'Visibility'), scope)]),
    rights,
  );
  const save = el(
    'button',
    seal ? tr('封存', 'Seal') : tr('保存', 'Save'),
    'primary',
  );
  form.append(save);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    if (
      scope.value === 'public' &&
      n?.visibility !== 'public' &&
      !confirm(tr('确认向所有人公开？', 'Make this visible to everyone?'))
    )
      return;
    if (
      seal &&
      !confirm(
        tr(
          '封存后直至开启日均无法查看或编辑，确认封存？',
          'You cannot read or edit this before the opening date. Seal it?',
        ),
      )
    )
      return;
    save.disabled = true;
    try {
      const data = new FormData();
      data.set(
        'record',
        JSON.stringify({
          id: n?.id,
          version: n?.version,
          date: new Date(date.value + '+08:00').toISOString(),
          body: body.value,
          mood: mood.value,
          ...(seal ? { opensOn: opens.value } : {}),
          place: place.value,
          link: link.value,
          category: cat.value,
          tags: tags.value,
          visibility: scope.value,
          comments: scope.value === 'public' && allow.checked,
          keep: keep.filter((x) => x.c.checked).map((x) => x.m.key),
        }),
      );
      for (const file of files.files || []) {
        data.append('asset', file);
        if (file.type.startsWith('image/')) {
          const img = await createImageBitmap(file);
          const canvas = el('canvas'),
            ratio = Math.min(1, 720 / Math.max(img.width, img.height));
          canvas.width = Math.max(1, img.width * ratio);
          canvas.height = Math.max(1, img.height * ratio);
          canvas
            .getContext('2d')!
            .drawImage(img, 0, 0, canvas.width, canvas.height);
          img.close();
          const thumb = await new Promise<Blob | null>((res) =>
            canvas.toBlob(res, 'image/webp', 0.8),
          );
          if (thumb) data.append('thumb', thumb);
        }
      }
      if (seal) {
        await api('seal', data);
        await capsules();
        return;
      }
      const note = await api<Note>('save', data);
      day = dayOf(note.date);
      history.replaceState(null, '', '#' + note.id);
      await refresh();
    } catch (e) {
      report(e);
    } finally {
      save.disabled = false;
    }
  };
  dialog.append(form);
}
async function mutate(notes: Note[], action: string) {
  if (!notes.length) return;
  if (
    ['delete', 'public'].includes(action) &&
    !confirm(
      (action === 'delete'
        ? tr('确认删除', 'Delete')
        : tr('确认公开', 'Publish')) +
        ' ' +
        notes.length +
        tr(' 条记录？', ' entries?'),
    )
  )
    return;
  await api('batch', {
    records: notes.map(({ id, version }) => ({ id, version })),
    action,
  });
  await refresh();
  if (action === 'draft')
    status.textContent = tr(
      '已复制到人生随笔私人草稿。',
      'Copied to private essay drafts.',
    );
}
function batch() {
  if (!selection.size) {
    status.textContent = tr(
      '勾选记录后可跨日期批量管理。',
      'Select entries across dates to manage them together.',
    );
    return;
  }
  modal(tr('批量管理', 'Manage selection'));
  const list = [...selection.values()];
  for (const [i, a] of [...scopes, 'draft', 'delete'].entries())
    dialog.append(
      btn(
        [
          ...scopeLabels(),
          tr('转为随笔草稿', 'Copy to essay draft'),
          tr('删除', 'Delete'),
        ][i],
        () => mutate(list, a),
      ),
    );
  dialog.append(btn(tr('清空选择', 'Clear selection'), refresh));
}
async function manage(offset = 0) {
  const { users, messages } = await api<{
    users: { kind: string; uid: string }[];
    messages: {
      id: string;
      message: string;
      approved: number;
      entry: string;
    }[];
  }>('manage?offset=' + offset);
  modal(tr('档案管理', 'Archive settings'));
  dialog.append(
    btn(tr('导出档案和附件', 'Export entries and media'), exportData, 'soft'),
  );
  for (const kind of ['github', 'wechat']) {
    const name =
      kind === 'github'
        ? tr('受邀者 GitHub 数字 ID', 'Invited GitHub numeric ID')
        : tr('微信白名单 OpenID', 'WeChat OpenID');
    const f = input('uid');
    f.placeholder = name;
    const update = async (uid: string, remove: boolean) => {
      await api('access', { kind, uid, remove });
      await manage();
    };
    dialog.append(
      el('h3', name),
      f,
      btn(tr('添加', 'Add'), () => update(f.value.trim(), false)),
    );
    for (const u of users.filter((u) => u.kind === kind))
      dialog.append(btn(u.uid + ' ×', () => update(u.uid, true)));
  }
  dialog.append(el('h3', tr('留言管理', 'Comment review')));
  if (offset)
    dialog.append(btn(tr('上一页', 'Previous'), () => manage(offset - 100)));
  if (messages.length === 100)
    dialog.append(btn(tr('下一页', 'Next'), () => manage(offset + 100)));
  for (const m of messages) {
    const row = box();
    row.append(
      hint(m.approved ? tr('已通过', 'Approved') : tr('待审核', 'Pending')),
      btn(tr('查看记录', 'Open entry'), async () => {
        dialog.close();
        location.hash = m.entry;
        await boot();
      }),
      el('p', m.message),
    );
    for (const remove of m.approved ? [true] : [false, true])
      row.append(
        btn(remove ? tr('删除', 'Delete') : tr('通过', 'Approve'), async () => {
          await api('moderate', { id: m.id, remove });
          await manage();
        }),
      );
    dialog.append(row);
  }
}
async function exportData() {
  const { Zip, ZipPassThrough } = await import('fflate');
  const pieces: BlobPart[] = [];
  const zip = new Zip((err, chunk, final) => {
    if (err) throw err;
    pieces.push(new Uint8Array(chunk));
    if (final) {
      const a = el('a');
      a.href = URL.createObjectURL(
        new Blob(pieces, { type: 'application/zip' }),
      );
      a.download = 'Ethanverse-' + today() + '.zip';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }
  });
  function add(name: string, bytes: Uint8Array) {
    const file = new ZipPassThrough(name);
    zip.add(file);
    file.push(bytes, true);
  }
  for (let offset = 0; ; offset += 30) {
    const notes = await api<Note[]>('list?offset=' + offset);
    for (const n of notes) {
      add(n.id + '.json', new TextEncoder().encode(JSON.stringify(n)));
      for (const m of n.media)
        for (const key of [m.key, m.thumb])
          if (key)
            add(
              key,
              new Uint8Array(
                await (await request('media?key=' + key)).arrayBuffer(),
              ),
            );
    }
    if (notes.length < 30) break;
  }
  zip.end();
}
window.addEventListener('hashchange', () => void boot().catch(report));
window.addEventListener('archive:new', () => {
  if (owner) edit();
});
window.addEventListener('ethanverse:owner-change', () => {
  if (!studio) return;
  if (document.documentElement.classList.contains('is-owner'))
    void boot().catch(report);
  else {
    seq++;
    closeGallery();
    owner = false;
    selection.clear();
    dialog.close();
    dialog.replaceChildren();
    pages.replaceChildren();
    cal.replaceChildren();
    actions.replaceChildren();
    panel.replaceChildren();
    revoke();
  }
});
window.addEventListener('app:languagechange', () => {
  translateCover();
  if (corridor) void boot().catch(report);
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted && live) location.reload();
});
void boot().catch(report);
