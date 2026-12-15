/**
 * Miniature globe controller (bottom-left).
 *
 * A real-texture orthographic earth, not a dot matrix: it reuses
 * the same EOX Sentinel-2 tiles the main globe already loaded
 * (z2, or z1 on weak devices — same URLs, so the browser cache
 * serves them and nothing downloads twice), stitches them into an
 * equirectangular raster once, then inverse-projects that raster
 * onto a small disc per redraw. No second MapLibre instance.
 * Uniformly lit like the main globe: no day/night, no city
 * lights, no terminator — just the satellite surface, a restrained
 * atmosphere glow, visited pinpoints, and a fine pale-gold outline
 * of the main globe's current field of view.
 *
 * It stays a full-globe view synced to the main camera. At global
 * zoom it hides itself (the big globe already shows everything);
 * zooming in fades it in. Dragging rotates the main globe; a
 * plain click flies the main camera back out to the full globe.
 */

export interface MiniGlobeHandle {
  element: HTMLElement;
  update: (
    lng: number,
    lat: number,
    zoom: number,
    footprint?: { lng: number; lat: number }[],
  ) => void;
  destroy: () => void;
}

const TILE_URL =
  'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg';

/** Equirectangular raster built once from cached main-globe tiles. */
let texturePromise: Promise<ImageData | null> | null = null;

function loadTexture(weak: boolean): Promise<ImageData | null> {
  if (texturePromise) return texturePromise;
  const z = weak ? 1 : 2;
  const tiles = 2 ** z;
  const width = tiles * 256;
  const height = width / 2;
  texturePromise = (async () => {
    try {
      const mercator = document.createElement('canvas');
      mercator.width = width;
      mercator.height = width;
      const mctx = mercator.getContext('2d', { willReadFrequently: true });
      if (!mctx) return null;
      await Promise.all(
        Array.from({ length: tiles * tiles }, (_, i) => {
          const x = i % tiles;
          const y = Math.floor(i / tiles);
          return new Promise<void>((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              mctx.drawImage(img, x * 256, y * 256);
              resolve();
            };
            img.onerror = () => resolve();
            img.src = TILE_URL.replace('{z}', String(z))
              .replace('{y}', String(y))
              .replace('{x}', String(x));
          });
        }),
      );
      const source = mctx.getImageData(0, 0, width, width).data;
      // Reproject Mercator rows to equirectangular latitude rows.
      const out = new ImageData(width, height);
      for (let row = 0; row < height; row++) {
        const lat = 90 - ((row + 0.5) / height) * 180;
        const mercY =
          ((1 -
            Math.log(
              Math.tan(Math.PI / 4 + (lat * Math.PI) / 360),
            ) /
              Math.PI) /
            2) *
          width;
        const srcRow = Math.min(width - 1, Math.max(0, Math.round(mercY)));
        out.data.set(
          source.subarray(srcRow * width * 4, (srcRow + 1) * width * 4),
          row * width * 4,
        );
      }
      return out;
    } catch {
      return null;
    }
  })();
  return texturePromise;
}

const LABELS = {
  zh: '拖动旋转 · 点击回到全球视角',
  en: 'Drag to rotate · Click to return to the full globe',
};

export function createMiniGlobe(options: {
  visited: { lng: number; lat: number }[];
  weakDevice?: boolean;
  onDrag: (lng: number, lat: number) => void;
  onDragStart: () => void;
  onDragEnd?: () => void;
  onReset: () => void;
}): MiniGlobeHandle {
  const element = document.createElement('div');
  element.className = 'earth-mini';
  element.tabIndex = -1;
  element.setAttribute('role', 'slider');
  const canvas = document.createElement('canvas');
  const tip = document.createElement('span');
  tip.className = 'earth-mini-tip';
  tip.setAttribute('aria-hidden', 'true');
  element.append(canvas, tip);
  const ctx = canvas.getContext('2d');

  const applyLanguage = () => {
    const label =
      document.documentElement.dataset.lang === 'en' ? LABELS.en : LABELS.zh;
    element.setAttribute('aria-label', label);
    tip.textContent = label;
  };
  applyLanguage();
  const langObserver = new MutationObserver(applyLanguage);
  langObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-lang'],
  });

  let centerLng = 112;
  let centerLat = 26;
  let zoom = 1.55;
  let footprint: { lng: number; lat: number }[] = [];
  let drawnKey = '';
  let raf = 0;
  let dirty = true;
  let destroyed = false;
  let texture: ImageData | null = null;

  loadTexture(!!options.weakDevice).then((loaded) => {
    texture = loaded;
    dirty = true;
    schedule();
  });

  const draw = () => {
    raf = 0;
    if (destroyed || !ctx || document.hidden) return;
    const size = element.clientWidth;
    if (!size) return;
    const dpr = Math.min(options.weakDevice ? 1.5 : 2, devicePixelRatio || 1);
    const px = Math.round(size * dpr);
    if (canvas.width !== px) {
      canvas.width = px;
      canvas.height = px;
    }
    const r = px / 2 - 3 * dpr;
    const cx = px / 2;
    const cy = px / 2;
    ctx.clearRect(0, 0, px, px);

    // Atmosphere glow, matching the main globe.
    const glow = ctx.createRadialGradient(cx, cy, r * 0.92, cx, cy, px / 2);
    glow.addColorStop(0, 'rgba(110, 180, 235, 0.32)');
    glow.addColorStop(1, 'rgba(110, 180, 235, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, px / 2, 0, Math.PI * 2);
    ctx.fill();

    const phi0 = (centerLat * Math.PI) / 180;
    const sinPhi0 = Math.sin(phi0);
    const cosPhi0 = Math.cos(phi0);

    if (texture) {
      // Inverse orthographic sampling of the equirectangular
      // raster: every disc pixel maps back to a real lng/lat.
      const disc = ctx.createImageData(px, px);
      const tw = texture.width;
      const th = texture.height;
      const src = texture.data;
      const dst = disc.data;
      for (let y = 0; y < px; y++) {
        const ny = (cy - y) / r;
        for (let x = 0; x < px; x++) {
          const nx = (x - cx) / r;
          const rho2 = nx * nx + ny * ny;
          if (rho2 > 1) continue;
          const cosc = Math.sqrt(1 - rho2);
          const lat = Math.asin(
            Math.min(1, Math.max(-1, cosc * sinPhi0 + ny * cosPhi0)),
          );
          const lng =
            (centerLng * Math.PI) / 180 +
            Math.atan2(nx, cosc * cosPhi0 - ny * sinPhi0);
          let u = ((lng / (2 * Math.PI) + 0.5) % 1 + 1) % 1;
          const sx = Math.min(tw - 1, Math.floor(u * tw));
          const sy = Math.min(
            th - 1,
            Math.max(0, Math.floor(((Math.PI / 2 - lat) / Math.PI) * th)),
          );
          const si = (sy * tw + sx) * 4;
          const di = (y * px + x) * 4;
          dst[di] = src[si];
          dst[di + 1] = src[si + 1];
          dst[di + 2] = src[si + 2];
          dst[di + 3] = 255;
        }
      }
      // putImageData ignores transforms/clips; paint via a scratch
      // canvas so the glow underneath survives.
      const scratch = document.createElement('canvas');
      scratch.width = px;
      scratch.height = px;
      scratch.getContext('2d')?.putImageData(disc, 0, 0);
      ctx.drawImage(scratch, 0, 0);
    } else {
      // Texture still streaming in (or failed): plain ocean disc,
      // uniformly lit, replaced by real imagery when it lands.
      ctx.fillStyle = '#1d4562';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const project = (lng: number, lat: number) => {
      const phi = (lat * Math.PI) / 180;
      const dLambda = ((lng - centerLng) * Math.PI) / 180;
      const cosc =
        sinPhi0 * Math.sin(phi) +
        cosPhi0 * Math.cos(phi) * Math.cos(dLambda);
      return {
        x: cx + r * Math.cos(phi) * Math.sin(dLambda),
        y:
          cy -
          r *
            (cosPhi0 * Math.sin(phi) -
              sinPhi0 * Math.cos(phi) * Math.cos(dLambda)),
        cosc,
      };
    };

    // Current field of view: a fine pale-gold outline projected
    // onto the little globe; segments crossing to the back side
    // are clipped and faded instead of wrapping around.
    if (footprint.length > 1 && zoom > 2.3) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = 'rgba(240, 214, 150, 0.85)';
      ctx.lineWidth = Math.max(1, dpr * 0.8);
      ctx.beginPath();
      let pen = false;
      const pts = [...footprint, footprint[0]];
      for (let i = 0; i < pts.length; i++) {
        // Subdivide so long edges hug the sphere.
        const a = pts[i];
        const b = pts[Math.min(i + 1, pts.length - 1)];
        const steps = i === pts.length - 1 ? 1 : 8;
        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          let dlng = b.lng - a.lng;
          if (dlng > 180) dlng -= 360;
          if (dlng < -180) dlng += 360;
          const p = project(a.lng + dlng * t, a.lat + (b.lat - a.lat) * t);
          if (p.cosc <= 0.02) {
            pen = false;
            continue;
          }
          if (!pen) {
            ctx.moveTo(p.x, p.y);
            pen = true;
          } else {
            ctx.lineTo(p.x, p.y);
          }
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // Visited places as warm pinpoints, matching the big globe.
    for (const place of options.visited) {
      const p = project(place.lng, place.lat);
      if (p.cosc <= 0.02) continue;
      ctx.fillStyle = 'rgba(255, 217, 138, 0.95)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.6 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Limb highlight.
    ctx.strokeStyle = 'rgba(150, 205, 245, 0.5)';
    ctx.lineWidth = dpr;
    ctx.beginPath();
    ctx.arc(cx, cy, r - dpr / 2, 0, Math.PI * 2);
    ctx.stroke();
    dirty = false;
    drawnKey = `${centerLng.toFixed(2)},${centerLat.toFixed(2)},${zoom.toFixed(2)}`;
  };

  const schedule = () => {
    if (!raf && !destroyed) raf = requestAnimationFrame(draw);
  };

  const update = (
    lng: number,
    lat: number,
    nextZoom: number,
    nextFootprint: { lng: number; lat: number }[] = [],
  ) => {
    centerLng = lng;
    centerLat = lat;
    zoom = nextZoom;
    footprint = nextFootprint;
    // Hidden at full-globe zoom, fading in as the visitor zooms
    // into a region — that is when a locator earns its place.
    const visibility = Math.min(1, Math.max(0, (zoom - 2.3) / 0.6));
    element.style.opacity = visibility.toFixed(3);
    element.style.pointerEvents = visibility > 0.05 ? '' : 'none';
    element.style.visibility = visibility > 0.01 ? 'visible' : 'hidden';
    element.setAttribute('aria-hidden', visibility > 0.05 ? 'false' : 'true');
    element.tabIndex = visibility > 0.05 ? 0 : -1;
    const key = `${lng.toFixed(2)},${lat.toFixed(2)},${zoom.toFixed(2)}`;
    if (dirty || key !== drawnKey) schedule();
  };

  // Dragging grabs the little sphere and rotates the big one; a
  // click without travel flies back out to the full globe.
  let dragging = false;
  let moved = 0;
  let lastX = 0;
  let lastY = 0;
  const onPointerDown = (event: PointerEvent) => {
    dragging = true;
    moved = 0;
    lastX = event.clientX;
    lastY = event.clientY;
    element.setPointerCapture(event.pointerId);
    element.classList.add('is-dragging');
    options.onDragStart();
    event.preventDefault();
    event.stopPropagation();
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!dragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    moved += Math.abs(dx) + Math.abs(dy);
    lastX = event.clientX;
    lastY = event.clientY;
    if (moved < 6) return;
    const lng = centerLng - dx * 0.45;
    const lat = Math.max(-72, Math.min(72, centerLat + dy * 0.35));
    options.onDrag(((lng + 540) % 360) - 180, lat);
    event.preventDefault();
  };
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    element.classList.remove('is-dragging');
    if (moved < 6) options.onReset();
    options.onDragEnd?.();
  };
  const onKeydown = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 15 : 5;
    if (event.key === 'Enter' || event.key === ' ') options.onReset();
    else if (event.key === 'ArrowLeft') options.onDrag(centerLng + step, centerLat);
    else if (event.key === 'ArrowRight')
      options.onDrag(centerLng - step, centerLat);
    else if (event.key === 'ArrowUp')
      options.onDrag(centerLng, Math.min(72, centerLat + step));
    else if (event.key === 'ArrowDown')
      options.onDrag(centerLng, Math.max(-72, centerLat - step));
    else return;
    options.onDragStart();
    options.onDragEnd?.();
    event.preventDefault();
  };
  const onVisibility = () => {
    if (!document.hidden) schedule();
  };
  const resizeObserver = new ResizeObserver(() => {
    dirty = true;
    schedule();
  });
  resizeObserver.observe(element);
  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('pointermove', onPointerMove);
  element.addEventListener('pointerup', endDrag);
  element.addEventListener('pointercancel', endDrag);
  element.addEventListener('keydown', onKeydown);
  document.addEventListener('visibilitychange', onVisibility);
  schedule();

  return {
    element,
    update,
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(raf);
      langObserver.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      element.remove();
    },
  };
}
