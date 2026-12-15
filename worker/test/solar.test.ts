import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeLongitude,
  solarElevationDeg,
  solarZenithDeg,
  subsolarPoint,
} from '../../src/lib/solar.ts';

test('subsolar latitude is the declination at solstices and equinoxes', () => {
  // June solstice: Sun over the Tropic of Cancer.
  const june = subsolarPoint(new Date('2026-06-21T12:00:00Z'));
  assert.ok(Math.abs(june.lat - 23.44) < 0.15, `june lat ${june.lat}`);
  // December solstice: Sun over the Tropic of Capricorn.
  const december = subsolarPoint(new Date('2026-12-21T12:00:00Z'));
  assert.ok(Math.abs(december.lat + 23.44) < 0.15, `dec lat ${december.lat}`);
  // March equinox (2026-03-20 ~14:46 UTC): declination crosses zero.
  const equinox = subsolarPoint(new Date('2026-03-20T14:46:00Z'));
  assert.ok(Math.abs(equinox.lat) < 0.1, `equinox lat ${equinox.lat}`);
  // Declination never escapes the tropics, any day of the year.
  for (let day = 0; day < 365; day += 7) {
    const date = new Date(Date.UTC(2026, 0, 1 + day, 12));
    const { lat } = subsolarPoint(date);
    assert.ok(Math.abs(lat) <= 23.45, `day ${day} lat ${lat}`);
  }
});

test('subsolar longitude tracks UTC noon and the equation of time', () => {
  // Near a solstice the equation of time is small, so at 12:00 UTC
  // the Sun stands almost over the prime meridian.
  for (const iso of ['2026-06-21T12:00:00Z', '2026-12-21T12:00:00Z']) {
    const { lng } = subsolarPoint(new Date(iso));
    assert.ok(Math.abs(lng) < 1.5, `${iso} lng ${lng}`);
  }
  // Early November the equation of time peaks near +16 minutes:
  // solar noon comes before 12:00 UTC, so by noon the subsolar
  // point has already moved ~4° west.
  const november = subsolarPoint(new Date('2026-11-03T12:00:00Z'));
  assert.ok(november.lng < -3 && november.lng > -5, `nov lng ${november.lng}`);
  // Mid-February it bottoms near -14 minutes: subsolar point still
  // ~3.5° east of Greenwich at 12:00 UTC.
  const february = subsolarPoint(new Date('2026-02-11T12:00:00Z'));
  assert.ok(
    february.lng > 2.5 && february.lng < 4.5,
    `feb lng ${february.lng}`,
  );
  // It sweeps westward at 15°/hour (allowing the slow declination /
  // equation-of-time drift on top).
  const start = subsolarPoint(new Date('2026-06-21T08:00:00Z')).lng;
  const later = subsolarPoint(new Date('2026-06-21T11:00:00Z')).lng;
  assert.ok(Math.abs(start - later - 45) < 0.2, `${start} -> ${later}`);
  // And it is always normalized to [-180, 180).
  for (let hour = 0; hour < 24 * 30; hour += 5) {
    const { lng } = subsolarPoint(new Date(Date.UTC(2026, 5, 1, hour)));
    assert.ok(lng >= -180 && lng < 180, `hour ${hour} lng ${lng}`);
  }
});

test('solar elevation: noon high, midnight below the horizon', () => {
  // Beijing (116.4°E, 39.9°N) on the June solstice: ~73° at local
  // apparent noon (04:00 UTC), deep night twelve hours later.
  const noon = solarElevationDeg(116.4, 39.9, new Date('2026-06-21T04:00:00Z'));
  assert.ok(noon > 65 && noon < 80, `beijing noon ${noon}`);
  const midnight = solarElevationDeg(
    116.4,
    39.9,
    new Date('2026-06-21T16:00:00Z'),
  );
  assert.ok(midnight < -15, `beijing midnight ${midnight}`);
  // London winter noon stays low but positive; summer noon is high.
  const londonWinter = solarElevationDeg(
    -0.13,
    51.51,
    new Date('2026-12-21T12:00:00Z'),
  );
  assert.ok(
    londonWinter > 10 && londonWinter < 20,
    `london winter ${londonWinter}`,
  );
  const londonSummer = solarElevationDeg(
    -0.13,
    51.51,
    new Date('2026-06-21T12:00:00Z'),
  );
  assert.ok(
    londonSummer > 55 && londonSummer < 68,
    `london summer ${londonSummer}`,
  );
  // Southern hemisphere seasons are reversed: Sydney's December noon
  // is far higher than its June noon.
  const sydneyDec = solarElevationDeg(
    151.21,
    -33.87,
    new Date('2026-12-21T02:00:00Z'),
  );
  const sydneyJun = solarElevationDeg(
    151.21,
    -33.87,
    new Date('2026-06-21T02:00:00Z'),
  );
  assert.ok(sydneyDec > 70, `sydney dec ${sydneyDec}`);
  assert.ok(sydneyJun > 25 && sydneyJun < 40, `sydney jun ${sydneyJun}`);
});

test('elevation is 90° at the subsolar point and -90° at its antipode', () => {
  const date = new Date('2026-09-23T06:30:00Z');
  const sun = subsolarPoint(date);
  assert.ok(Math.abs(solarElevationDeg(sun.lng, sun.lat, sun) - 90) < 1e-6);
  const antipodeLng = normalizeLongitude(sun.lng + 180);
  assert.ok(
    Math.abs(solarElevationDeg(antipodeLng, -sun.lat, sun) + 90) < 1e-6,
  );
  // Date and precomputed-subsolar forms agree; zenith complements.
  const byDate = solarElevationDeg(112, 26, date);
  assert.equal(byDate, solarElevationDeg(112, 26, sun));
  assert.equal(solarZenithDeg(112, 26, sun), 90 - byDate);
  // Polar day / polar night: the north pole sees the Sun all June
  // day and not at all in December.
  for (const hour of [0, 6, 12, 18]) {
    assert.ok(
      solarElevationDeg(0, 90, new Date(Date.UTC(2026, 5, 21, hour))) > 20,
    );
    assert.ok(
      solarElevationDeg(0, 90, new Date(Date.UTC(2026, 11, 21, hour))) < -20,
    );
  }
});

test('normalizeLongitude wraps into [-180, 180)', () => {
  assert.equal(normalizeLongitude(0), 0);
  assert.equal(normalizeLongitude(180), -180);
  assert.equal(normalizeLongitude(190), -170);
  assert.equal(normalizeLongitude(-190), 170);
  assert.equal(normalizeLongitude(540), -180);
  assert.ok(Math.abs(normalizeLongitude(-359.54) - 0.46) < 1e-9);
});
