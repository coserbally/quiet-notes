export function setupFeed(refresh: () => void, t: (key: string) => string) {
  const pages = [...document.querySelectorAll<HTMLElement>('[data-feed]')];
  if (!pages.length) return;
  const indexes = new Map<string, number>();
  pages.forEach((page, i) => {
    for (const id of JSON.parse(decodeURIComponent(page.dataset.ids!))) {
      if (id) indexes.set(id, i);
    }
    const month = page.parentElement?.id;
    if (month && !indexes.has(month)) indexes.set(month, i);
  });
  let loaded = 0;
  let requested = 0;
  let active = false;
  let target = '';
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting && e.target === sentinel))
        void load(loaded + 1);
    },
    { rootMargin: '280px' },
  );
  let sentinel: Element;
  function watch() {
    observer.disconnect();
    if (loaded >= pages.length) return;
    sentinel = pages[loaded];
    observer.observe(sentinel);
  }
  async function load(to: number) {
    requested = Math.max(requested, to);
    if (active) return;
    active = true;
    try {
      while (loaded < requested && loaded < pages.length) {
        const batch = pages.slice(loaded, Math.min(requested, loaded + 4));
        const fragments = await Promise.all(
          batch.map(async (page) => {
            const response = await fetch(page.dataset.feed!);
            if (!response.ok) throw new Error('Feed unavailable');
            const { fragment } = await response.json();
            if (typeof fragment !== 'string') throw new Error('Invalid feed');
            return fragment;
          }),
        );
        for (const fragment of fragments) {
          const page = pages[loaded++];
          page.insertAdjacentHTML('beforebegin', fragment);
          page.remove();
        }
        refresh();
      }
      if (target)
        document.getElementById(target)?.scrollIntoView({ block: 'start' });
      target = '';
      watch();
    } catch {
      observer.disconnect();
      const link = document.createElement('a');
      link.href =
        './full.html' + (target ? '#' + encodeURIComponent(target) : '');
      link.dataset.i18n = 'browseAll';
      link.textContent = t('browseAll');
      pages[loaded]?.before(link);
    } finally {
      active = false;
    }
  }
  function jump(id: string) {
    target = '';
    const page = indexes.get(id);
    if (page === undefined || page < loaded) return;
    target = id;
    void load(page + 1);
  }
  const followHash = () => {
    try {
      jump(decodeURIComponent(location.hash.slice(1)));
    } catch {
      // A malformed external hash must not interrupt the rest of the page.
      target = '';
    }
  };
  window.addEventListener('hashchange', followHash);
  watch();
  followHash();
  return jump;
}
