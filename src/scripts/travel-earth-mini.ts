/**
 * Miniature globe controller (bottom-left).
 *
 * A tiny orthographic dot-matrix earth on a 2D canvas — no second
 * MapLibre instance, no imagery download. Land is a 144×72 bitmask
 * rasterised from Natural Earth 110m land polygons (~1.7KB inline),
 * projected per redraw; redraws are rAF-throttled and only happen
 * when the main globe's centre actually moved, so it costs nothing
 * while idle. Dragging the mini globe rotates the big one, and the
 * big globe's rotation / auto-rotate / flyTo spins the mini one.
 */

const GRID_W = 144;
const GRID_H = 72;
// Natural Earth 110m land, 144×72 cells, row-major from lat 90.
const LAND_BITS =
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPCf//8HAAAAAAAAAAAAAAAAyPzz//8A4AAAAAADAAAAAACAlAnw//8AAAAAB4AfAAAAAADAAywA/P8AAABgAP4fAAEAAQKAPvYH+ID///9nuP//7x8AHwAA1CPjB+D/f4BfKAAAAAAAMAAAAMCDB/z9H0ADAAAAAAAAAP///684+AAB8P7///////9/wP///wMGYAAAfP7//////38fgAf+/wdeAAAAfP7//////wEBAAH4/x9+AABAKP//////f8ABAADw/3//AQCQ+P///////8AAAADg////AwCA/v///////wAAAACA//8vBwDA/////////wAAAADA//9/AAAA/6/v////fwAAAADA//8PAAAA1wf3////PwIAAADA//8HAADwYW/O////DwAAAACA//8BAADwQPnP//9/BAEAAACA//8DAAAAD+D/////iAAAAAAA/v8BAADgD8D/////MAAAAAAA+n8AAADwf/f/////AQAAAAAA/IEAAAD8///3////AQAAAAAA8IEAAAD8//+f////AAAAAAAA4AEAAAD8/7//+P9/AQAAAAAAwBEDAAD+/3//8OcHAAAAAAAAwBsYAAD+/39/4MMDAAAAAAAAAB4AAAD+//8e4IEHAQAAAAAAAHAAAAD+//8HwIAPAwAAAAAAAEAAAAD8//8ZwIAOAAAAAAAAAID/AAD4//8PAIAAAAAAAAAAAAD+AQDw/f8PAAFBAAAAAAAAAAD+BwAA8P8HAABhAAAAAAAAAAD/DwAA8P8DAABxAAAAAAAAAAD/PwAA8P8BAABzIQAAAAAAAAD//wEA8P8AAAAC4QMAAAAAAAD//wMA4P8AAAAEgAcAAAAAAAD//wMA4P8AAADABQEAAAAAAAD+/wEAwP8AAAAAAAAAAAAAAAD+/wAA4P8IAAAAMAAAAAAAAAD8/wAA4D8MAAAAfAIAAAAAAADw/wAA4D8MAAAA/gMAAAAAAADw/wAA4D8GAADA/w8AAAAAAADwPwAAwD8GAADg/w8AAAAAAADwHwAAwB8AAADg/x8AAAAAAAD4DwAAwB8AAADA/x8AAAAAAAD4DwAAgA8AAADA/x8AAAAAAAD4BwAAgAMAAADAwx8AAAAAAAD4AQAAAAAAAAAAAA8AAAAAAAD4AAAAAAAAAAAAAARAAAAAAAA8AAAAAAAAAAAAAAQgAAAAAAA4AAAAAAAAAAAAAAAQAAAAAAAcAAAAAAAAAAAAAAAIAAAAAAAcAAAAAAAAAAAAAAAAAAAAAAAMAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAABAAAAAAABgAAAiAAAAAAAAAAAgAAAAACD+j////x8AAAAAAAB8AACg////5/////8PAACAgP/9AAD8//////////8HAND///8fAOD///////////8BAPz//38RMP7///////////8BAP7///8fAP////////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

const land = (() => {
  const raw = atob(LAND_BITS);
  const cells: { lng: number; lat: number }[] = [];
  for (let j = 0; j < GRID_H; j++) {
    for (let i = 0; i < GRID_W; i++) {
      const k = j * GRID_W + i;
      if (raw.charCodeAt(k >> 3) & (1 << (k & 7))) {
        cells.push({
          lng: -180 + ((i + 0.5) / GRID_W) * 360,
          lat: 90 - ((j + 0.5) / GRID_H) * 180,
        });
      }
    }
  }
  return cells;
})();

export interface MiniGlobeHandle {
  element: HTMLElement;
  update: (lng: number, lat: number, zoom: number) => void;
  destroy: () => void;
}

export function createMiniGlobe(options: {
  visited: { lng: number; lat: number }[];
  onDrag: (lng: number, lat: number) => void;
  onDragStart: () => void;
  onDragEnd?: () => void;
}): MiniGlobeHandle {
  const element = document.createElement('div');
  element.className = 'earth-mini';
  element.tabIndex = 0;
  element.setAttribute('role', 'slider');
  element.setAttribute('aria-label', '拖动小地球旋转 / Drag to rotate the globe');
  const canvas = document.createElement('canvas');
  element.append(canvas);
  const ctx = canvas.getContext('2d');

  let centerLng = 112;
  let centerLat = 26;
  let drawnLng = Number.NaN;
  let drawnLat = Number.NaN;
  let raf = 0;
  let dirty = true;
  let destroyed = false;

  const draw = () => {
    raf = 0;
    if (destroyed || !ctx || document.hidden) return;
    const size = element.clientWidth;
    if (!size) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const px = Math.round(size * dpr);
    if (canvas.width !== px) {
      canvas.width = px;
      canvas.height = px;
    }
    const r = px / 2 - 3 * dpr;
    const cx = px / 2;
    const cy = px / 2;
    ctx.clearRect(0, 0, px, px);

    // Atmosphere glow.
    const glow = ctx.createRadialGradient(cx, cy, r * 0.92, cx, cy, px / 2);
    glow.addColorStop(0, 'rgba(110, 180, 235, 0.35)');
    glow.addColorStop(1, 'rgba(110, 180, 235, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, px / 2, 0, Math.PI * 2);
    ctx.fill();

    // Ocean disc, lit from the upper right like the big globe.
    const ocean = ctx.createRadialGradient(
      cx + r * 0.45,
      cy - r * 0.5,
      r * 0.1,
      cx,
      cy,
      r * 1.25,
    );
    ocean.addColorStop(0, '#2d5a7d');
    ocean.addColorStop(0.55, '#16344d');
    ocean.addColorStop(1, '#050d17');
    ctx.fillStyle = ocean;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    const phi0 = (centerLat * Math.PI) / 180;
    const sinPhi0 = Math.sin(phi0);
    const cosPhi0 = Math.cos(phi0);
    const project = (lng: number, lat: number) => {
      const phi = (lat * Math.PI) / 180;
      const dLambda = ((lng - centerLng) * Math.PI) / 180;
      const cosc =
        sinPhi0 * Math.sin(phi) +
        cosPhi0 * Math.cos(phi) * Math.cos(dLambda);
      if (cosc <= 0.02) return null;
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

    // Land dots, dimming toward the terminator (lower-left night).
    const dotR = Math.max(0.7 * dpr, r / 52);
    for (const cell of land) {
      const p = project(cell.lng, cell.lat);
      if (!p) continue;
      const nx = (p.x - cx) / r;
      const ny = (p.y - cy) / r;
      const light = Math.min(
        1,
        Math.max(0.12, 0.45 + 0.55 * nx - 0.5 * ny + 0.35 * p.cosc),
      );
      ctx.fillStyle = `rgba(${Math.round(150 + 70 * light)}, ${Math.round(
        185 + 55 * light,
      )}, ${Math.round(160 + 60 * light)}, ${(0.25 + 0.75 * light).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, dotR * (0.55 + 0.45 * p.cosc), 0, Math.PI * 2);
      ctx.fill();
    }

    // Visited places as warm pinpoints, matching the big globe.
    for (const place of options.visited) {
      const p = project(place.lng, place.lat);
      if (!p) continue;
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
    drawnLng = centerLng;
    drawnLat = centerLat;
  };

  const schedule = () => {
    if (!raf && !destroyed) raf = requestAnimationFrame(draw);
  };

  const update = (lng: number, lat: number, zoom: number) => {
    // Compare against the last drawn centre, not the last update:
    // auto-rotate moves ~0.02°/frame and would never cross a
    // per-update threshold, freezing the mini globe.
    const moved =
      Math.abs(lng - drawnLng) > 0.15 || Math.abs(lat - drawnLat) > 0.15;
    centerLng = lng;
    centerLat = lat;
    element.classList.toggle('is-zoomed', zoom >= 5);
    if (moved || dirty) schedule();
  };

  // Dragging grabs the little sphere: surface follows the pointer,
  // so the big globe's centre moves the opposite way in longitude.
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const onPointerDown = (event: PointerEvent) => {
    dragging = true;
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
    lastX = event.clientX;
    lastY = event.clientY;
    const lng = centerLng - dx * 0.45;
    const lat = Math.max(-72, Math.min(72, centerLat + dy * 0.35));
    options.onDrag(((lng + 540) % 360) - 180, lat);
    event.preventDefault();
  };
  const endDrag = () => {
    dragging = false;
    element.classList.remove('is-dragging');
    options.onDragEnd?.();
  };
  const onKeydown = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 15 : 5;
    if (event.key === 'ArrowLeft') options.onDrag(centerLng + step, centerLat);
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
      document.removeEventListener('visibilitychange', onVisibility);
      element.remove();
    },
  };
}
