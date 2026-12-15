/**
 * Solar position for the guest globe's real day/night layer.
 *
 * Standard low-precision astronomical approximation (the NOAA / Meeus
 * simplified series): mean longitude and anomaly of the Sun, ecliptic
 * longitude with the two largest periodic terms, obliquity, then
 * declination and right ascension; the subsolar longitude is the
 * right ascension minus Greenwich mean sidereal time. That puts the
 * subsolar point well within ~0.5° of the true position (typically
 * a few hundredths of a degree) for dates within a few decades of
 * J2000 — far tighter than a soft terminator on a globe needs, and
 * cheap enough to recompute every minute.
 *
 * All angles are degrees. Longitudes are east-positive and
 * normalized to [-180, 180); latitudes are north-positive.
 */

export interface SubsolarPoint {
  /** Longitude where the Sun is at zenith, [-180, 180). */
  lng: number;
  /** Solar declination: latitude where the Sun is at zenith. */
  lat: number;
}

const DEG = Math.PI / 180;

/** Normalize a longitude to [-180, 180). */
export function normalizeLongitude(lng: number): number {
  return (((lng % 360) + 540) % 360) - 180;
}

/**
 * The point on Earth where the Sun is directly overhead at `date`.
 * Its latitude is the solar declination (about +23.44° at the June
 * solstice, -23.44° at the December solstice, ~0° at the equinoxes);
 * its longitude sweeps westward at 15°/hour, crossing ~0° near
 * 12:00 UTC (offset by the equation of time, up to ~±4°).
 */
export function subsolarPoint(date: Date): SubsolarPoint {
  // Julian date and days since J2000.0 (2000-01-01 12:00 TT ≈ UTC
  // here; the ~1 minute TT−UTC offset moves the result by ~0.25° of
  // longitude at most, inside the stated precision).
  const julianDate = date.getTime() / 86_400_000 + 2_440_587.5;
  const n = julianDate - 2_451_545.0;

  // Mean longitude and mean anomaly of the Sun.
  const meanLongitude = 280.46 + 0.9856474 * n;
  const meanAnomaly = (357.528 + 0.9856003 * n) * DEG;

  // Ecliptic longitude, with the equation-of-center terms.
  const eclipticLongitude =
    (meanLongitude +
      1.915 * Math.sin(meanAnomaly) +
      0.02 * Math.sin(2 * meanAnomaly)) *
    DEG;

  // Obliquity of the ecliptic.
  const obliquity = (23.439 - 0.0000004 * n) * DEG;

  // Declination and right ascension.
  const declination = Math.asin(
    Math.sin(obliquity) * Math.sin(eclipticLongitude),
  );
  const rightAscension = Math.atan2(
    Math.cos(obliquity) * Math.sin(eclipticLongitude),
    Math.cos(eclipticLongitude),
  );

  // Greenwich mean sidereal time, degrees. The subsolar longitude is
  // where the local hour angle is zero: lng = RA − GMST.
  const gmst = 280.46061837 + 360.98564736629 * n;
  return {
    lng: normalizeLongitude(rightAscension / DEG - gmst),
    lat: declination / DEG,
  };
}

/**
 * Solar elevation angle at a place, in degrees: +90° with the Sun at
 * zenith, 0° at sunrise/sunset, negative below the horizon (-6° ends
 * civil twilight, -12° nautical, -18° astronomical). Accepts either a
 * Date (subsolar point computed on the spot) or a precomputed
 * subsolar point, so a whole frame of pixels shares one computation.
 *
 * Geometrically this is 90° minus the great-circle angle between the
 * place and the subsolar point, computed via the spherical law of
 * cosines in its hour-angle form.
 */
export function solarElevationDeg(
  lng: number,
  lat: number,
  dateOrSubsolar: Date | SubsolarPoint,
): number {
  const sun =
    dateOrSubsolar instanceof Date
      ? subsolarPoint(dateOrSubsolar)
      : dateOrSubsolar;
  const latRad = lat * DEG;
  const declRad = sun.lat * DEG;
  // Local hour angle: zero at local solar noon.
  const hourAngle = (lng - sun.lng) * DEG;
  const sinElevation =
    Math.sin(latRad) * Math.sin(declRad) +
    Math.cos(latRad) * Math.cos(declRad) * Math.cos(hourAngle);
  return Math.asin(Math.min(1, Math.max(-1, sinElevation))) / DEG;
}

/** Solar zenith angle in degrees: 0° overhead, 90° at the horizon. */
export function solarZenithDeg(
  lng: number,
  lat: number,
  dateOrSubsolar: Date | SubsolarPoint,
): number {
  return 90 - solarElevationDeg(lng, lat, dateOrSubsolar);
}
