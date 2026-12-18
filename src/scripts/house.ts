export function house(setStudy: (visible: boolean) => void) {
  const main = document.querySelector('main')!;
  const trigger = document.querySelector<HTMLButtonElement>('#house-open')!;
  const map = document.querySelector<HTMLDialogElement>('#house-map')!;
  const close = map.querySelector('button')!;
  const wings = [...main.querySelectorAll<HTMLElement>('[data-wing]')];
  const words = [...main.querySelectorAll<HTMLElement>('[data-en]')].map(
    (el) => ({
      el,
      zh: el.textContent!,
      en: el.dataset.en!,
    }),
  );
  let english = false;
  let timer = 0;
  const localize = (en: boolean) => {
    english = en;
    for (const word of words) word.el.textContent = en ? word.en : word.zh;
    close.ariaLabel = en ? 'Close' : '关闭';
  };
  trigger.onclick = () => map.showModal();
  close.onclick = () => map.close();
  map.onclick = (e) => {
    if ((e.target as Element).closest('a')) map.close();
    if (e.target === map) {
      const bounds = map.getBoundingClientRect();
      if (
        e.clientX < bounds.left ||
        e.clientX > bounds.right ||
        e.clientY < bounds.top ||
        e.clientY > bounds.bottom
      )
        map.close();
    }
  };
  function enter() {
    const room = wings.find((el) => '#' + el.dataset.wing === location.hash);
    const key = room?.dataset.wing ?? 'study';
    if (main.dataset.room === key) return;
    const previous = main.dataset.room;
    main.dataset.room = key;
    clearTimeout(timer);
    for (const dialog of document.querySelectorAll<HTMLDialogElement>(
      'dialog[open]',
    ))
      dialog.close();
    for (const link of map.querySelectorAll('a')) {
      if (link.hash === '#' + key)
        link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    for (const wing of wings) {
      wing.hidden = wing !== room;
      wing.querySelector<HTMLElement>('.house-note')!.hidden = true;
    }
    if (room) {
      const image = room.querySelector('img')!;
      if (!image.hasAttribute('src')) image.src = image.dataset.src!;
    }
    setStudy(!room);
    if (previous) {
      trigger.focus({ preventScroll: true });
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const from =
          key === 'cellar' || previous === 'observatory'
            ? '0 8%'
            : key === 'observatory' || previous === 'cellar'
              ? '0 -8%'
              : '5% 0';
        (room ?? main.querySelector('#pan')!).animate(
          [
            { opacity: 0, translate: from, scale: 0.94 },
            { opacity: 1, translate: '0 0', scale: 1 },
          ],
          { duration: 650, easing: 'cubic-bezier(.2,.65,.2,1)' },
        );
      }
    }
  }
  for (const button of main.querySelectorAll<HTMLButtonElement>(
    '.spot[data-action]',
  )) {
    button.onclick = () => {
      const wing = button.closest<HTMLElement>('.wing')!;
      const note = wing.querySelector<HTMLElement>('.house-note')!;
      const clock = button.dataset.action === 'clock';
      if (!clock) wing.classList.add('found');
      note.textContent = clock
        ? new Date().toLocaleTimeString(english ? 'en' : 'zh-CN')
        : english
          ? 'A tiny rocket! Tap it to fly to the observatory.'
          : '找到一枚小火箭！点它飞往观星阁。';
      note.hidden = false;
      clearTimeout(timer);
      timer = window.setTimeout(() => (note.hidden = true), 4200);
    };
  }
  window.addEventListener('hashchange', enter);
  enter();
  return { localize, map };
}
