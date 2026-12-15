#!/usr/bin/env node
/**
 * Build src/data/geo-boundaries.json — real boundary linework for the
 * travel globe's "locate" glow: after flying to a searched place, light
 * particles trace its actual border instead of a plain circle.
 *
 * Sources (all fetched at build time; nothing here ships to the browser
 * except the compact output, which the globe dynamic-imports on first
 * use so first paint downloads none of it):
 *   - Countries: Natural Earth 110m admin-0 countries (public domain).
 *     Places the 110m set omits (mostly small island nations, e.g.
 *     Singapore) fall back to Natural Earth 50m, then to the
 *     datasets/geo-countries repackaging of Natural Earth 10m
 *     (ODC PDDL) for the last stragglers (GI, UM).
 *   - China's 34 provinces / SARs / Taiwan: Aliyun DataV administrative
 *     boundary GeoJSON (100000_full; the extra "100000_JD" nine-dash
 *     feature is dropped). DataV publishes no explicit licence; the
 *     geometry is simplified/rounded here to a coarse outline.
 *
 * Encoding: { boundaries: { [placeId]: ring[] } } keyed by the ids in
 * src/data/geo-places.json (ISO2 for countries, CN-<简称> for
 * provinces). Each ring is a flat [lng, lat, lng, lat, ...] outer ring
 * only (no holes), NOT explicitly closed — wrap from the last point
 * back to the first. Longitudes are in [-180, 180]; interpolate each
 * segment the short way across the antimeridian (RU/FJ/AQ/...).
 * Places with no entry (a few tiny territories / French departments
 * that Natural Earth folds into FR/NO) degrade to the halo circle.
 *
 * Simplification: Douglas–Peucker with tolerance scaled by land area,
 * major islands kept (ring cap + relative-area floor), per-place point
 * cap, coordinates rounded to 2 decimals (3 for small places).
 *
 * Usage: node scripts/build-geo-boundaries.mjs
 *        GEO_SRC_DIR=<dir with cached source files> node scripts/...
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = process.env.GEO_SRC_DIR;

const SOURCES = {
  ne110: {
    file: 'ne110.geojson',
    url: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson',
  },
  ne50: {
    file: 'ne50.geojson',
    url: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson',
  },
  ne10: {
    file: 'geo-countries.geojson',
    url: 'https://raw.githubusercontent.com/datasets/geo-countries/main/data/countries.geojson',
  },
  datav: {
    file: 'datav100000.json',
    url: 'https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json',
  },
};

async function loadSource({ file, url }) {
  if (cacheDir && existsSync(join(cacheDir, file))) {
    return JSON.parse(await readFile(join(cacheDir, file), 'utf8'));
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`fetch ${url}: HTTP ${res.status}`);
  return res.json();
}

/* ---------- geometry helpers ---------- */

/** Outer rings of a Polygon/MultiPolygon as [lng, lat][] lists. */
function outerRings(geometry) {
  if (!geometry) return [];
  const polys =
    geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
  return polys.map((poly) => poly[0]).filter((ring) => ring && ring.length >= 4);
}

/**
 * Unwrap longitudes so consecutive points never jump across the
 * antimeridian, and scale lng by cos(mean lat) so Douglas–Peucker
 * tolerance is roughly isotropic. Returns { pts, cosLat } in scaled
 * space; invert with unscale().
 */
function scaleRing(ring) {
  let meanLat = 0;
  for (const [, lat] of ring) meanLat += lat;
  meanLat /= ring.length;
  const cosLat = Math.max(0.2, Math.cos((meanLat * Math.PI) / 180));
  const pts = [];
  let prevLng = ring[0][0];
  let offset = 0;
  for (const [lng, lat] of ring) {
    let x = lng + offset;
    if (x - prevLng > 180) { offset -= 360; x -= 360; }
    else if (x - prevLng < -180) { offset += 360; x += 360; }
    prevLng = x;
    pts.push([x * cosLat, lat]);
  }
  // Drop explicit closing duplicate; rings are stored unclosed.
  if (pts.length > 1) {
    const [fx, fy] = pts[0];
    const [lx, ly] = pts[pts.length - 1];
    if (Math.abs(fx - lx) < 1e-9 && Math.abs(fy - ly) < 1e-9) pts.pop();
  }
  return { pts, cosLat };
}

function ringArea(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum / 2);
}

/** Iterative Douglas–Peucker on a closed ring (scaled coords). */
function simplifyClosed(pts, tol) {
  if (pts.length <= 4) return pts;
  // Anchor at the point farthest from pts[0] so the ring is split into
  // two open chains that both keep their endpoints.
  let anchor = 0;
  let best = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2;
    if (d > best) { best = d; anchor = i; }
  }
  const keep = new Uint8Array(pts.length);
  const chain = (from, to) => {
    // indices walking forward (wrapping) from `from` to `to` inclusive
    const idx = [];
    for (let i = from; ; i = (i + 1) % pts.length) {
      idx.push(i);
      if (i === to) break;
    }
    keep[idx[0]] = 1;
    keep[idx[idx.length - 1]] = 1;
    const stack = [[0, idx.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      if (b - a < 2) continue;
      const [ax, ay] = pts[idx[a]];
      const [bx, by] = pts[idx[b]];
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy) || 1e-12;
      let far = -1;
      let farDist = tol;
      for (let k = a + 1; k < b; k++) {
        const [px, py] = pts[idx[k]];
        const dist = Math.abs(dy * px - dx * py + bx * ay - by * ax) / len;
        if (dist > farDist) { farDist = dist; far = k; }
      }
      if (far >= 0) {
        keep[idx[far]] = 1;
        stack.push([a, far], [far, b]);
      }
    }
  };
  chain(0, anchor);
  chain(anchor, 0);
  return pts.filter((_, i) => keep[i]);
}

const wrapLng = (lng) => ((lng + 540) % 360) - 180;

/**
 * Simplify one place's rings to flat rounded coordinate arrays.
 * tol: DP tolerance in degrees; maxPoints/maxRings: caps.
 */
function buildRings(geometry, { tol, decimals, maxPoints, maxRings, nearMain = false }) {
  let scaled = outerRings(geometry)
    .map((ring) => {
      const { pts, cosLat } = scaleRing(ring);
      return { pts, cosLat, area: ringArea(pts) };
    })
    .filter((r) => r.pts.length >= 3)
    .sort((a, b) => b.area - a.area);
  if (!scaled.length) return null;
  if (nearMain) {
    // Provinces: DataV appends far-flung South China Sea island-group
    // rings to Hainan (and Diaoyu to Taiwan). Keep only rings whose
    // centroid lies near the main landmass so the glow frames the
    // province itself. (Countries keep distant islands: FR/US/NO...)
    const main = scaled[0];
    const lngs = main.pts.map(([x]) => x / main.cosLat);
    const lats = main.pts.map(([, y]) => y);
    const [minLng, maxLng] = [Math.min(...lngs), Math.max(...lngs)];
    const [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
    const padLng = (maxLng - minLng) / 2;
    const padLat = (maxLat - minLat) / 2;
    scaled = scaled.filter((r, i) => {
      if (i === 0) return true;
      const cx = r.pts.reduce((s, [x]) => s + x / r.cosLat, 0) / r.pts.length;
      const cy = r.pts.reduce((s, [, y]) => s + y, 0) / r.pts.length;
      return (
        cx >= minLng - padLng && cx <= maxLng + padLng &&
        cy >= minLat - padLat && cy <= maxLat + padLat
      );
    });
  }
  const largest = scaled[0].area;
  const kept = scaled
    .filter((r, i) => i < 6 || r.area >= largest * 0.0015)
    .slice(0, maxRings);
  // Never simplify a small place into a blob: cap tolerance relative
  // to the main ring's span.
  const mainXs = kept[0].pts.map(([x]) => x);
  const mainYs = kept[0].pts.map(([, y]) => y);
  const mainSpan = Math.max(
    Math.max(...mainXs) - Math.min(...mainXs),
    Math.max(...mainYs) - Math.min(...mainYs),
  );
  tol = Math.max(0.0003, Math.min(tol, mainSpan / 28));

  const factor = 10 ** decimals;
  const round = (v) => Math.round(v * factor) / factor;

  let currentTol = tol;
  for (let attempt = 0; attempt < 12; attempt++) {
    const rings = [];
    let total = 0;
    for (const [ringIndex, { pts, cosLat }] of kept.entries()) {
      const simplified = simplifyClosed(pts, currentTol);
      const flat = [];
      let prevKey = null;
      for (const [x, y] of simplified) {
        const lng = round(wrapLng(x / cosLat));
        const lat = round(Math.max(-90, Math.min(90, y)));
        const key = `${lng},${lat}`;
        if (key === prevKey) continue;
        prevKey = key;
        flat.push(lng, lat);
      }
      // Remove closing duplicate introduced by rounding.
      if (
        flat.length >= 8 &&
        flat[0] === flat[flat.length - 2] &&
        flat[1] === flat[flat.length - 1]
      ) {
        flat.length -= 2;
      }
      // Keep 3-point rings only for the main landmass (e.g. GI);
      // elsewhere they are degenerate slivers from the source data.
      if (flat.length >= 8 || (flat.length === 6 && ringIndex === 0)) {
        rings.push(flat);
        total += flat.length / 2;
      }
    }
    if (!rings.length) return null;
    if (total <= maxPoints) {
      // Too coarse for a place that had real detail: refine once.
      const mainPts = rings[0].length / 2;
      if (mainPts < 12 && kept[0].pts.length >= 14 && attempt < 3) {
        currentTol /= 2.2;
        continue;
      }
      return rings;
    }
    currentTol *= 1.6;
  }
  return null;
}

/* ---------- per-kind parameters ---------- */

function countryParams(area) {
  const tol =
    area >= 2e6 ? 0.09 :
    area >= 7e5 ? 0.06 :
    area >= 2e5 ? 0.045 :
    area >= 6e4 ? 0.03 :
    area >= 1.5e4 ? 0.02 :
    area >= 3e3 ? 0.012 :
    area >= 500 ? 0.007 : 0.0035;
  return { tol, decimals: area < 25000 ? 3 : 2, maxPoints: 850, maxRings: 28 };
}

function provinceParams(area) {
  const tol =
    area >= 8e5 ? 0.035 :
    area >= 3e5 ? 0.025 :
    area >= 1.2e5 ? 0.018 :
    area >= 5e4 ? 0.013 :
    area >= 1.5e4 ? 0.008 :
    area >= 3e3 ? 0.005 : 0.003;
  return { tol, decimals: area < 60000 ? 3 : 2, maxPoints: 650, maxRings: 16, nearMain: true };
}

/* ---------- assemble ---------- */

const places = JSON.parse(
  await readFile(join(root, 'src/data/geo-places.json'), 'utf8'),
).places;
const countries = places.filter((p) => p.kind === 'country');
const provinces = places.filter((p) => p.kind === 'province');

const [ne110, ne50, ne10, datav] = await Promise.all([
  loadSource(SOURCES.ne110),
  loadSource(SOURCES.ne50),
  loadSource(SOURCES.ne10),
  loadSource(SOURCES.datav),
]);

/** ISO2 -> geometry, first feature wins (AU appears 3x in NE50). */
function indexByIso(collection, isoOf) {
  const map = new Map();
  for (const feature of collection.features) {
    const iso = isoOf(feature.properties);
    if (iso && iso !== '-99' && !map.has(iso)) map.set(iso, feature.geometry);
  }
  return map;
}
const neIso = (p) => (p.ISO_A2 && p.ISO_A2 !== '-99' ? p.ISO_A2 : p.ISO_A2_EH);
const byIso110 = indexByIso(ne110, neIso);
const byIso50 = indexByIso(ne50, neIso);
const byIso10 = indexByIso(ne10, (p) => p['ISO3166-1-Alpha-2']);
// Taiwan is CN-TW in Natural Earth; geo-places carries it as province
// CN-台 (from DataV), so no country entry is emitted for it.

const provinceByZh = new Map(provinces.map((p) => [p.zh, p]));
const provinceGeometry = new Map();
for (const feature of datav.features) {
  const place = provinceByZh.get(feature.properties?.name);
  if (place) provinceGeometry.set(place.id, feature.geometry);
}

const boundaries = {};
const missing = [];
const provenance = { ne110: 0, ne50: 0, ne10: 0, datav: 0 };

for (const place of places) {
  let geometry;
  let params;
  let source;
  if (place.kind === 'province') {
    geometry = provinceGeometry.get(place.id);
    params = provinceParams(place.area);
    source = 'datav';
  } else {
    // 50m first: 110m silhouettes are too coarse to read as a
    // country's real outline in the boundary-glow animation
    // (Japan fuses Kyushu/Honshu); 50m still fits the size budget.
    if (byIso50.has(place.id)) { geometry = byIso50.get(place.id); source = 'ne50'; }
    else if (byIso110.has(place.id)) { geometry = byIso110.get(place.id); source = 'ne110'; }
    else if (byIso10.has(place.id)) { geometry = byIso10.get(place.id); source = 'ne10'; }
    params = countryParams(place.area);
  }
  const rings = geometry ? buildRings(geometry, params) : null;
  if (rings) {
    boundaries[place.id] = rings;
    provenance[source]++;
  } else {
    missing.push(place.id);
  }
}

const output = {
  source:
    'Natural Earth 50m admin-0 countries (public domain), 110m/10m fallback; ' +
    'Aliyun DataV province boundaries for CN provinces. Simplified (Douglas-Peucker, area-scaled), outer rings only.',
  format:
    'boundaries[placeId] = array of rings; each ring is flat [lng,lat,...], unclosed (wrap last->first), ' +
    'lng in [-180,180] (interpolate segments the short way across the antimeridian). ' +
    'Ids match geo-places.json. Missing id = no boundary data, degrade to halo.',
  boundaries,
};

const outPath = join(root, 'src/data/geo-boundaries.json');
await mkdir(dirname(outPath), { recursive: true });
const json = JSON.stringify(output);
await writeFile(outPath, json + '\n');

/* ---------- report ---------- */

const stats = (id) => {
  const rings = boundaries[id];
  if (!rings) return `${id}: MISSING`;
  let pts = 0;
  let minLng = 180, minLat = 90, maxLng = -180, maxLat = -90;
  for (const ring of rings) {
    pts += ring.length / 2;
    for (let i = 0; i < ring.length; i += 2) {
      minLng = Math.min(minLng, ring[i]); maxLng = Math.max(maxLng, ring[i]);
      minLat = Math.min(minLat, ring[i + 1]); maxLat = Math.max(maxLat, ring[i + 1]);
    }
  }
  const bbox = [minLng, minLat, maxLng, maxLat].map((v) => v.toFixed(2)).join(',');
  return `${id}: ${rings.length} ring(s), ${pts} pts, bbox [${bbox}]`;
};

const coveredCountries = countries.filter((p) => boundaries[p.id]).length;
const coveredProvinces = provinces.filter((p) => boundaries[p.id]).length;
const totalPoints = Object.values(boundaries)
  .flat()
  .reduce((sum, ring) => sum + ring.length / 2, 0);
console.log(`countries: ${coveredCountries}/${countries.length} (110m ${provenance.ne110}, 50m ${provenance.ne50}, 10m ${provenance.ne10})`);
console.log(`provinces: ${coveredProvinces}/${provinces.length} (DataV ${provenance.datav})`);
console.log(`missing: ${missing.join(' ') || 'none'}`);
console.log(`total points: ${totalPoints}`);
console.log(`size: ${(json.length / 1024).toFixed(1)} KiB raw, ${(gzipSync(json).length / 1024).toFixed(1)} KiB gzip`);
for (const id of ['CN', 'JP', 'CN-鲁', 'SG', 'CN-琼', 'CN-台', 'RU', 'AQ', 'US', 'FR']) {
  console.log(stats(id));
}
