import test from 'node:test';
import assert from 'node:assert/strict';
import {
  centralAngleDegrees,
  globeDiscRadiusPx,
  horizonAngleDegrees,
  markerVisibility,
} from '../../src/lib/travel-earth-visibility.ts';

test('horizon angle matches MapLibre globe camera geometry', () => {
  // Desktop first paint: zoom 1.55, 900px tall, centered on lat 26.
  // The visible cap is ~80.5°, far inside the old fixed 97° cutoff
  // that let markers float on the space background.
  const desktop = horizonAngleDegrees({
    zoom: 1.55,
    height: 900,
    centerLat: 26,
  });
  assert.ok(Math.abs(desktop - 80.54) < 0.05, `desktop horizon ${desktop}`);
  // Phone first paint: zoom 1.05, 844px tall.
  const phone = horizonAngleDegrees({ zoom: 1.05, height: 844, centerLat: 26 });
  assert.ok(Math.abs(phone - 82.58) < 0.05, `phone horizon ${phone}`);
  // Clicked-in view: zoom 4.5 shrinks the visible cap to ~52.9°.
  const zoomed = horizonAngleDegrees({ zoom: 4.5, height: 900, centerLat: 26 });
  assert.ok(Math.abs(zoomed - 52.91) < 0.05, `zoomed horizon ${zoomed}`);
});

test('horizon shrinks monotonically as zoom increases', () => {
  let previous = Infinity;
  for (const zoom of [0.9, 1.55, 2.6, 4.5, 8, 12.5]) {
    const horizon = horizonAngleDegrees({ zoom, height: 900, centerLat: 26 });
    assert.ok(horizon > 0 && horizon < previous, `zoom ${zoom}: ${horizon}`);
    previous = horizon;
  }
});

test('markers past the horizon are occluded, not merely faded', () => {
  const horizon = horizonAngleDegrees({
    zoom: 1.55,
    height: 900,
    centerLat: 26,
  });
  // Inside the disc: present. In the fade band: partial. At/past the
  // horizon — including the 90°–97° range the old logic showed —
  // fully occluded.
  assert.deepEqual(markerVisibility(30, horizon), { occluded: false, fade: 1 });
  const limb = markerVisibility(horizon - 3, horizon);
  assert.equal(limb.occluded, false);
  assert.ok(limb.fade > 0 && limb.fade < 1);
  for (const angle of [horizon - 0.3, horizon, 90, 97, 180]) {
    assert.deepEqual(markerVisibility(angle, horizon), {
      occluded: true,
      fade: 0,
    });
  }
});

test('central angle is a true great-circle angle', () => {
  assert.ok(Math.abs(centralAngleDegrees(112, 26, 112, 26)) < 1e-9);
  assert.ok(Math.abs(centralAngleDegrees(112, 26, -68, -26) - 180) < 1e-6);
  // Tokyo seen from the initial center sits well inside the disc.
  const tokyo = centralAngleDegrees(139.69, 35.69, 112, 26);
  assert.ok(tokyo > 25 && tokyo < 30, `tokyo angle ${tokyo}`);
});

test('globe disc radius matches the projected silhouette', () => {
  // Same cameras as the horizon test: the sunlight/atmosphere disc
  // must end exactly where marker occlusion begins.
  const desktop = globeDiscRadiusPx({ zoom: 1.55, height: 900, centerLat: 26 });
  assert.ok(Math.abs(desktop - 224.91) < 0.05, `desktop disc ${desktop}`);
  const phone = globeDiscRadiusPx({ zoom: 1.05, height: 844, centerLat: 26 });
  assert.ok(Math.abs(phone - 164.86) < 0.05, `phone disc ${phone}`);
  // Zooming in grows the disc past the viewport (shading fades out
  // long before region zoom); invalid cameras yield no disc.
  assert.ok(globeDiscRadiusPx({ zoom: 4.5, height: 900, centerLat: 26 }) > 900);
  assert.equal(globeDiscRadiusPx({ zoom: 1.55, height: 0, centerLat: 26 }), 0);
  let previous = 0;
  for (const zoom of [0.9, 1.55, 2.6, 4.5, 8]) {
    const radius = globeDiscRadiusPx({ zoom, height: 900, centerLat: 26 });
    assert.ok(radius > previous, `zoom ${zoom}: ${radius}`);
    previous = radius;
  }
});
