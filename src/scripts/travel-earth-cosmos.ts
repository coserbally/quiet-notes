import { globeDiscRadiusPx } from '../lib/travel-earth-visibility';

/**
 * The deep-space scene around the guest globe: layered starfield,
 * a whisper of Milky Way dust, parallax tied to the globe camera,
 * and a sunlight shading disc that hugs the planet's silhouette.
 *
 * Deliberately not a starfield photograph and not a particle
 * system: a few hundred seeded stars on one lightweight canvas
 * (three depth layers), one pre-rendered dust band, and a CSS
 * gradient disc for the terminator. The canvas sits *behind* the
 * MapLibre canvas (which is transparent once the style's opaque
 * background layer is gone), so stars can never cover the planet;
 * the shading disc is inserted into the map's canvas container
 * before the markers, so markers always render above it.
 *
 * This module has no MapLibre dependency, so the component can load
 * it in parallel with the globe chunk: deep space is on screen
 * before the first satellite tile lands, and the signed-in owner
 * never downloads any of it.
 */

export interface CosmosCamera {
  lng: number;
  lat: number;
  zoom: number;
  /** Projected screen position of the map center, in stage pixels. */
  cx: number;
  cy: number;
}

export interface CosmosScene {
  /** Sunlight/atmosphere disc; the globe inserts it under markers. */
  shade: HTMLElement;
  setCamera: (camera: CosmosCamera) => void;
  destroy: () => void;
}

interface Star {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  color: string;
  layer: number;
  twinklePhase: number;
  twinkleSpeed: number;
}

/** Parallax travel per degree of globe rotation, by depth layer. */
const LAYER_PARALLAX = [0.14, 0.34, 0.62];
const STAR_COLORS = [
  '#e8f1ff',
  '#dbeafe',
  '#ffffff',
  '#bfdbfe',
  '#fde9c8',
  '#e0e7ff',
];

/** Deterministic RNG so the sky is the same on every visit. */
function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function initCosmosScene(stage: HTMLElement): CosmosScene {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.className = 'travel-earth-cosmos';
  canvas.setAttribute('aria-hidden', 'true');
  stage.prepend(canvas);
  const ctx = canvas.getContext('2d');

  const shade = document.createElement('div');
  shade.className = 'travel-earth-shade';
  shade.setAttribute('aria-hidden', 'true');
  // Atmosphere only: a soft limb vignette plus the CSS box-shadow
  // glow. The terminator itself is geographic now (real solar
  // position, travel-earth-daynight.ts), so no screen-space
  // sunlight gradient may remain here — it would contradict the
  // actual day/night distribution when the globe rotates.
  shade.style.background =
    'radial-gradient(circle, transparent 62%, rgba(3, 10, 20, 0.14) 86%, rgba(2, 6, 14, 0.30) 100%)';

  let width = 0;
  let height = 0;
  let stars: Star[] = [];
  let dust: HTMLCanvasElement | null = null;
  let raf = 0;
  let lastFrame = 0;

  // Camera state: target from the globe, current eased toward it so
  // the sky drifts with a hint of inertia instead of locking rigidly.
  const target = { lng: 112, lat: 26, zoom: 1.55 };
  const current = { ...target };
  let shadeCamera: CosmosCamera | null = null;

  const buildStars = () => {
    const random = seededRandom(20261215);
    const area = width * height;
    const total = Math.round(
      Math.min(880, Math.max(260, area / 2600)),
    );
    stars = [];
    for (let i = 0; i < total; i++) {
      const roll = random();
      const layer = roll < 0.55 ? 0 : roll < 0.87 ? 1 : 2;
      // Power-law brightness: most stars are faint, a few stand out.
      const brightness = random() ** 2.2;
      stars.push({
        x: random() * width,
        y: random() * height,
        radius:
          layer === 0
            ? 0.35 + brightness * 0.55
            : layer === 1
              ? 0.55 + brightness * 0.8
              : 0.85 + brightness * 1.15,
        alpha:
          layer === 0
            ? 0.18 + brightness * 0.4
            : layer === 1
              ? 0.3 + brightness * 0.5
              : 0.45 + brightness * 0.55,
        color: STAR_COLORS[Math.floor(random() * STAR_COLORS.length)],
        layer,
        twinklePhase: random() * Math.PI * 2,
        // Only the nearest layer twinkles, and very slowly.
        twinkleSpeed: layer === 2 ? 0.25 + random() * 0.5 : 0,
      });
    }
  };

  // Milky Way + dust, pre-rendered once per resize at half
  // resolution: a soft diagonal band of clustered glow with darker
  // dust lanes, plus a few near-invisible nebula washes. Per frame
  // it is a single drawImage with the mid-layer parallax offset.
  const buildDust = () => {
    const scale = 0.5;
    dust = document.createElement('canvas');
    dust.width = Math.max(2, Math.round(width * scale));
    dust.height = Math.max(2, Math.round(height * scale));
    const dctx = dust.getContext('2d');
    if (!dctx) return;
    dctx.scale(scale, scale);
    const random = seededRandom(112358);

    // Nebula washes: cool blue/teal with one faint warm patch.
    const washes: Array<[number, number, number, string]> = [
      [0.22, 0.3, 0.55, 'rgba(56, 89, 140, 0.10)'],
      [0.78, 0.68, 0.5, 'rgba(45, 90, 110, 0.08)'],
      [0.62, 0.18, 0.38, 'rgba(120, 96, 70, 0.05)'],
      [0.4, 0.85, 0.45, 'rgba(50, 70, 130, 0.07)'],
    ];
    for (const [fx, fy, fr, color] of washes) {
      const r = Math.max(width, height) * fr;
      const gradient = dctx.createRadialGradient(
        width * fx,
        height * fy,
        0,
        width * fx,
        height * fy,
        r,
      );
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
      dctx.fillStyle = gradient;
      dctx.fillRect(0, 0, width, height);
    }

    // The galactic band runs corner to corner, tilted like the
    // reference photograph; density falls off from its spine.
    const angle = -0.62;
    const cx = width * 0.52;
    const cy = height * 0.46;
    const length = Math.hypot(width, height);
    const bandWidth = Math.min(width, height) * 0.34;
    dctx.save();
    dctx.translate(cx, cy);
    dctx.rotate(angle);
    for (let i = 0; i < 260; i++) {
      const along = (random() - 0.5) * length;
      const across =
        (random() + random() + random() - 1.5) * bandWidth * 0.62;
      const r = 24 + random() * 110;
      const fade = Math.max(0, 1 - Math.abs(across) / (bandWidth * 0.95));
      const alpha = 0.012 + random() * 0.03 * fade;
      const warm = random() < 0.3;
      const gradient = dctx.createRadialGradient(along, across, 0, along, across, r);
      gradient.addColorStop(
        0,
        warm
          ? `rgba(214, 196, 168, ${alpha})`
          : `rgba(168, 192, 224, ${alpha})`,
      );
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
      dctx.fillStyle = gradient;
      dctx.beginPath();
      dctx.arc(along, across, r, 0, Math.PI * 2);
      dctx.fill();
    }
    // Dark dust lanes carving the band, drawn with destination-out
    // at low alpha so they thin the glow instead of painting black.
    dctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 90; i++) {
      const along = (random() - 0.5) * length;
      const across =
        (random() + random() - 1) * bandWidth * 0.4 + bandWidth * 0.05;
      const r = 14 + random() * 60;
      const gradient = dctx.createRadialGradient(along, across, 0, along, across, r);
      gradient.addColorStop(0, `rgba(0, 0, 0, ${0.05 + random() * 0.1})`);
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
      dctx.fillStyle = gradient;
      dctx.beginPath();
      dctx.arc(along, across, r, 0, Math.PI * 2);
      dctx.fill();
    }
    dctx.restore();
  };

  const resize = () => {
    const rect = stage.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildStars();
    buildDust();
    draw(performance.now());
    layoutShade();
  };

  const wrap = (value: number, size: number) =>
    ((value % size) + size) % size;

  const draw = (now: number) => {
    if (!ctx || width === 0) return;
    // Near-black deep space, a breath lighter toward the planet.
    const background = ctx.createRadialGradient(
      width * 0.5,
      height * 0.44,
      0,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.85,
    );
    background.addColorStop(0, '#060b14');
    background.addColorStop(0.55, '#03060c');
    background.addColorStop(1, '#010204');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    // Parallax: rotating the globe eastward drifts the sky westward,
    // nearer layers more than far ones. Wrapped, so the field is
    // endless; amplitude stays restrained (a few px per 10°).
    const lngDelta = wrap(current.lng - 112 + 540, 360) - 180;
    const latDelta = current.lat - 26;
    const zoomDamp = Math.min(1, Math.max(0.25, 1.6 / Math.max(1, current.zoom)));

    if (dust) {
      const dx = -lngDelta * LAYER_PARALLAX[1] * zoomDamp;
      const dy = latDelta * LAYER_PARALLAX[1] * 0.6 * zoomDamp;
      // Drawn oversized so parallax never exposes an edge.
      ctx.drawImage(dust, dx - 24, dy - 24, width + 48, height + 48);
    }

    for (const star of stars) {
      const factor = LAYER_PARALLAX[star.layer] * zoomDamp;
      const x = wrap(star.x - lngDelta * factor, width);
      const y = wrap(star.y + latDelta * factor * 0.6, height);
      let alpha = star.alpha;
      if (star.twinkleSpeed > 0 && !reducedMotion) {
        alpha *= 1 + 0.22 * Math.sin(now * 0.001 * star.twinkleSpeed * Math.PI + star.twinklePhase);
      }
      ctx.globalAlpha = Math.min(1, Math.max(0, alpha));
      ctx.fillStyle = star.color;
      ctx.beginPath();
      ctx.arc(x, y, star.radius, 0, Math.PI * 2);
      ctx.fill();
      // The brightest near stars get a soft halo, not diffraction
      // spikes — photographic, not sci-fi.
      if (star.layer === 2 && star.alpha > 0.82) {
        const halo = ctx.createRadialGradient(x, y, 0, x, y, star.radius * 5);
        halo.addColorStop(0, 'rgba(190, 215, 255, 0.16)');
        halo.addColorStop(1, 'rgba(190, 215, 255, 0)');
        ctx.globalAlpha = 1;
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(x, y, star.radius * 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  };

  // Sunlight disc: sized and positioned from the same camera
  // geometry as marker occlusion, so its edge is the planet's limb.
  // Full strength at globe zoom, gone before region zoom so it
  // never veils surface detail or markers.
  const layoutShade = () => {
    if (!shadeCamera || width === 0) return;
    const { zoom, lat, cx, cy } = shadeCamera;
    const radius = globeDiscRadiusPx({ zoom, height, centerLat: lat });
    const strength = Math.min(1, Math.max(0, (4.1 - zoom) / 1.7));
    if (radius <= 0 || strength <= 0) {
      shade.style.opacity = '0';
      return;
    }
    const diameter = radius * 2;
    shade.style.width = `${diameter}px`;
    shade.style.height = `${diameter}px`;
    shade.style.left = `${cx - radius}px`;
    shade.style.top = `${cy - radius}px`;
    shade.style.setProperty(
      '--cosmos-glow',
      `${Math.min(46, Math.max(10, radius * 0.07))}px`,
    );
    shade.style.opacity = '';
    // CSS combines this with the earth-ready fade.
    shade.style.setProperty('--cosmos-strength', strength.toFixed(3));
  };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    // ~30fps is plenty for a sky that barely moves.
    if (now - lastFrame < 33) return;
    lastFrame = now;
    const ease = reducedMotion ? 1 : 0.08;
    current.lng += (target.lng - current.lng) * ease;
    current.lat += (target.lat - current.lat) * ease;
    current.zoom += (target.zoom - current.zoom) * ease;
    draw(now);
  };

  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  const observer = new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 140);
  });
  observer.observe(stage);
  resize();
  if (!reducedMotion) raf = requestAnimationFrame(frame);

  return {
    shade,
    setCamera: (camera) => {
      // Keep longitude continuous across the antimeridian so the
      // parallax ease never spins the long way around.
      let { lng } = camera;
      while (lng - target.lng > 180) lng -= 360;
      while (lng - target.lng < -180) lng += 360;
      target.lng = lng;
      target.lat = camera.lat;
      target.zoom = camera.zoom;
      shadeCamera = camera;
      layoutShade();
      if (reducedMotion) {
        current.lng = target.lng;
        current.lat = target.lat;
        current.zoom = target.zoom;
        draw(performance.now());
      }
    },
    destroy: () => {
      cancelAnimationFrame(raf);
      clearTimeout(resizeTimer);
      observer.disconnect();
      canvas.remove();
      shade.remove();
    },
  };
}
