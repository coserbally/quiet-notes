import type * as maplibregl from 'maplibre-gl';

interface GeoPlace {
  id: string;
  kind: 'country' | 'province';
  zh: string;
  en: string;
  aliases: string[];
  lng: number;
  lat: number;
  area: number;
  bbox: [number, number, number, number] | null;
}

const normalize = (value: string) =>
  value.toLowerCase().replace(/[\s\-'’.·]/g, '');

function score(place: GeoPlace, query: string): number {
  const q = normalize(query);
  if (!q) return -1;
  const names = [place.zh, place.en, ...place.aliases].map(normalize);
  let best = -1;
  for (const name of names) {
    if (name === q) best = Math.max(best, 100);
    else if (name.startsWith(q)) best = Math.max(best, 80 - name.length);
    else if (name.includes(q)) best = Math.max(best, 55 - name.length);
    else {
      // Subsequence fuzzy match (e.g. initials / skipped chars).
      let i = 0;
      for (const ch of name) if (ch === q[i]) i++;
      if (i === q.length) best = Math.max(best, 30 - name.length);
    }
  }
  return best;
}

/** Zoom that frames the place's real extent in the current viewport. */
export function fitZoom(
  place: GeoPlace,
  viewportW: number,
  viewportH: number,
): number {
  let spanLng: number;
  let spanLat: number;
  if (place.bbox) {
    spanLng = Math.min(150, Math.max(0.2, place.bbox[2] - place.bbox[0]));
    spanLat = Math.max(0.2, place.bbox[3] - place.bbox[1]);
  } else {
    const diameterKm = 2 * Math.sqrt(Math.max(20, place.area) / Math.PI);
    spanLat = Math.max(0.15, diameterKm / 111);
    spanLng = spanLat / Math.max(0.25, Math.cos((place.lat * Math.PI) / 180));
  }
  const zLng = Math.log2((viewportW * 0.84) / ((512 * spanLng) / 360));
  const zLat = Math.log2((viewportH * 0.8) / ((512 * spanLat) / 180));
  return Math.max(1.3, Math.min(11, Math.min(zLng, zLat)));
}

type GeoLang = 'zh' | 'en';

const GEO_STRINGS: Record<
  GeoLang,
  {
    placeholder: string;
    close: string;
    loading: string;
    empty: string;
    failed: string;
  }
> = {
  zh: {
    placeholder: '探索世界',
    close: '关闭搜索',
    loading: '正在加载…',
    empty: '没有匹配的国家或省份',
    failed: '加载失败，请重试',
  },
  en: {
    placeholder: 'Explore the world',
    close: 'Close search',
    loading: 'Loading…',
    empty: 'No matching country or province',
    failed: 'Failed to load, please retry',
  },
};

/**
 * Geographic locator overlay for the guest globe.
 *
 * The menu only carries an entry point: `#geo-search-open` once the
 * layout ships it, or the legacy `#geo-search-input` until then
 * (focusing / tapping it opens the overlay instead of typing in the
 * menu). Triggers are bound by delegation, so the markup swap needs
 * no change here. The overlay itself is built at runtime, floats
 * over the upper middle of the page, and is removed on destroy.
 *
 * Selecting a place closes the overlay, flies the globe there with
 * a zoom fitted to the place's real extent, keeps the soft ring
 * glow, and dispatches `earth-boundary-glow` on window with
 * `{ id, kind, lng, lat, bbox }` for the boundary-particle module.
 */
export function setupGeoSearch(
  map: maplibregl.Map,
  onLocateStart: () => void,
): () => void {
  // A previous instance that was never destroyed (HMR / re-init)
  // must not leave a second overlay behind.
  document.querySelector('.geo-search-overlay')?.remove();
  const legacyList = document.querySelector<HTMLUListElement>(
    '#geo-search-results',
  );
  if (legacyList) legacyList.hidden = true;

  const overlay = document.createElement('div');
  overlay.className = 'geo-search-overlay';
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  const panel = document.createElement('div');
  panel.className = 'geo-search-panel';

  const bar = document.createElement('div');
  bar.className = 'geo-search-bar';

  const icon = document.createElement('span');
  icon.className = 'geo-search-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML =
    '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/>' +
    '<path d="m20 20-3.8-3.8"/></svg>';

  const input = document.createElement('input');
  input.className = 'geo-search-field';
  input.type = 'search';
  input.autocomplete = 'off';
  input.autocapitalize = 'off';
  input.spellcheck = false;
  input.setAttribute('enterkeyhint', 'search');
  // app.ts translate() syncs [data-placeholder] inputs (and their
  // aria-label) to the single current language on every toggle.
  input.dataset.placeholder = 'geoSearchPlaceholder';
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', 'geo-search-overlay-results');

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'geo-search-close';
  closeButton.textContent = '×';

  const list = document.createElement('ul');
  list.className = 'geo-search-list';
  list.id = 'geo-search-overlay-results';
  list.hidden = true;
  list.setAttribute('role', 'listbox');

  bar.append(icon, input, closeButton);
  panel.append(bar, list);
  overlay.append(panel);
  document.body.append(overlay);

  let places: GeoPlace[] | null = null;
  let loading: Promise<void> | null = null;
  let loadFailed = false;
  let results: GeoPlace[] = [];
  let active = -1;
  let isOpen = false;
  let destroyed = false;

  function currentLang(explicit?: string | null): GeoLang {
    if (explicit === 'en' || explicit === 'zh') return explicit;
    const root = document.documentElement;
    if (root.dataset.lang === 'en' || root.dataset.lang === 'zh')
      return root.dataset.lang;
    return root.lang.toLowerCase().startsWith('en') ? 'en' : 'zh';
  }

  function applyLanguage(explicit?: string | null) {
    const strings = GEO_STRINGS[currentLang(explicit)];
    // Single-language placeholder / labels, never bilingual.
    input.placeholder = strings.placeholder;
    input.setAttribute('aria-label', strings.placeholder);
    overlay.setAttribute('aria-label', strings.placeholder);
    closeButton.setAttribute('aria-label', strings.close);
    closeButton.title = strings.close;
    // Until the layout swaps in the entry button, the legacy menu
    // input is still visible before it is tapped: keep it in sync.
    const legacyInput =
      document.querySelector<HTMLInputElement>('#geo-search-input');
    if (legacyInput) {
      legacyInput.placeholder = strings.placeholder;
      legacyInput.setAttribute('aria-label', strings.placeholder);
    }
  }

  function ensureData() {
    if (places) return Promise.resolve();
    loading ??= import('../data/geo-places.json')
      .then((mod) => {
        places = (mod.default as { places: GeoPlace[] }).places;
        loadFailed = false;
      })
      .catch(() => {
        loadFailed = true;
        loading = null; // allow a retry on the next keystroke / open
      })
      .then(() => render(true));
    return loading;
  }

  function closeMenuDetails(trigger?: Element | null) {
    trigger?.closest('details')?.removeAttribute('open');
    document
      .querySelectorAll<HTMLDetailsElement>('details.home-account')
      .forEach((details) => {
        details.open = false;
      });
  }

  function locate(place: GeoPlace) {
    close();
    closeMenuDetails();
    onLocateStart();
    const container = map.getContainer();
    const zoom = fitZoom(place, container.clientWidth, container.clientHeight);
    const center = map.getCenter();
    const dLng = Math.abs(((place.lng - center.lng + 540) % 360) - 180);
    const dLat = Math.abs(place.lat - center.lat);
    const distance = Math.hypot(dLng, dLat);
    const duration = Math.min(4200, 1900 + distance * 14);
    // Boundary particles sync their start with the flight.
    window.dispatchEvent(
      new CustomEvent('earth-boundary-glow', {
        detail: {
          id: place.id,
          kind: place.kind,
          lng: place.lng,
          lat: place.lat,
          bbox: place.bbox ? ([...place.bbox] as GeoPlace['bbox']) : null,
          // Light the boundary as the flight arrives, not at takeoff.
          delayMs: Math.max(0, duration - 900),
        },
      }),
    );
    map.flyTo({
      center: [place.lng, place.lat],
      zoom,
      duration,
      curve: 1.35,
      essential: true,
    });
    input.value = '';
    const legacyInput =
      document.querySelector<HTMLInputElement>('#geo-search-input');
    if (legacyInput) legacyInput.value = '';
    results = [];
    active = -1;
    list.hidden = true;
    list.replaceChildren();
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }

  function paintActive(scroll = false) {
    list.querySelectorAll('.geo-result').forEach((el, index) => {
      const isActive = index === active;
      el.classList.toggle('is-active', isActive);
      el.closest('[role="option"]')?.setAttribute(
        'aria-selected',
        String(isActive),
      );
      if (isActive && scroll) el.scrollIntoView({ block: 'nearest' });
    });
    if (active >= 0 && results[active]) {
      input.setAttribute(
        'aria-activedescendant',
        `geo-search-option-${active}`,
      );
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  function renderNote(text: string) {
    const item = document.createElement('li');
    item.className = 'geo-search-empty';
    item.textContent = text;
    list.replaceChildren(item);
    list.hidden = false;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }

  function render(keepActive = false) {
    if (destroyed) return;
    const query = input.value.trim();
    if (!query) {
      results = [];
      active = -1;
      list.hidden = true;
      list.replaceChildren();
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      return;
    }
    const strings = GEO_STRINGS[currentLang()];
    if (!places) {
      results = [];
      active = -1;
      renderNote(loadFailed ? strings.failed : strings.loading);
      return;
    }
    results = places
      .map((place) => ({ place, s: score(place, query) }))
      .filter((entry) => entry.s > 0)
      .sort((a, b) => b.s - a.s || b.place.area - a.place.area)
      .slice(0, 8)
      .map((entry) => entry.place);
    if (!results.length) {
      active = -1;
      renderNote(strings.empty);
      return;
    }
    active = keepActive && active >= 0 && active < results.length ? active : 0;
    list.replaceChildren(
      ...results.map((place, index) => {
        const item = document.createElement('li');
        item.id = `geo-search-option-${index}`;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(index === active));
        const button = document.createElement('button');
        button.type = 'button';
        button.tabIndex = -1; // keyboard stays in the input (combobox)
        button.className =
          'geo-result' + (index === active ? ' is-active' : '');
        const main = document.createElement('span');
        main.textContent = place.zh;
        const sub = document.createElement('small');
        sub.textContent = `${place.en} · ${place.kind === 'province' ? '省份' : '国家'}`;
        button.append(main, sub);
        button.addEventListener('click', () => locate(place));
        button.addEventListener('mouseenter', () => {
          if (active !== index) {
            active = index;
            paintActive();
          }
        });
        item.append(button);
        return item;
      }),
    );
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    paintActive();
  }

  function open(trigger?: Element | null) {
    if (destroyed) return;
    closeMenuDetails(trigger);
    applyLanguage();
    if (!isOpen) {
      isOpen = true;
      overlay.hidden = false;
      document
        .querySelector('#geo-search-open')
        ?.setAttribute('aria-expanded', 'true');
    }
    void ensureData();
    render(true);
    // Synchronous focus inside the tap/click handler so mobile
    // browsers raise the keyboard; reopening keeps the last query
    // selected so typing replaces it, searching again just works.
    input.focus({ preventScroll: true });
    if (input.value) input.select();
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    overlay.hidden = true;
    document
      .querySelector('#geo-search-open')
      ?.setAttribute('aria-expanded', 'false');
    input.blur();
  }

  const onDocumentClick = (event: MouseEvent) => {
    const target = event.target as Element | null;
    const openButton = target?.closest?.('#geo-search-open');
    if (openButton) {
      event.preventDefault();
      open(openButton);
      return;
    }
    // Fallback while the layout still ships the in-menu input.
    const legacyInput = target?.closest?.('#geo-search-input');
    if (legacyInput && !isOpen) open(legacyInput);
  };

  const onFocusIn = (event: FocusEvent) => {
    const target = event.target as Element | null;
    if (target?.id === 'geo-search-input' && !isOpen) open(target);
  };

  const onOverlayClick = (event: MouseEvent) => {
    // Clicking the blank backdrop (not the panel) dismisses.
    if (event.target === overlay) close();
  };

  const onInput = () => {
    void ensureData();
    render();
  };

  const onInputKeydown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!results.length) return;
      event.preventDefault();
      active =
        (active + (event.key === 'ArrowDown' ? 1 : -1) + results.length) %
        results.length;
      paintActive(true);
    } else if (event.key === 'Enter') {
      if (results[active]) {
        event.preventDefault();
        locate(results[active]);
      }
    }
  };

  // Capture phase so Escape / Tab are handled before page-level
  // handlers (menu, dialogs) see them while the overlay is up.
  const onDocumentKeydown = (event: KeyboardEvent) => {
    if (!isOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Tab') {
      const focusables = [input, closeButton];
      const index = focusables.indexOf(
        document.activeElement as HTMLInputElement,
      );
      if (index === -1) {
        event.preventDefault();
        input.focus({ preventScroll: true });
      } else if (event.shiftKey && index === 0) {
        event.preventDefault();
        closeButton.focus({ preventScroll: true });
      } else if (!event.shiftKey && index === focusables.length - 1) {
        event.preventDefault();
        input.focus({ preventScroll: true });
      }
    }
  };

  // app.ts translate() dispatches this after syncing html lang,
  // [data-i18n] and [data-placeholder]; re-apply the overlay's own
  // single-language copy (close label, empty/loading notes).
  const onLanguageChange = (event: Event) => {
    const language = (event as CustomEvent<{ language?: string }>).detail
      ?.language;
    applyLanguage(language);
    if (isOpen) render(true);
  };

  const onStorage = (event: StorageEvent) => {
    if (event.key !== 'language' && event.key !== null) return;
    applyLanguage(event.newValue);
    if (isOpen) render(true);
  };

  const onPageShow = (event: PageTransitionEvent) => {
    if (!event.persisted) return;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem('language');
    } catch {
      // storage unavailable; fall back to the html attributes
    }
    applyLanguage(stored);
    if (isOpen) render(true);
  };

  // app.ts flips html lang / data-lang on toggle; follow it live.
  const langObserver = new MutationObserver(() => {
    applyLanguage();
    if (isOpen) render(true);
  });
  langObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['lang', 'data-lang'],
  });

  applyLanguage();
  document
    .querySelector('#geo-search-open')
    ?.setAttribute('aria-expanded', 'false');
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('keydown', onDocumentKeydown, true);
  overlay.addEventListener('click', onOverlayClick);
  closeButton.addEventListener('click', close);
  input.addEventListener('input', onInput);
  input.addEventListener('keydown', onInputKeydown);
  window.addEventListener('app:languagechange', onLanguageChange);
  window.addEventListener('storage', onStorage);
  window.addEventListener('pageshow', onPageShow);

  return () => {
    destroyed = true;
    langObserver.disconnect();
    document.removeEventListener('click', onDocumentClick);
    document.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('keydown', onDocumentKeydown, true);
    overlay.removeEventListener('click', onOverlayClick);
    closeButton.removeEventListener('click', close);
    input.removeEventListener('input', onInput);
    input.removeEventListener('keydown', onInputKeydown);
    window.removeEventListener('app:languagechange', onLanguageChange);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('pageshow', onPageShow);
    overlay.remove();
  };
}
