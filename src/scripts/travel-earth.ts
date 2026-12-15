import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { TravelEarthEntry } from '../lib/travel-earth';

export interface TravelEarthHandle {
  destroy: () => void;
  resize: () => void;
}

/**
 * Guest-only globe for the travel page.
 *
 * Clarity strategy: instead of stretching one earth texture, the globe is
 * MapLibre's globe projection over EOX Sentinel-2 cloudless raster tiles.
 * Tiles are fetched per zoom level (0–14), so zooming from the whole
 * planet down to a country or region keeps loading sharper imagery
 * instead of magnifying a blurry bitmap. A raster-DEM terrain layer adds
 * relief shading on top of the satellite image.
 */
export function initTravelEarth(
  root: HTMLElement,
  entries: TravelEarthEntry[],
): TravelEarthHandle {
  const container = root.querySelector<HTMLElement>('[data-earth-map]');
  const status = root.querySelector<HTMLElement>('[data-earth-status]');
  if (!container) return { destroy: () => {}, resize: () => {} };

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = () => container.clientWidth < 640;

  let map: maplibregl.Map;
  try {
    map = new maplibregl.Map({
      container,
      style: {
        version: 8,
        projection: { type: 'globe' },
        sky: {
          'sky-color': '#0a1a26',
          'horizon-color': '#9fc4d4',
          'fog-color': '#d7e6ea',
          'sky-horizon-blend': 0.6,
          'horizon-fog-blend': 0.6,
          'fog-ground-blend': 0.4,
          'atmosphere-blend': [
            'interpolate',
            ['linear'],
            ['zoom'],
            0,
            1,
            5,
            1,
            7,
            0,
          ],
        },
        sources: {
          satellite: {
            type: 'raster',
            tiles: [
              'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg',
            ],
            tileSize: 256,
            minzoom: 0,
            maxzoom: 14,
            attribution:
              'EOxCloudless <a href="https://cloudless.eox.at" target="_blank" rel="noopener">cloudless.eox.at</a> by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2020)',
          },
          terrain: {
            type: 'raster-dem',
            url: 'https://tiles.mapterhorn.com/tilejson.json',
          },
          visited: {
            type: 'geojson',
            data: {
              type: 'FeatureCollection',
              features: entries.map((entry) => ({
                type: 'Feature',
                properties: { title: entry.title },
                geometry: {
                  type: 'Point',
                  coordinates: [entry.lng, entry.lat],
                },
              })),
            },
          },
        },
        layers: [
          {
            id: 'space',
            type: 'background',
            paint: { 'background-color': '#07131c' },
          },
          {
            id: 'satellite',
            type: 'raster',
            source: 'satellite',
            paint: {
              'raster-saturation': 0.08,
              'raster-contrast': 0.04,
              'raster-fade-duration': 250,
            },
          },
          {
            id: 'relief',
            type: 'hillshade',
            source: 'terrain',
            paint: {
              'hillshade-exaggeration': 0.35,
              'hillshade-shadow-color': '#1c2b33',
              'hillshade-highlight-color': '#ffffff',
              'hillshade-accent-color': '#315c68',
            },
          },
          {
            id: 'visited-halo',
            type: 'circle',
            source: 'visited',
            paint: {
              'circle-radius': [
                'interpolate',
                ['linear'],
                ['zoom'],
                1,
                16,
                4,
                26,
                8,
                34,
              ],
              'circle-color': '#ffd98a',
              'circle-opacity': 0.32,
              'circle-blur': 0.85,
            },
          },
          {
            id: 'visited-core',
            type: 'circle',
            source: 'visited',
            paint: {
              'circle-radius': [
                'interpolate',
                ['linear'],
                ['zoom'],
                1,
                3.5,
                6,
                5.5,
              ],
              'circle-color': '#fff3cf',
              'circle-stroke-color': '#e8b64c',
              'circle-stroke-width': 1.6,
            },
          },
        ],
        terrain: { source: 'terrain', exaggeration: 1.15 },
      },
      center: [112, 26],
      zoom: narrow() ? 1.05 : 1.55,
      minZoom: 0.9,
      maxZoom: 12.5,
      attributionControl: false,
      cooperativeGestures: false,
      pitchWithRotate: false,
      dragRotate: false,
      touchPitch: false,
      renderWorldCopies: false,
      fadeDuration: 250,
      maxTileCacheSize: narrow() ? 180 : 320,
    });
  } catch {
    root.classList.add('earth-unavailable');
    if (status) {
      status.hidden = false;
      status.dataset.i18n = 'earthError';
      document.dispatchEvent(new Event('earth-status'));
    }
    return { destroy: () => {}, resize: () => {} };
  }

  map.addControl(
    new maplibregl.NavigationControl({
      showCompass: false,
      visualizePitch: false,
    }),
    'top-right',
  );
  map.addControl(
    new maplibregl.AttributionControl({ compact: true }),
    'bottom-right',
  );
  map.touchZoomRotate.enable();
  map.scrollZoom.enable();
  map.doubleClickZoom.enable();
  map.keyboard.enable();

  // Floating photo / lit-flag markers. Only visited destinations get one.
  const seenAt = new Map<string, number>();
  const chips = root.querySelectorAll<HTMLAnchorElement>('.travel-earth-chips a');
  const captions: MutationObserver[] = [];
  for (const [index, entry] of entries.entries()) {
    const key = `${entry.lng},${entry.lat}`;
    const duplicate = seenAt.get(key) ?? 0;
    seenAt.set(key, duplicate + 1);

    const link = document.createElement('a');
    link.className = entry.photo
      ? 'earth-marker earth-marker-photo'
      : 'earth-marker earth-marker-flag';
    link.href = entry.href;
    // Dragging the globe starting on a marker must not open the post.
    let downX = 0;
    let downY = 0;
    link.addEventListener('pointerdown', (event) => {
      downX = event.clientX;
      downY = event.clientY;
    });
    link.addEventListener('click', (event) => {
      if (Math.hypot(event.clientX - downX, event.clientY - downY) > 8) {
        event.preventDefault();
      }
    });

    if (entry.photo) {
      const img = document.createElement('img');
      img.src = entry.photo;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      link.append(img);
      if (entry.flag) {
        const flag = document.createElement('img');
        flag.className = 'earth-marker-flag-badge';
        flag.src = entry.flag;
        flag.alt = '';
        flag.loading = 'lazy';
        link.append(flag);
      }
    } else if (entry.glyph) {
      const badge = document.createElement('span');
      badge.className = 'earth-marker-glyph';
      badge.textContent = entry.glyph;
      link.append(badge);
      if (entry.flag) {
        const flag = document.createElement('img');
        flag.className = 'earth-marker-flag-badge';
        flag.src = entry.flag;
        flag.alt = '';
        flag.loading = 'lazy';
        link.append(flag);
      }
    } else if (entry.flag) {
      const flag = document.createElement('img');
      flag.className = 'earth-marker-flag-img';
      flag.src = entry.flag;
      flag.alt = '';
      flag.loading = 'lazy';
      link.append(flag);
    }

    const caption = document.createElement('span');
    caption.className = 'earth-marker-caption';
    const chip = chips[index];
    const syncCaption = () => {
      caption.textContent = chip.querySelector('[data-earth-title]')!.textContent;
      link.title = chip.textContent!.trim();
      link.ariaLabel = link.title;
    };
    syncCaption();
    const watcher = new MutationObserver(syncCaption);
    watcher.observe(chip, { characterData: true, subtree: true });
    captions.push(watcher);
    link.append(caption);

    // Fan out posts that share one destination so they stay tappable.
    const angle = duplicate * 2.4;
    const offset: [number, number] =
      duplicate === 0
        ? [0, -14]
        : [Math.cos(angle) * 34, -14 + Math.sin(angle) * 22];

    new maplibregl.Marker({ element: link, anchor: 'bottom', offset })
      .setLngLat([entry.lng, entry.lat])
      .addTo(map);
  }

  // Gentle idle rotation until the visitor grabs the globe.
  let raf = 0;
  let lastInteraction = 0;
  let interacting = false;
  const stopAutoRotate = () => {
    interacting = true;
    lastInteraction = performance.now();
  };
  const resumeLater = () => {
    lastInteraction = performance.now();
    interacting = false;
  };
  container.addEventListener('pointerdown', stopAutoRotate);
  container.addEventListener('wheel', stopAutoRotate, { passive: true });
  container.addEventListener('touchstart', stopAutoRotate, { passive: true });
  map.on('dragend', resumeLater);
  map.on('zoomend', resumeLater);

  const rotate = () => {
    raf = requestAnimationFrame(rotate);
    if (reducedMotion || interacting) return;
    if (performance.now() - lastInteraction < 9000) return;
    if (map.getZoom() > 2.6) return;
    const center = map.getCenter();
    map.setCenter([center.lng + 0.018, center.lat]);
  };
  if (!reducedMotion) raf = requestAnimationFrame(rotate);

  let loaded = false;
  map.on('load', () => {
    loaded = true;
    root.classList.add('earth-ready');
    if (status) status.hidden = true;
    map.resize();
  });
  map.on('error', () => {
    if (!loaded && status) {
      status.hidden = false;
      status.dataset.i18n = 'earthSlow';
      document.dispatchEvent(new Event('earth-status'));
    }
  });

  const observer = new ResizeObserver(() => map.resize());
  observer.observe(container);
  const onOrientation = () => setTimeout(() => map.resize(), 120);
  addEventListener('orientationchange', onOrientation);

  return {
    resize: () => map.resize(),
    destroy: () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      captions.forEach(watcher => watcher.disconnect());
      removeEventListener('orientationchange', onOrientation);
      map.remove();
    },
  };
}
