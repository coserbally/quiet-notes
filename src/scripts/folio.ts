const pages = [...document.querySelectorAll('article')];
const get = (id: string) => document.getElementById(id)!;
const openDialog = (id: string) => (get(id) as HTMLDialogElement).showModal();
let current = 0;
function show(n: number) {
  if (!pages.length) return;
  current = (n + pages.length) % pages.length;
  pages.forEach((p, i) => (p.hidden = i !== current));
  document
    .querySelectorAll<HTMLElement>('[data-go]')
    .forEach((b) =>
      b.setAttribute('aria-current', String(Number(b.dataset.go) === current)),
    );
  document.querySelector('output')!.textContent = String(current + 1).padStart(
    2,
    '0',
  );
  history.replaceState(null, '', '#' + pages[current].dataset.id);
}
if (pages.length) {
  get('prev').onclick = () => show(current - 1);
  get('next').onclick = () => show(current + 1);
  const start = pages.findIndex((p) => p.dataset.id === location.hash.slice(1));
  if (start >= 0) show(start);
}
get('index').onclick = () => openDialog('grid');
get('info').onclick = () => openDialog('about');
get('mode').onclick = () =>
  get('mode').setAttribute(
    'aria-pressed',
    String(document.body.classList.toggle('light')),
  );
document.querySelectorAll<HTMLElement>('[data-go]').forEach(
  (b) =>
    (b.onclick = () => {
      b.closest('dialog')?.close();
      show(Number(b.dataset.go));
    }),
);
document.querySelectorAll<HTMLElement>('.expand,.stack').forEach(
  (b) =>
    (b.onclick = () => {
      const src =
        pages[current].querySelector<HTMLImageElement>('.layer0 img')!;
      const dest = get('viewer').querySelector('img')!;
      dest.src = src.src;
      dest.alt = src.alt;
      openDialog('viewer');
    }),
);
document.querySelectorAll('dialog').forEach(
  (d) =>
    (d.onclick = (e) => {
      if (
        e.target === d ||
        (e.target as Element).closest('.close') ||
        d.id === 'viewer'
      )
        d.close();
    }),
);
window.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  if (e.key === 'ArrowRight') show(current + 1);
  if (e.key === 'ArrowLeft') show(current - 1);
});
let x = 0,
  y = 0;
const main = document.querySelector('main')!;
main.ontouchstart = (e) => {
  x = e.touches[0].clientX;
  y = e.touches[0].clientY;
};
main.ontouchend = (e) => {
  const dx = e.changedTouches[0].clientX - x;
  if (Math.abs(dx) > Math.max(55, Math.abs(e.changedTouches[0].clientY - y)))
    show(current + (dx < 0 ? 1 : -1));
};
get('map').onclick = () => openDialog('globe');
