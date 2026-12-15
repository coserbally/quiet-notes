import type * as maplibregl from 'maplibre-gl';

/**
 * Geographic locator for the guest globe menu.
 *
 * Replaces article search only inside the guest travel menu: every
 * country in the world plus China's provinces / SARs / Taiwan can
 * be found by Chinese or English name, short name or fuzzy match,
 * whether or not a travel record exists there. The place index
 * (~54KB) is lazy-loaded on first focus so first paint pays
 * nothing. Selecting a place closes the menu and flies the globe
 * there with a zoom fitted to the place's real extent.
 */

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

function ringPolygon(lng: number, lat: number, radiusKm: number) {
  const points: [number, number][] = [];
  const d = radiusKm / 6371;
  const phi1 = (lat * Math.PI) / 180;
  const lambda1 = (lng * Math.PI) / 180;
  for (let i = 0; i <= 72; i++) {
    const bearing = (i / 72) * Math.PI * 2;
    const phi2 = Math.asin(
      Math.sin(phi1) * Math.cos(d) +
        Math.cos(phi1) * Math.sin(d) * Math.cos(bearing),
    );
    const lambda2 =
      lambda1 +
      Math.atan2(
        Math.sin(bearing) * Math.sin(d) * Math.cos(phi1),
        Math.cos(d) - Math.sin(phi1) * Math.sin(phi2),
      );
    points.push([(lambda2 * 180) / Math.PI, (phi2 * 180) / Math.PI]);
  }
  return {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'Polygon' as const, coordinates: [points] },
  };
}

export function setupGeoSearch(
  map: maplibregl.Map,
  onLocateStart: () => void,
): () => void {
  const input = document.querySelector<HTMLInputElement>('#geo-search-input');
  const list = document.querySelector<HTMLUListElement>('#geo-search-results');
  if (!input || !list) return () => {};

  let places: GeoPlace[] | null = null;
  let loading: Promise<void> | null = null;
  let results: GeoPlace[] = [];
  let active = -1;
  let glowRaf = 0;
  let destroyed = false;

  const ensureData = () => {
    loading ??= import('../data/geo-places.json').then((mod) => {
      places = (mod.default as { places: GeoPlace[] }).places;
      render();
    });
    return loading;
  };

  const closeMenu = () => {
    const details = input.closest('details');
    if (details) details.open = false;
    list.hidden = true;
    input.blur();
  };

  const glow = (place: GeoPlace, flightMs = 0) => {
    const radiusKm = Math.max(
      22,
      Math.min(2600, Math.sqrt(Math.max(20, place.area) / Math.PI) * 0.92),
    );
    const data = ringPolygon(place.lng, place.lat, radiusKm);
    const source = map.getSource('geo-glow') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (source) {
      source.setData(data);
    } else if (map.isStyleLoaded()) {
      map.addSource('geo-glow', { type: 'geojson', data });
      map.addLayer({
        id: 'geo-glow-fill',
        type: 'fill',
        source: 'geo-glow',
        paint: { 'fill-color': '#ffd98a', 'fill-opacity': 0.1 },
      });
      map.addLayer({
        id: 'geo-glow-line',
        type: 'line',
        source: 'geo-glow',
        paint: {
          'line-color': '#ffe3a3',
          'line-width': 1.6,
          'line-opacity': 0.85,
          'line-blur': 1.2,
        },
      });
    } else {
      return;
    }
    cancelAnimationFrame(glowRaf);
    const started = performance.now() + Math.max(0, flightMs - 900);
    const fade = (now: number) => {
      if (destroyed) return;
      const t = (now - started) / 3400;
      if (t < 0) { glowRaf = requestAnimationFrame(fade); return; }
      if (t >= 1) {
        if (map.getLayer('geo-glow-fill'))
          map.setPaintProperty('geo-glow-fill', 'fill-opacity', 0);
        if (map.getLayer('geo-glow-line'))
          map.setPaintProperty('geo-glow-line', 'line-opacity', 0);
        return;
      }
      // Hold briefly after arrival, then melt away.
      const k = t < 0.45 ? 1 : 1 - (t - 0.45) / 0.55;
      if (map.getLayer('geo-glow-fill'))
        map.setPaintProperty('geo-glow-fill', 'fill-opacity', 0.1 * k);
      if (map.getLayer('geo-glow-line'))
        map.setPaintProperty('geo-glow-line', 'line-opacity', 0.85 * k);
      glowRaf = requestAnimationFrame(fade);
    };
    glowRaf = requestAnimationFrame(fade);
  };

  const locate = (place: GeoPlace) => {
    closeMenu();
    onLocateStart();
    const container = map.getContainer();
    const zoom = fitZoom(place, container.clientWidth, container.clientHeight);
    const center = map.getCenter();
    const dLng = Math.abs(((place.lng - center.lng + 540) % 360) - 180);
    const dLat = Math.abs(place.lat - center.lat);
    const distance = Math.hypot(dLng, dLat);
    const duration = Math.min(4200, 1900 + distance * 14);
    map.flyTo({
      center: [place.lng, place.lat],
      zoom,
      duration,
      curve: 1.35,
      essential: true,
    });
    glow(place, duration);
    input.value = '';
    results = [];
    active = -1;
  };

  const render = () => {
    const query = input.value.trim();
    if (!places || !query) {
      list.hidden = true;
      list.replaceChildren();
      results = [];
      return;
    }
    results = places
      .map((place) => ({ place, s: score(place, query) }))
      .filter((entry) => entry.s > 0)
      .sort((a, b) => b.s - a.s || b.place.area - a.place.area)
      .slice(0, 8)
      .map((entry) => entry.place);
    active = results.length ? 0 : -1;
    list.replaceChildren(
      ...results.map((place, index) => {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'geo-result' + (index === active ? ' is-active' : '');
        const main = document.createElement('span');
        main.textContent = place.zh;
        const sub = document.createElement('small');
        sub.textContent = `${place.en} · ${place.kind === 'province' ? '省份' : '国家'}`;
        button.append(main, sub);
        button.addEventListener('click', () => locate(place));
        item.append(button);
        return item;
      }),
    );
    list.hidden = results.length === 0;
  };

  const paintActive = () => {
    list.querySelectorAll('.geo-result').forEach((el, index) => {
      el.classList.toggle('is-active', index === active);
    });
  };

  const onInput = () => {
    void ensureData().then(render);
    render();
  };
  const onFocus = () => void ensureData();
  const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!results.length) return;
      event.preventDefault();
      active =
        (active + (event.key === 'ArrowDown' ? 1 : -1) + results.length) %
        results.length;
      paintActive();
    } else if (event.key === 'Enter') {
      if (results[active]) {
        event.preventDefault();
        locate(results[active]);
      }
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      list.hidden = true;
      results = [];
      active = -1;
    }
  };
  input.addEventListener('input', onInput);
  input.addEventListener('focus', onFocus);
  input.addEventListener('keydown', onKeydown);

  return () => {
    destroyed = true;
    cancelAnimationFrame(glowRaf);
    input.removeEventListener('input', onInput);
    input.removeEventListener('focus', onFocus);
    input.removeEventListener('keydown', onKeydown);
  };
}
