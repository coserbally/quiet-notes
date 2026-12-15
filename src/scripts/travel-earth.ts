import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { TravelEarthEntry } from '../lib/travel-earth';
import {
  centralAngleDegrees,
  horizonAngleDegrees,
  markerVisibility,
} from '../lib/travel-earth-visibility';
import type { CosmosScene } from './travel-earth-cosmos';
import { createMiniGlobe } from './travel-earth-mini';
import { setupGeoSearch } from './travel-earth-geo';

export interface TravelEarthHandle {
  destroy: () => void;
  resize: () => void;
}

export interface TravelEarthHooks {
  /** Real loading stages, 0..1: map created, style, first tile. */
  onProgress?: (progress: number) => void;
  /** Base imagery painted and interaction live. */
  onReady?: () => void;
  onError?: () => void;
}

/**
 * Guest-only globe for the travel page.
 *
 * Clarity strategy: instead of stretching one earth texture, the globe is
 * MapLibre's globe projection over EOX Sentinel-2 cloudless raster tiles.
 * Tiles are fetched per zoom level, and past region level Esri World
 * Imagery cross-fades in (loaded on demand only), so zooming from the
 * whole planet down to a city street keeps loading sharper imagery
 * instead of magnifying a blurry bitmap. A raster-DEM terrain layer adds
 * relief shading on top of the satellite image, but only after first
 * paint: DEM tiles dwarf satellite tiles and must not block the globe.
 */
export function initTravelEarth(
  root: HTMLElement,
  entries: TravelEarthEntry[],
  cosmos?: CosmosScene,
  hooks?: TravelEarthHooks,
): TravelEarthHandle {
  const container = root.querySelector<HTMLElement>('[data-earth-map]');
  if (!container) {
    hooks?.onError?.();
    return { destroy: () => {}, resize: () => {} };
  }

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = () => container.clientWidth < 640;

  // Progressive LOD: pick render resolution and upgrade timing from
  // device + network signals. Weak links get a lighter globe that
  // still upgrades on zoom; strong devices prefetch neighbours.
  const connection = (
    navigator as Navigator & {
      connection?: { effectiveType?: string; saveData?: boolean };
      deviceMemory?: number;
    }
  ).connection;
  const deviceMemory = (navigator as Navigator & { deviceMemory?: number })
    .deviceMemory;
  const weakNetwork =
    !!connection?.saveData ||
    /(^|-)2g$/.test(connection?.effectiveType ?? '') ||
    connection?.effectiveType === '3g';
  const weakDevice =
    (deviceMemory !== undefined && deviceMemory <= 2) ||
    (navigator.hardwareConcurrency || 8) <= 4;
  const pixelRatio = weakNetwork
    ? 1
    : weakDevice
      ? Math.min(1.5, devicePixelRatio || 1)
      : Math.min(2, devicePixelRatio || 1);
  // Detail imagery cross-fades later on weak links (less data while
  // merely passing through region zoom), earlier on strong ones.
  const detailFadeStart = weakNetwork ? 8 : 6.5;
  const detailFadeEnd = weakNetwork ? 10 : 8.5;

  let map: maplibregl.Map;
  try {
    map = new maplibregl.Map({
      container,
      style: {
        version: 8,
        projection: { type: 'globe' },
        // Transparent sky: the deep-space canvas behind the map is
        // the background. Only a whisper of horizon/fog color stays
        // so the limb melts into the starfield instead of ending in
        // a hard cutout edge.
        sky: {
          'sky-color': 'rgba(2, 5, 10, 0)',
          'horizon-color': 'rgba(110, 165, 215, 0.32)',
          'fog-color': 'rgba(14, 30, 46, 0.45)',
          'sky-horizon-blend': 0.55,
          'horizon-fog-blend': 0.5,
          'fog-ground-blend': 0.25,
          // Kept below full strength: the CSS glow disc provides
          // the symmetric atmosphere halo, and the surface must
          // stay uniformly lit with no directional shading.
          'atmosphere-blend': [
            'interpolate',
            ['linear'],
            ['zoom'],
            0,
            0.55,
            5,
            0.55,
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
          // High-zoom detail: EOX cloudless tops out around z14 and
          // turns soft when magnified, so past region level Esri
          // World Imagery (sub-metre in cities) cross-fades in.
          // minzoom keeps it off the first paint entirely — tiles
          // only load once the visitor actually zooms in.
          detail: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            minzoom: 6,
            maxzoom: 18,
            attribution:
              'Esri, Maxar, Earthstar Geographics, and the GIS User Community',
          },
          // Terrain DEM is added after first paint (see addTerrain):
          // its 512px tiles are 40–150KB each and would otherwise
          // compete with the satellite tiles for first-paint bandwidth.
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
            // No opaque background layer: space itself (the cosmos
            // canvas behind this map) shows through around the disc.
            id: 'satellite',
            type: 'raster',
            source: 'satellite',
            paint: {
              'raster-saturation': 0.08,
              'raster-contrast': 0.04,
              'raster-fade-duration': 120,
            },
          },
          {
            id: 'detail',
            type: 'raster',
            source: 'detail',
            // Layer minzoom also gates tile requests: weak links
            // don't download detail tiles they can't see yet.
            minzoom: detailFadeStart,
            paint: {
              // Cross-fade over the cloudless base between region
              // and city level; fully detailed from z8.5 up.
              'raster-opacity': [
                'interpolate',
                ['linear'],
                ['zoom'],
                detailFadeStart,
                0,
                detailFadeEnd,
                1,
              ],
              'raster-fade-duration': 120,
            },
          },
          {
            // A faint pinpoint under each DOM marker: just enough to
            // anchor it to the surface, never a halo competing with
            // the globe itself.
            id: 'visited-core',
            type: 'circle',
            source: 'visited',
            paint: {
              'circle-radius': [
                'interpolate',
                ['linear'],
                ['zoom'],
                1,
                2.2,
                6,
                3.4,
              ],
              'circle-color': '#fff6dd',
              'circle-opacity': 0.5,
              'circle-stroke-color': 'rgba(255, 255, 255, 0.55)',
              'circle-stroke-width': 0.8,
            },
          },
        ],
      },
      center: [112, 26],
      zoom:
        container.clientHeight < 500 ? 0.95 : narrow() ? 1.05 : 1.55,
      minZoom: 0.9,
      // Deep enough to read streets in visited cities; the detail
      // source stays sharp to z18, so z16 never magnifies a bitmap.
      maxZoom: 16,
      attributionControl: false,
      cooperativeGestures: false,
      pitchWithRotate: false,
      dragRotate: false,
      touchPitch: false,
      renderWorldCopies: false,
      fadeDuration: 120,
      pixelRatio,
      maxTileCacheSize: weakDevice ? 140 : narrow() ? 180 : 320,
    });
  } catch {
    root.classList.add('earth-unavailable');
    hooks?.onError?.();
    return { destroy: () => {}, resize: () => {} };
  }
  hooks?.onProgress?.(0.55);

  // Atmosphere glow disc inside the canvas container, added before
  // any marker element so markers always paint above it. The
  // surface itself stays uniformly lit — no day/night shading.
  if (cosmos) map.getCanvasContainer().append(cosmos.glow);

  let active = true;
  const stageEl = root.querySelector<HTMLElement>('.travel-earth-stage');

  // Boundary light particles after a geo search: listens for the
  // 'earth-boundary-glow' event geo search dispatches, loads real
  // boundary data on first use, and dissolves after ~2s.
  let boundaryGlow: { destroy: () => void } | undefined;
  import('./travel-earth-boundary')
    .then(({ initBoundaryGlow }) => {
      if (active && stageEl) {
        boundaryGlow = initBoundaryGlow(map, stageEl);
      }
    })
    .catch(() => undefined);

  map.addControl(
    new maplibregl.NavigationControl({
      showCompass: false,
      visualizePitch: false,
    }),
    // Bottom-right: the top-right corner belongs to the site menu.
    'bottom-right',
  );
  // No AttributionControl and no visible attribution text anywhere
  // in the UI (owner's request); data-source credits live in the
  // README and the style sources' attribution fields above.
  map.touchZoomRotate.enable();
  map.scrollZoom.enable();
  map.doubleClickZoom.enable();
  map.keyboard.enable();

  // Markers are quiet points of light on the surface: a 12–16px
  // glowing dot with a circular flag (or province glyph) at rest.
  // Photos and names only surface on hover / focus / tap, so the
  // globe stays the visual subject and memories are discovered.
  interface MarkerRecord {
    entry: TravelEarthEntry;
    element: HTMLElement;
    dot: HTMLButtonElement;
  }
  const markers: MarkerRecord[] = [];
  const chips = root.querySelectorAll<HTMLAnchorElement>(
    '.travel-earth-chips a',
  );
  const captions: MutationObserver[] = [];
  let previewIndex: number | null = null;
  let selectedIndex: number | null = null;
  let selectedAt = 0;

  const refreshMarkerStates = () => {
    markers.forEach((record, index) => {
      const preview = index === previewIndex && index !== selectedIndex;
      const selected = index === selectedIndex;
      record.element.classList.toggle('is-preview', preview);
      record.element.classList.toggle('is-selected', selected);
      record.element.classList.toggle('is-active', preview || selected);
      record.dot.setAttribute('aria-expanded', String(preview || selected));
    });
    root.classList.toggle(
      'has-earth-marker-active',
      previewIndex !== null || selectedIndex !== null,
    );
  };

  const setPreview = (index: number | null) => {
    if (previewIndex === index) return;
    previewIndex = index;
    refreshMarkerStates();
  };

  const clearSelection = () => {
    if (selectedIndex === null) return;
    selectedIndex = null;
    refreshMarkerStates();
  };

  const selectMarker = (index: number) => {
    const { entry } = markers[index];
    selectedIndex = index;
    previewIndex = null;
    selectedAt = performance.now();
    refreshMarkerStates();
    stopAutoRotate();
    // Glide to the place and lean in a little, keeping the marker
    // (and its card above it) comfortably inside the frame.
    map.flyTo({
      center: [entry.lng, entry.lat],
      zoom: Math.max(map.getZoom(), narrow() ? 4.1 : 4.5),
      offset: [0, narrow() ? 54 : 64],
      duration: reducedMotion ? 0 : 1500,
      curve: 1.35,
      essential: true,
    });
  };

  const english = () => document.documentElement.lang.startsWith('en');

  for (const [index, entry] of entries.entries()) {
    const element = document.createElement('div');
    element.className = 'earth-marker';

    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'earth-marker-dot';
    dot.setAttribute('aria-haspopup', 'dialog');
    dot.setAttribute('aria-expanded', 'false');
    if (entry.glyph) {
      const glyph = document.createElement('span');
      glyph.className = 'earth-marker-dot-glyph';
      glyph.textContent = entry.glyph;
      dot.append(glyph);
    } else if (entry.flag) {
      const flag = document.createElement('img');
      flag.className = 'earth-marker-dot-flag';
      flag.src = entry.flag;
      flag.alt = '';
      flag.loading = 'lazy';
      flag.decoding = 'async';
      dot.append(flag);
    }
    element.append(dot);

    // One popover serves both states: hover shows photo + place,
    // selection grows it into a small card with the story entry.
    const popover = document.createElement('div');
    popover.className = 'earth-marker-popover';
    popover.setAttribute('role', 'dialog');

    const media = document.createElement('div');
    media.className = 'earth-marker-media';
    if (entry.photo) {
      const img = document.createElement('img');
      img.src = entry.photo;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      media.append(img);
    } else {
      const emblem = document.createElement('div');
      emblem.className = 'earth-marker-emblem';
      if (entry.glyph) {
        const glyph = document.createElement('span');
        glyph.className = 'earth-marker-emblem-glyph';
        glyph.textContent = entry.glyph;
        emblem.append(glyph);
      }
      if (entry.flag) {
        const flag = document.createElement('img');
        flag.className = 'earth-marker-emblem-flag';
        flag.src = entry.flag;
        flag.alt = '';
        flag.loading = 'lazy';
        flag.decoding = 'async';
        emblem.append(flag);
      }
      media.append(emblem);
    }
    popover.append(media);

    const label = document.createElement('p');
    label.className = 'earth-marker-label';
    const title = document.createElement('h3');
    title.className = 'earth-marker-title';
    const open = document.createElement('a');
    open.className = 'earth-marker-open';
    open.href = entry.href;
    open.dataset.i18n = 'earthOpenStory';
    open.textContent = english() ? 'Read the story →' : '打开游记 →';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'earth-marker-close';
    close.dataset.i18n = 'earthClose';
    close.textContent = '×';
    close.setAttribute('aria-label', english() ? 'Close' : '关闭');
    popover.append(label, title, open, close);
    element.append(popover);

    // Keep place / title in step with the (translated) chips list.
    const chip = chips[index];
    const syncCaption = () => {
      const chipLabel = chip.querySelector('span > span')?.textContent;
      label.textContent = chipLabel?.trim() || entry.label;
      title.textContent =
        chip.querySelector('[data-earth-title]')?.textContent?.trim() ||
        entry.title;
      dot.title = chip.textContent!.trim();
      dot.setAttribute('aria-label', dot.title);
      popover.setAttribute('aria-label', dot.title);
    };
    syncCaption();
    const watcher = new MutationObserver(syncCaption);
    watcher.observe(chip, { characterData: true, subtree: true });
    captions.push(watcher);

    // Hover / keyboard focus reveals the memory; leaving tucks it away.
    element.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'touch') return;
      setPreview(index);
    });
    element.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'touch') return;
      if (previewIndex === index) setPreview(null);
    });
    element.addEventListener('focusin', () => setPreview(index));
    element.addEventListener('focusout', (event) => {
      if (!element.contains(event.relatedTarget as Node | null)) {
        if (previewIndex === index) setPreview(null);
      }
    });

    // Dragging the globe starting on a marker must not select it.
    let downX = 0;
    let downY = 0;
    dot.addEventListener('pointerdown', (event) => {
      downX = event.clientX;
      downY = event.clientY;
    });
    dot.addEventListener('click', (event) => {
      if (Math.hypot(event.clientX - downX, event.clientY - downY) > 8) return;
      selectMarker(index);
    });
    close.addEventListener('click', () => {
      clearSelection();
      dot.focus();
    });

    // No screen-space offset, ever: the dot's center is the projected
    // lng/lat itself, so it cannot drift off the surface (posts that
    // share a destination thin out via the crowded state instead).
    markers.push({ entry, element, dot });
    new maplibregl.Marker({
      element,
      anchor: 'center',
      offset: [0, 0],
      // MapLibre's own covered check defaults to 0.2 opacity; a marker
      // behind the planet must be gone, not ghosting over space.
      opacity: '1',
      opacityWhenCovered: '0',
    })
      .setLngLat([entry.lng, entry.lat])
      .addTo(map);
  }

  // Tapping empty space or pressing Escape tucks the card away.
  map.on('click', () => {
    if (performance.now() - selectedAt < 300) return;
    clearSelection();
  });
  const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') clearSelection();
  };
  addEventListener('keydown', onKeydown);

  // Spatial upkeep on every camera move, synchronously in the move
  // handler (registered after the markers' own, so transforms are
  // already updated): each marker's great-circle angle from the map
  // center is compared against the camera's true horizon angle.
  // Inside the disc it is present, across a band just inside the
  // limb it fades, and at/past the horizon it is display:none in the
  // same frame — a back-side marker never renders over the space
  // background, not even for one frame or one CSS transition.
  const updateMarkerLayout = () => {
    const zoom = map.getZoom();
    const scale = Math.min(1.14, Math.max(0.86, 0.86 + (zoom - 0.9) * 0.09));
    root.style.setProperty('--earth-marker-scale', scale.toFixed(3));
    const center = map.getCenter();
    const horizon = horizonAngleDegrees({
      zoom,
      height: container.clientHeight,
      centerLat: center.lat,
      pitch: map.getPitch(),
    });
    const width = container.clientWidth;
    const height = container.clientHeight;
    // One camera, one scene: star parallax and the atmosphere glow disc
    // follow the exact same center/zoom as the markers.
    if (cosmos) {
      const centerPoint = map.project(center);
      cosmos.setCamera({
        lng: center.lng,
        lat: center.lat,
        zoom,
        cx: centerPoint.x,
        cy: centerPoint.y,
      });
    }
    const points = markers.map((record, index) => {
      const { entry, element } = record;
      const angle = centralAngleDegrees(
        entry.lng,
        entry.lat,
        center.lng,
        center.lat,
      );
      const { occluded, fade } = markerVisibility(angle, horizon);
      element.classList.toggle('is-backside', occluded);
      element.style.display = occluded ? 'none' : '';
      element.style.visibility = occluded ? 'hidden' : '';
      element.style.pointerEvents = occluded ? 'none' : '';
      element.style.opacity = fade.toFixed(3);
      element.style.setProperty(
        '--earth-marker-limb',
        (0.82 + 0.18 * fade).toFixed(3),
      );
      if (occluded) {
        // An expanded card obeys the same occlusion: tuck it away
        // rather than leaving it floating where its place used to be.
        if (previewIndex === index) previewIndex = null;
        if (selectedIndex === index) selectedIndex = null;
      }
      const point = map.project([entry.lng, entry.lat]);
      element.classList.toggle('pop-left', point.x < 140);
      element.classList.toggle('pop-right', point.x > width - 140);
      element.classList.toggle(
        'pop-below',
        point.y < Math.min(280, height * 0.45),
      );
      return { x: point.x, y: point.y, fade };
    });
    refreshMarkerStates();
    markers.forEach((record, index) => {
      let crowded = false;
      let merged = false;
      points.forEach((point, other) => {
        if (other === index || point.fade <= 0) return;
        const distance = Math.hypot(
          point.x - points[index].x,
          point.y - points[index].y,
        );
        if (distance < 36) crowded = true;
        if (distance < 20 && other < index) merged = true;
      });
      const active = record.element.classList.contains('is-active');
      record.element.classList.toggle('is-crowded', crowded && !active);
      record.element.classList.toggle('is-merged', merged && !active);
    });
  };
  map.on('move', updateMarkerLayout);
  map.on('moveend', updateMarkerLayout);
  map.on('resize', updateMarkerLayout);
  updateMarkerLayout();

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

  // Miniature globe controller, bottom-left: a real-texture
  // locator that hides at full-globe zoom and fades in once the
  // visitor zooms into a region. Dragging it rotates the big
  // globe; clicking it flies back out to the full globe.
  const globalZoom = () =>
    container.clientHeight < 500 ? 0.95 : narrow() ? 1.05 : 1.55;
  const mini = createMiniGlobe({
    visited: entries.map((entry) => ({ lng: entry.lng, lat: entry.lat })),
    weakDevice,
    onDragStart: stopAutoRotate,
    onDragEnd: resumeLater,
    onDrag: (lng, lat) => map.jumpTo({ center: [lng, lat] }),
    onReset: () => {
      stopAutoRotate();
      map.flyTo({
        center: map.getCenter(),
        zoom: globalZoom(),
        duration: reducedMotion ? 0 : 1400,
        essential: true,
      });
      resumeLater();
    },
  });
  (root.querySelector('.travel-earth-stage') ?? root).append(mini.element);
  const syncMini = () => {
    const center = map.getCenter();
    const zoom = map.getZoom();
    // Field-of-view outline: unproject the viewport perimeter so
    // the little globe can draw where the big one is looking.
    let footprint: { lng: number; lat: number }[] = [];
    if (zoom > 2.3) {
      const w = container.clientWidth;
      const h = container.clientHeight;
      const perimeter: [number, number][] = [
        [0, 0], [w / 2, 0], [w, 0], [w, h / 2],
        [w, h], [w / 2, h], [0, h], [0, h / 2],
      ];
      footprint = perimeter.map(([x, y]) => {
        const ll = map.unproject([x, y]);
        return { lng: ll.lng, lat: ll.lat };
      });
    }
    mini.update(center.lng, center.lat, zoom, footprint);
  };
  map.on('move', syncMini);
  map.on('resize', syncMini);
  syncMini();
  const destroyGeoSearch = setupGeoSearch(map, stopAutoRotate);

  const rotate = () => {
    raf = requestAnimationFrame(rotate);
    if (reducedMotion || interacting || selectedIndex !== null) return;
    if (performance.now() - lastInteraction < 9000) return;
    if (map.getZoom() > 2.6) return;
    const center = map.getCenter();
    map.setCenter([center.lng + 0.018, center.lat]);
  };
  if (!reducedMotion) raf = requestAnimationFrame(rotate);

  let loaded = false;
  let destroyed = false;
  let terrainAdded = false;
  let terrainTimer: ReturnType<typeof setTimeout> | undefined;
  let terrainIdle = 0;

  // Relief shading is decorative at globe zoom, so it loads only
  // after the satellite imagery has painted: on idle, or once the
  // visitor zooms in far enough for terrain to matter.
  const addTerrain = () => {
    if (destroyed || terrainAdded || !map.isStyleLoaded()) return;
    terrainAdded = true;
    const link = document.createElement('link');
    link.rel = 'preconnect';
    link.href = 'https://tiles.mapterhorn.com';
    link.crossOrigin = 'anonymous';
    document.head.append(link);
    map.addSource('terrain', {
      type: 'raster-dem',
      url: 'https://tiles.mapterhorn.com/tilejson.json',
    });
    map.addLayer(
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
      'visited-core',
    );
    map.setTerrain({ source: 'terrain', exaggeration: 1.15 });
  };
  const scheduleTerrain = () => {
    // Weak links: relief is decoration — only fetch DEM once the
    // visitor actually zooms in (zoomend handler below).
    if (weakNetwork) return;
    if (terrainAdded || terrainTimer || terrainIdle) return;
    if (typeof requestIdleCallback === 'function') {
      terrainIdle = requestIdleCallback(addTerrain, { timeout: 4000 });
    } else {
      terrainTimer = setTimeout(addTerrain, 2500);
    }
  };
  // Strong devices: idle-prefetch the low-zoom ring around the
  // opening view into the browser cache, so the first rotation /
  // zoom-in upgrades instantly instead of popping. Weak links and
  // save-data skip this entirely.
  let prefetched = false;
  const prefetchNeighbours = () => {
    if (prefetched || weakNetwork || weakDevice) return;
    prefetched = true;
    const run = () => {
      for (let y = 1; y <= 2; y++) {
        for (let x = 0; x < 4; x++) {
          const img = new Image();
          // CORS mode so the mini globe can reuse these exact
          // cached tiles for its texture without a second download
          // (and without tainting its canvas).
          img.crossOrigin = 'anonymous';
          img.src = `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/2/${y}/${x}.jpg`;
        }
      }
    };
    if (typeof requestIdleCallback === 'function')
      requestIdleCallback(run, { timeout: 6000 });
    else setTimeout(run, 3000);
  };
  map.on('zoomend', () => {
    if (map.getZoom() >= 3) addTerrain();
  });

  // Reveal the globe as soon as the first satellite tile lands
  // instead of waiting for every tile ('load'); the rest stream in
  // progressively over the placeholder sphere.
  const markReady = () => {
    if (loaded) return;
    loaded = true;
    root.classList.add('earth-ready');
    hooks?.onProgress?.(1);
    hooks?.onReady?.();
    scheduleTerrain();
    prefetchNeighbours();
  };
  map.on('styledata', () => {
    if (!loaded) hooks?.onProgress?.(0.7);
  });
  map.on('sourcedata', (event) => {
    if (event.sourceId === 'satellite' && event.tile) {
      hooks?.onProgress?.(0.9);
      markReady();
    }
  });
  map.on('load', () => {
    markReady();
    map.resize();
  });
  let detailFailures = 0;
  map.on('error', (event) => {
    // High-zoom source failing must never blank the globe: drop the
    // detail layer and keep flying on the cloudless base.
    const sourceId = (event as { sourceId?: string }).sourceId;
    if (sourceId === 'detail' && ++detailFailures >= 3) {
      if (map.getLayer('detail')) map.removeLayer('detail');
      return;
    }
    // Tile errors before first paint are surfaced by the loading
    // screen's timeout/retry path, not by an in-globe notice.
  });

  const observer = new ResizeObserver(() => map.resize());
  observer.observe(container);
  const onOrientation = () => setTimeout(() => map.resize(), 120);
  addEventListener('orientationchange', onOrientation);

  return {
    resize: () => map.resize(),
    destroy: () => {
      destroyed = true;
      clearTimeout(terrainTimer);
      if (terrainIdle) cancelIdleCallback(terrainIdle);
      cancelAnimationFrame(raf);
      removeEventListener('keydown', onKeydown);
      observer.disconnect();
      captions.forEach(watcher => watcher.disconnect());
      removeEventListener('orientationchange', onOrientation);
      active = false;
      boundaryGlow?.destroy();
      mini.destroy();
      destroyGeoSearch();
      map.remove();
    },
  };
}
