import type * as maplibregl from 'maplibre-gl';
import {
  centralAngleDegrees,
  horizonAngleDegrees,
  markerVisibility,
} from '../lib/travel-earth-visibility';

/**
 * Boundary glow for the guest globe: when a place is located, its
 * real boundary briefly lights up as fine warm-gold / soft-white
 * particles that ignite in sequence along the line, breathe for a
 * moment, then dissipate (~2.2s). A very faint connecting edge
 * under the particles keeps the shape readable without turning
 * into a neon outline. Places without boundary data fall back to
 * a soft expanding halo at the target point (~2s).
 *
 * The particles live on a pointer-transparent canvas inside the
 * map's canvas container, inserted before the first marker element
 * (and therefore below every marker, above the tiles, the cosmos
 * shade and the day/night veil). Every frame re-projects the
 * sampled boundary points with map.project and applies the same
 * spherical horizon occlusion as the markers, so the glow stays
 * glued to the surface while the globe rotates or flies, fades at
 * the limb, and never shows through from the back side.
 *
 * Boundary data (src/data/geo-boundaries.json) is dynamic-imported
 * on first use, so it costs nothing until a place is located.
 * Trigger either directly via glow(id, fallback) or by dispatching
 * a window CustomEvent('earth-boundary-glow', { detail: { id, kind,
 * lng, lat, bbox, delayMs? } }). Triggering again immediately replaces the
 * running animation. prefers-reduced-motion gets a static faint
 * edge (or ring) for 1.2s instead of the particle sequence.
 */

export interface BoundaryGlowFallback {
  lng: number;
  lat: number;
  bbox?: number[] | null;
  /**
   * Optional delay before the glow starts, e.g. to align ignition
   * with arrival when a long flyTo is in progress. Boundary data
   * preloads during the delay; a new trigger cancels it.
   */
  delayMs?: number;
}

export interface BoundaryGlowDetail {
  id: string;
  kind?: string;
  lng?: number;
  lat?: number;
  bbox?: number[] | null;
  delayMs?: number;
}

export interface BoundaryGlowHandle {
  destroy: () => void;
  glow: (id: string, fallback?: BoundaryGlowFallback) => void;
}

const BOUNDARY_DURATION_S = 2.2;
const FALLBACK_DURATION_S = 2.0;
const REDUCED_DURATION_S = 1.2;
const MIN_PARTICLES = 120;
const MAX_PARTICLES = 900;
const MAX_EDGE_VERTICES = 3500;
const MAX_DPR = 1.5;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));
const clamp01 = (value: number) => clamp(value, 0, 1);
const smoothstep = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
const wrapLng = (lng: number) => (((lng % 360) + 540) % 360) - 180;
const deltaLng = (d: number) => wrapLng(d);

/** Deterministic RNG so a place's jitter/shimmer is stable. */
function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/* ------------------------------------------------------------------ */
/* Boundary data: lazy load + tolerant parsing                          */
/*                                                                     */
/* Canonical shape (task 3A):                                          */
/*   { boundaries: { [id]: number[][] } }                              */
/*   each inner array a flat [lng, lat, lng, lat, ...] line string.    */
/* Also accepted: { [id]: [[[lng, lat], ...], ...] } coordinate line   */
/* strings, a single flat/coordinate line per id, and GeoJSON          */
/* LineString / MultiLineString / Polygon / MultiPolygon / Feature.    */
/* ------------------------------------------------------------------ */

type Coord = [number, number];
type BoundaryLine = Coord[];

function asCoord(value: unknown): Coord | null {
  if (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number' &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1])
  ) {
    return [wrapLng(value[0]), clamp(value[1], -90, 90)];
  }
  return null;
}

function dedupe(line: BoundaryLine): BoundaryLine {
  return line.filter(
    (point, i) =>
      i === 0 || point[0] !== line[i - 1][0] || point[1] !== line[i - 1][1],
  );
}

function flatLine(value: unknown[]): BoundaryLine {
  const line: BoundaryLine = [];
  for (let i = 0; i + 1 < value.length; i += 2) {
    const lng = value[i];
    const lat = value[i + 1];
    if (
      typeof lng === 'number' &&
      typeof lat === 'number' &&
      Number.isFinite(lng) &&
      Number.isFinite(lat)
    ) {
      line.push([wrapLng(lng), clamp(lat, -90, 90)]);
    }
  }
  return dedupe(line);
}

function coordLine(value: unknown[]): BoundaryLine {
  const line: BoundaryLine = [];
  for (const entry of value) {
    const coord = asCoord(entry);
    if (coord) line.push(coord);
  }
  return dedupe(line);
}

function normalizeLines(value: unknown): BoundaryLine[] {
  if (Array.isArray(value)) {
    if (value.length === 0) return [];
    // Single flat line: [lng, lat, lng, lat, ...]
    if (typeof value[0] === 'number') {
      const line = flatLine(value);
      return line.length >= 2 ? [line] : [];
    }
    if (Array.isArray(value[0])) {
      if (typeof value[0][0] === 'number') {
        // [[lng, lat], ...] is one coordinate line; longer inner
        // arrays are several flat lines.
        if (
          value.every((entry) => Array.isArray(entry) && entry.length === 2)
        ) {
          const line = coordLine(value);
          return line.length >= 2 ? [line] : [];
        }
        return value
          .map((entry) => (Array.isArray(entry) ? flatLine(entry) : []))
          .filter((line) => line.length >= 2);
      }
      // [[[lng, lat], ...], ...] coordinate line strings.
      return value
        .map((entry) => (Array.isArray(entry) ? coordLine(entry) : []))
        .filter((line) => line.length >= 2);
    }
    return [];
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (obj.type === 'Feature') return normalizeLines(obj.geometry);
    if (Array.isArray(obj.lines)) return normalizeLines(obj.lines);
    const coords = obj.coordinates;
    if (Array.isArray(coords)) {
      switch (obj.type) {
        case 'LineString': {
          const line = coordLine(coords);
          return line.length >= 2 ? [line] : [];
        }
        case 'MultiLineString':
        case 'Polygon':
          return coords
            .map((entry) => (Array.isArray(entry) ? coordLine(entry) : []))
            .filter((line) => line.length >= 2);
        case 'MultiPolygon':
          return coords
            .flatMap((polygon) =>
              Array.isArray(polygon)
                ? polygon.map((entry) =>
                    Array.isArray(entry) ? coordLine(entry) : [],
                  )
                : [],
            )
            .filter((line) => line.length >= 2);
        default:
          return [];
      }
    }
  }
  return [];
}

function parseBoundaries(raw: unknown): Map<string, BoundaryLine[]> {
  const table = new Map<string, BoundaryLine[]>();
  const root =
    raw && typeof raw === 'object' && 'default' in raw
      ? (raw as { default: unknown }).default
      : raw;
  const source =
    root && typeof root === 'object' && 'boundaries' in root
      ? (root as { boundaries: unknown }).boundaries
      : root;
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return table;
  }
  for (const [id, value] of Object.entries(source)) {
    const lines = normalizeLines(value);
    if (lines.length > 0) table.set(id, lines);
  }
  return table;
}

let boundariesCache: Map<string, BoundaryLine[]> | null = null;
let boundariesPromise: Promise<Map<string, BoundaryLine[]>> | null = null;

function loadBoundaries(): Promise<Map<string, BoundaryLine[]>> {
  boundariesPromise ??= (async () => {
    try {
      // @ts-ignore -- geo-boundaries.json is generated in parallel
      // (task 3A); once it lands this is an ordinary JSON chunk.
      const mod: unknown = await import('../data/geo-boundaries.json');
      boundariesCache = parseBoundaries(mod);
      return boundariesCache;
    } catch {
      // Missing/failed chunk: callers fall back to the halo, and a
      // later trigger may retry the load.
      boundariesPromise = null;
      return new Map<string, BoundaryLine[]>();
    }
  })();
  return boundariesPromise;
}

function lookupBoundary(
  table: Map<string, BoundaryLine[]>,
  id: string,
): BoundaryLine[] | null {
  return (
    table.get(id) ??
    table.get(id.toUpperCase()) ??
    table.get(id.toLowerCase()) ??
    null
  );
}

/* ------------------------------------------------------------------ */
/* Particle sampling along the boundary                                */
/* ------------------------------------------------------------------ */

interface Particle {
  lng: number;
  lat: number;
  /** Arc-length position along the whole boundary, 0..1. */
  order: number;
  /** Ignition delay in seconds (line order + small random offset). */
  delay: number;
  phase: number;
  /** Radius scale; bright core lands around 1-2.5px. */
  size: number;
  white: boolean;
  /** Gentle along-line drift amplitude, in degrees. */
  driftLng: number;
  driftLat: number;
}

interface EdgeVertex {
  lng: number;
  lat: number;
  order: number;
  line: number;
}

interface BoundaryScene {
  particles: Particle[];
  edge: EdgeVertex[];
}

function buildBoundaryScene(
  lines: BoundaryLine[],
  id: string,
): BoundaryScene | null {
  interface Segment {
    lng: number;
    lat: number;
    dLng: number;
    dLat: number;
    length: number;
    start: number;
  }
  const segments: Segment[] = [];
  const lineStarts: number[] = [];
  const lineCums: number[][] = [];
  let total = 0;

  for (const line of lines) {
    lineStarts.push(total);
    const cum: number[] = [0];
    for (let i = 1; i < line.length; i++) {
      const [lng1, lat1] = line[i - 1];
      const [lng2, lat2] = line[i];
      const dLng = deltaLng(lng2 - lng1);
      const dLat = lat2 - lat1;
      const cosLat = Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
      const length = Math.hypot(dLng * cosLat, dLat);
      if (length > 0) {
        segments.push({
          lng: lng1,
          lat: lat1,
          dLng,
          dLat,
          length,
          start: total,
        });
        total += length;
      }
      cum.push(total - lineStarts[lineStarts.length - 1]);
    }
    lineCums.push(cum);
  }
  if (total <= 0 || segments.length === 0) return null;

  const random = seededRandom(hashString(id));
  const count = clamp(
    Math.round(90 + total * 4.5),
    MIN_PARTICLES,
    MAX_PARTICLES,
  );
  const spacing = total / count;
  const particles: Particle[] = [];
  let segIndex = 0;

  for (let i = 0; i < count; i++) {
    const target = (i + 0.5) * spacing;
    while (
      segIndex < segments.length - 1 &&
      segments[segIndex].start + segments[segIndex].length < target
    ) {
      segIndex++;
    }
    const seg = segments[segIndex];
    const f = clamp01((target - seg.start) / seg.length);
    let lng = wrapLng(seg.lng + seg.dLng * f);
    let lat = seg.lat + seg.dLat * f;
    const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    // Unit tangent in longitude-scaled degree space.
    const tx = seg.dLng * cosLat;
    const ty = seg.dLat;
    const norm = Math.hypot(tx, ty) || 1;
    const ux = tx / norm;
    const uy = ty / norm;
    // Slight perpendicular jitter, scaled to the sample spacing so
    // small provinces and large countries both stay on the line.
    const jitter = (random() - 0.5) * spacing * 0.45;
    lng = wrapLng(lng + (-uy * jitter) / cosLat);
    lat = clamp(lat + ux * jitter, -90, 90);
    const order = target / total;
    particles.push({
      lng,
      lat,
      order,
      delay: order * 0.42 + random() * 0.16,
      phase: random() * Math.PI * 2,
      size: 0.75 + random() * 0.5,
      white: random() < 0.35,
      driftLng: (ux / cosLat) * spacing * 0.1,
      driftLat: uy * spacing * 0.1,
    });
  }

  // Edge polyline: original vertices (strided if the source is very
  // dense), each tagged with its arc-length order for the reveal.
  const vertexCount = lines.reduce((sum, line) => sum + line.length, 0);
  const stride = Math.max(1, Math.ceil(vertexCount / MAX_EDGE_VERTICES));
  const edge: EdgeVertex[] = [];
  lines.forEach((line, lineIndex) => {
    for (let i = 0; i < line.length; i += stride) {
      edge.push({
        lng: line[i][0],
        lat: line[i][1],
        order: (lineStarts[lineIndex] + lineCums[lineIndex][i]) / total,
        line: lineIndex,
      });
    }
    const last = line.length - 1;
    if (last % stride !== 0) {
      edge.push({
        lng: line[last][0],
        lat: line[last][1],
        order: (lineStarts[lineIndex] + lineCums[lineIndex][last]) / total,
        line: lineIndex,
      });
    }
  });

  return { particles, edge };
}

/* ------------------------------------------------------------------ */
/* Overlay + animation                                                 */
/* ------------------------------------------------------------------ */

type Animation =
  | {
      kind: 'boundary';
      scene: BoundaryScene;
      startedAt: number;
      duration: number;
      reduced: boolean;
    }
  | {
      kind: 'fallback';
      lng: number;
      lat: number;
      bbox: number[] | null;
      startedAt: number;
      duration: number;
      reduced: boolean;
    };

function makeSprite(stops: [number, string][]): HTMLCanvasElement {
  const sprite = document.createElement('canvas');
  sprite.width = 64;
  sprite.height = 64;
  const spriteCtx = sprite.getContext('2d');
  if (spriteCtx) {
    const gradient = spriteCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [offset, color] of stops) gradient.addColorStop(offset, color);
    spriteCtx.fillStyle = gradient;
    spriteCtx.fillRect(0, 0, 64, 64);
  }
  return sprite;
}

export function initBoundaryGlow(
  map: maplibregl.Map,
  container: HTMLElement,
): BoundaryGlowHandle {
  const canvas = document.createElement('canvas');
  canvas.className = 'travel-earth-boundary-glow';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.position = 'absolute';
  canvas.style.inset = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  canvas.style.pointerEvents = 'none';

  // Below the markers, above tiles/shade/day-night: insert before
  // the first marker element if markers already exist; markers
  // added later append after us either way.
  const canvasContainer = map.getCanvasContainer();
  const firstMarker = canvasContainer.querySelector('.maplibregl-marker');
  if (firstMarker) {
    canvasContainer.insertBefore(canvas, firstMarker);
  } else {
    canvasContainer.append(canvas);
  }
  const ctx = canvas.getContext('2d');

  const goldSprite = makeSprite([
    [0, 'rgba(255, 248, 235, 1)'],
    [0.16, 'rgba(255, 226, 175, 0.9)'],
    [0.38, 'rgba(255, 199, 124, 0.32)'],
    [0.7, 'rgba(255, 178, 96, 0.08)'],
    [1, 'rgba(255, 178, 96, 0)'],
  ]);
  const whiteSprite = makeSprite([
    [0, 'rgba(255, 252, 246, 1)'],
    [0.16, 'rgba(255, 244, 224, 0.9)'],
    [0.38, 'rgba(255, 232, 200, 0.3)'],
    [0.7, 'rgba(255, 220, 180, 0.07)'],
    [1, 'rgba(255, 220, 180, 0)'],
  ]);

  let destroyed = false;
  let generation = 0;
  let raf = 0;
  let animation: Animation | null = null;
  let delayTimer: ReturnType<typeof setTimeout> | undefined;

  const clearCanvas = () => {
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const stopAnimation = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (delayTimer !== undefined) clearTimeout(delayTimer);
    delayTimer = undefined;
    animation = null;
    clearCanvas();
  };

  /** Size the backing store (DPR capped); returns CSS size or null. */
  const ensureSize = (): { width: number; height: number } | null => {
    const width = canvasContainer.clientWidth || container.clientWidth;
    const height = canvasContainer.clientHeight || container.clientHeight;
    if (width <= 0 || height <= 0 || !ctx) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const backingW = Math.round(width * dpr);
    const backingH = Math.round(height * dpr);
    if (canvas.width !== backingW || canvas.height !== backingH) {
      canvas.width = backingW;
      canvas.height = backingH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    return { width, height };
  };

  const camera = (cssHeight: number) => {
    const center = map.getCenter();
    const horizon = horizonAngleDegrees({
      zoom: map.getZoom(),
      height: cssHeight,
      centerLat: center.lat,
      pitch: map.getPitch(),
    });
    return { center, horizon };
  };

  const limbFade = (
    lng: number,
    lat: number,
    center: maplibregl.LngLat,
    horizon: number,
  ): number => {
    const angle = centralAngleDegrees(lng, lat, center.lng, center.lat);
    const { occluded, fade } = markerVisibility(angle, horizon);
    return occluded ? 0 : fade;
  };

  const drawBoundary = (
    scene: BoundaryScene,
    t: number,
    reduced: boolean,
    width: number,
    height: number,
  ) => {
    if (!ctx) return;
    const { center, horizon } = camera(height);

    // --- Faint connecting edge, revealed along the line order ---
    const staticEnvelope =
      smoothstep(t / 0.15) * (1 - smoothstep((t - 0.9) / 0.3));
    const edgeEnvelope = reduced
      ? staticEnvelope
      : 1 - smoothstep((t - 1.4) / 0.8);
    if (edgeEnvelope > 0.003) {
      const head = reduced ? 1.05 : smoothstep(t / 0.6) * 1.05;
      const maxJump = Math.max(width, height) * 0.6;
      // Bucket segments by quantized alpha so limb fade and the
      // reveal head stay smooth with only a handful of strokes.
      const buckets: Path2D[] = Array.from({ length: 8 }, () => new Path2D());
      const bucketUsed = new Array<boolean>(8).fill(false);
      let prev: { x: number; y: number; fade: number; line: number } | null =
        null;
      for (const vertex of scene.edge) {
        const fade = limbFade(vertex.lng, vertex.lat, center, horizon);
        if (fade <= 0) {
          prev = null;
          continue;
        }
        const point = map.project([vertex.lng, vertex.lat]);
        if (
          prev &&
          prev.line === vertex.line &&
          Math.hypot(point.x - prev.x, point.y - prev.y) <= maxJump
        ) {
          const reveal = smoothstep((head - vertex.order) / 0.05);
          const alpha = reveal * Math.min(fade, prev.fade) * edgeEnvelope;
          if (alpha > 0.01) {
            const bucketIndex = Math.min(7, Math.round(alpha * 7));
            bucketUsed[bucketIndex] = true;
            buckets[bucketIndex].moveTo(prev.x, prev.y);
            buckets[bucketIndex].lineTo(point.x, point.y);
          }
        }
        prev = { x: point.x, y: point.y, fade, line: vertex.line };
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const [lineWidth, strength] of [
        [2.6, 0.07],
        [1, 0.3],
      ] as const) {
        ctx.lineWidth = lineWidth;
        buckets.forEach((bucket, i) => {
          if (i === 0 || !bucketUsed[i]) return;
          ctx.strokeStyle = `rgba(255, 205, 140, ${((i / 7) * strength).toFixed(3)})`;
          ctx.stroke(bucket);
        });
      }
    }

    if (reduced) return;

    // --- Particles: ignite in sequence, breathe/flow, dissipate ---
    ctx.globalCompositeOperation = 'lighter';
    for (const particle of scene.particles) {
      const ignite = smoothstep((t - particle.delay) / 0.16);
      if (ignite <= 0) continue;
      const fadeOut =
        1 - smoothstep((t - (1.38 + particle.order * 0.28)) / 0.55);
      if (fadeOut <= 0) continue;
      const drift = Math.sin(t * 1.6 + particle.phase);
      const lng = wrapLng(particle.lng + particle.driftLng * drift);
      const lat = clamp(particle.lat + particle.driftLat * drift, -90, 90);
      const fade = limbFade(lng, lat, center, horizon);
      if (fade <= 0) continue;
      const point = map.project([lng, lat]);
      if (
        point.x < -8 ||
        point.y < -8 ||
        point.x > width + 8 ||
        point.y > height + 8
      ) {
        continue;
      }
      // Brief brightening just after ignition, then a quiet
      // breathing plus a slow brightness wave travelling the line.
      const flash = Math.exp(
        -((t - particle.delay - 0.14) ** 2) / (2 * 0.08 ** 2),
      );
      const breathe = 0.82 + 0.18 * Math.sin(particle.phase + t * 2.4);
      const flow = 0.88 + 0.12 * Math.sin(particle.order * 25.13 - t * 3.2);
      const alpha =
        ignite * fadeOut * breathe * flow * (0.6 + 0.4 * flash) * fade;
      if (alpha <= 0.01) continue;
      const diameter = particle.size * 4.2 * (1 + 0.35 * flash);
      ctx.globalAlpha = Math.min(0.9, alpha);
      ctx.drawImage(
        particle.white ? whiteSprite : goldSprite,
        point.x - diameter / 2,
        point.y - diameter / 2,
        diameter,
        diameter,
      );
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };

  const drawFallback = (
    anim: Extract<Animation, { kind: 'fallback' }>,
    t: number,
    width: number,
    height: number,
  ) => {
    if (!ctx) return;
    const { center, horizon } = camera(height);
    const fade = limbFade(anim.lng, anim.lat, center, horizon);
    if (fade <= 0) return;
    const point = map.project([anim.lng, anim.lat]);

    // Halo size follows the place's extent when a bbox is known.
    let maxRadius = clamp(Math.min(width, height) * 0.18, 52, 170);
    const bbox = anim.bbox;
    if (
      bbox &&
      bbox.length >= 4 &&
      bbox.every((value) => Number.isFinite(value)) &&
      bbox[2] > bbox[0]
    ) {
      const corners = [
        map.project([bbox[0], bbox[1]]),
        map.project([bbox[2], bbox[1]]),
        map.project([bbox[0], bbox[3]]),
        map.project([bbox[2], bbox[3]]),
      ];
      const xs = corners.map((corner) => corner.x);
      const ys = corners.map((corner) => corner.y);
      const diag = Math.hypot(
        Math.max(...xs) - Math.min(...xs),
        Math.max(...ys) - Math.min(...ys),
      );
      maxRadius = clamp(diag / 2, 36, Math.min(width, height) * 0.45);
    }

    if (anim.reduced) {
      const envelope =
        smoothstep(t / 0.15) * (1 - smoothstep((t - 0.9) / 0.3)) * fade;
      if (envelope <= 0.003) return;
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = `rgba(255, 214, 150, ${(0.38 * envelope).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, maxRadius * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255, 226, 175, ${(0.2 * envelope).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, maxRadius * 0.45, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.5 * envelope;
      ctx.drawImage(goldSprite, point.x - 5, point.y - 5, 10, 10);
      ctx.globalAlpha = 1;
      return;
    }

    const envelope = (1 - smoothstep((t - 1.45) / 0.55)) * fade;
    if (envelope <= 0.003) return;

    // Soft filled breath under the rings.
    const discRadius =
      maxRadius * (0.35 + 0.65 * (1 - (1 - clamp01(t / 1.6)) ** 3));
    const gradient = ctx.createRadialGradient(
      point.x,
      point.y,
      0,
      point.x,
      point.y,
      discRadius,
    );
    gradient.addColorStop(
      0,
      `rgba(255, 214, 150, ${(0.1 * envelope).toFixed(3)})`,
    );
    gradient.addColorStop(1, 'rgba(255, 214, 150, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(point.x, point.y, discRadius, 0, Math.PI * 2);
    ctx.fill();

    // Three staggered rings expanding and thinning out.
    for (let k = 0; k < 3; k++) {
      const p = clamp01((t - k * 0.32) / 1.45);
      if (p <= 0 || p >= 1) continue;
      const radius = maxRadius * (1 - (1 - p) ** 2);
      const alpha = (1 - p) ** 1.5 * 0.55 * envelope;
      if (alpha <= 0.005) continue;
      ctx.lineWidth = 4;
      ctx.strokeStyle = `rgba(255, 205, 140, ${(alpha * 0.16).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.4 - 0.5 * p;
      ctx.strokeStyle = `rgba(255, 222, 168, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Warm core at the target point.
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.55 * envelope * smoothstep(t / 0.2);
    ctx.drawImage(goldSprite, point.x - 5, point.y - 5, 10, 10);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };

  const frame = (now: number) => {
    raf = 0;
    if (destroyed || !animation) return;
    const t = (now - animation.startedAt) / 1000;
    if (t >= animation.duration) {
      animation = null;
      clearCanvas();
      return;
    }
    const size = ensureSize();
    if (size) {
      if (animation.kind === 'boundary') {
        drawBoundary(
          animation.scene,
          t,
          animation.reduced,
          size.width,
          size.height,
        );
      } else {
        drawFallback(animation, t, size.width, size.height);
      }
    }
    raf = requestAnimationFrame(frame);
  };

  const start = (anim: Animation) => {
    stopAnimation();
    animation = anim;
    raf = requestAnimationFrame(frame);
  };

  interface PartialFallback {
    lng?: number;
    lat?: number;
    bbox?: number[] | null;
    delayMs?: number;
  }

  const glow = (id: string, fallback?: PartialFallback) => {
    if (destroyed || !ctx || typeof id !== 'string' || id.length === 0) {
      return;
    }
    // A new trigger immediately ends whatever was glowing, and
    // invalidates any still-loading earlier trigger.
    const gen = ++generation;
    stopAnimation();
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    let { lng, lat } = fallback ?? {};
    const bbox = fallback?.bbox ?? null;
    if (
      (!Number.isFinite(lng) || !Number.isFinite(lat)) &&
      bbox &&
      bbox.length >= 4 &&
      bbox.every((value) => Number.isFinite(value))
    ) {
      lng = (bbox[0] + bbox[2]) / 2;
      lat = (bbox[1] + bbox[3]) / 2;
    }

    const begin = (table: Map<string, BoundaryLine[]>) => {
      if (destroyed || gen !== generation) return;
      const lines = lookupBoundary(table, id);
      const scene = lines ? buildBoundaryScene(lines, id) : null;
      if (scene) {
        start({
          kind: 'boundary',
          scene,
          startedAt: performance.now(),
          duration: reduced ? REDUCED_DURATION_S : BOUNDARY_DURATION_S,
          reduced,
        });
      } else if (Number.isFinite(lng) && Number.isFinite(lat)) {
        start({
          kind: 'fallback',
          lng: wrapLng(lng as number),
          lat: clamp(lat as number, -90, 90),
          bbox,
          startedAt: performance.now(),
          duration: reduced ? REDUCED_DURATION_S : FALLBACK_DURATION_S,
          reduced,
        });
      }
    };

    const delayMs =
      fallback?.delayMs !== undefined && Number.isFinite(fallback.delayMs)
        ? clamp(fallback.delayMs, 0, 10_000)
        : 0;
    if (delayMs > 0) {
      // Preload during the wait so ignition is not data-bound.
      if (!boundariesCache) void loadBoundaries();
      delayTimer = setTimeout(() => {
        delayTimer = undefined;
        if (boundariesCache) {
          begin(boundariesCache);
        } else {
          void loadBoundaries().then(begin);
        }
      }, delayMs);
    } else if (boundariesCache) {
      begin(boundariesCache);
    } else {
      void loadBoundaries().then(begin);
    }
  };

  const onGlowEvent = (event: Event) => {
    const detail = (event as CustomEvent<BoundaryGlowDetail>).detail;
    if (!detail || typeof detail.id !== 'string') return;
    glow(detail.id, {
      lng: detail.lng,
      lat: detail.lat,
      bbox: detail.bbox,
      delayMs: detail.delayMs,
    });
  };
  window.addEventListener('earth-boundary-glow', onGlowEvent);

  return {
    glow: (id, fallback) => glow(id, fallback),
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      generation++;
      window.removeEventListener('earth-boundary-glow', onGlowEvent);
      stopAnimation();
      canvas.remove();
    },
  };
}
