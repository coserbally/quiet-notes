import type * as maplibregl from 'maplibre-gl';
import {
  solarElevationDeg,
  subsolarPoint,
  type SubsolarPoint,
} from '../lib/solar';
import {
  centralAngleDegrees,
  globeDiscRadiusPx,
  horizonAngleDegrees,
} from '../lib/travel-earth-visibility';

/**
 * Real day/night for the guest globe, driven by geography rather
 * than screen space: every sample of a low-resolution overlay canvas
 * is unprojected back to lng/lat, its solar elevation computed from
 * the actual subsolar point (src/lib/solar.ts), and shaded as night
 * veil, twilight warmth, and — on the deep-night side — city lights.
 * Rotating the planet therefore moves the terminator across the
 * surface exactly as it should; the overlay only ever repaints.
 *
 * The canvas is inserted into the map's canvas container directly
 * after the map canvas, so DOM markers (appended later) always paint
 * above the night. It is pointer-transparent and styled inline; the
 * atmosphere glow stays with the cosmos shade disc above it.
 *
 * Performance: the overlay renders at a fraction of CSS resolution
 * (CSS upscaling softens it, which suits a terminator), solar
 * elevation is sampled on a coarse grid and bilinearly interpolated,
 * only the globe disc's bounding box is touched, repaints are
 * rAF-coalesced on map move/resize, the sun is recomputed every
 * minute, and the sample step adapts if a frame runs long. Night
 * strength eases off past region zoom so detail is never veiled,
 * and painting stops entirely at high zoom.
 */

export interface DayNightOptions {
  /** Clock source, injectable for previews/tests. Default: real time. */
  now?: () => Date;
  /** How often the sun position is recomputed. Default 60s; 0 disables. */
  updateIntervalMs?: number;
  /** Peak opacity of the deep-night veil, 0..1. Default 0.84. */
  maxNightAlpha?: number;
  /** Draw city lights on the night side. Default true. */
  cityLights?: boolean;
}

export interface DayNightHandle {
  destroy: () => void;
  /** Recompute the sun position and repaint immediately. */
  refresh: () => void;
}

/**
 * City-light points: "lng,lat,weight" triples, weight 1..5 by metro
 * population tier (5 = megacity). A hand-trimmed subset in the
 * spirit of Natural Earth 1:10m populated places (public domain,
 * naturalearthdata.com): major metros plus regionally significant
 * towns, so sparse regions still show their isolated lights.
 * Coordinates are rounded to ~0.01–0.1° — a few screen pixels at
 * globe zoom — and names are dropped; the whole table is ~10KB of
 * source, a few KB gzipped. Each core point also seeds a small
 * deterministic scatter of satellite points at runtime, mimicking
 * metro sprawl and neighbouring towns.
 */
const CITY_LIGHTS: string[] = [
  // China, Hong Kong, Taiwan
  '116.40,39.90,5 121.47,31.23,5 113.26,23.13,5 114.06,22.55,5 104.07,30.67,5 106.55,29.56,5 117.20,39.13,4 114.30,30.59,4 108.94,34.34,4 120.21,30.25,4 118.80,32.06,4 120.58,31.30,4 113.63,34.75,4 112.94,28.23,4 113.75,23.02,4 113.12,23.02,4 123.43,41.80,4 120.38,36.07,4 117.12,36.65,4 126.53,45.80,4 102.83,24.88,4 114.17,22.32,4 121.56,25.03,4',
  '121.61,38.91,3 125.32,43.89,3 114.51,38.04,3 112.55,37.87,3 117.28,31.86,3 119.30,26.08,3 118.09,24.48,3 115.86,28.68,3 106.63,26.65,3 108.37,22.82,3 103.83,36.06,3 87.62,43.83,3 120.30,31.57,3 121.55,29.87,3 118.18,39.63,3 117.20,34.20,3 120.70,27.99,3 120.68,24.14,3 120.31,22.62,3',
  '115.46,38.87,2 114.54,36.61,2 112.45,34.62,2 120.86,31.98,2 119.97,31.78,2 118.68,24.87,2 113.39,22.52,2 114.42,23.11,2 116.68,23.35,2 113.58,22.27,2 110.32,20.03,2 111.75,40.84,2 109.84,40.66,2 106.23,38.49,2 101.78,36.62,2 113.30,40.08,2 121.45,37.46,2 119.16,36.71,2 118.36,35.10,2 118.05,36.81,2 116.59,35.41,2 115.48,35.23,2 113.93,35.30,2 112.53,32.99,2 112.12,32.01,2 111.29,30.69,2 113.13,29.37,2 112.57,26.90,2 114.93,25.83,2 116.00,29.71,2 118.43,31.35,2 119.41,32.39,2 119.93,32.46,2 120.16,33.35,2 119.22,34.60,2 119.02,33.61,2 120.76,30.75,2 120.58,30.03,2 119.65,29.08,2 121.42,28.66,2 104.68,31.47,2 104.64,28.75,2 106.11,30.84,2 106.93,27.73,2 110.29,25.27,2 109.43,24.33,2 110.36,21.27,2 110.93,21.66,2 113.08,22.58,2 117.65,24.51,2 126.55,43.84,2 125.10,46.59,2 123.92,47.35,2 122.99,41.11,2 120.21,23.00,2 121.30,24.99,2',
  '109.51,18.25,1 91.14,29.65,1 75.99,39.47,1 86.57,41.73,1 80.26,41.17,1 94.91,36.41,1 119.60,39.94,1 117.94,28.45,1 117.06,30.53,1 119.43,32.20,1 104.40,31.13,1 103.77,29.55,1 105.44,28.87,1 107.47,31.21,1 104.83,26.59,1 103.80,25.49,1 100.27,25.61,1 109.12,21.48,1 111.98,21.86,1 112.47,23.05,1 113.60,24.81,1 116.12,24.29,1 116.37,23.55,1 119.01,25.43,1 120.55,26.67,1 117.02,25.08,1 117.64,26.26,1 129.63,44.55,1 130.32,46.80,1 123.96,41.88,1 123.77,41.29,1 121.13,41.10,1 122.24,40.67,1 122.07,41.12,1 113.54,22.20,1 120.97,24.80,1',
  // Japan and Korea
  '139.69,35.69,5 135.50,34.69,5 126.98,37.57,5 136.91,35.18,4 139.64,35.44,4 129.08,35.18,4 135.77,35.01,3 135.20,34.69,3 130.40,33.59,3 141.35,43.06,3 139.70,35.53,3 139.65,35.86,3 126.71,37.46,3 128.60,35.87,3 140.87,38.27,2 132.46,34.39,2 130.87,33.88,2 140.12,35.61,2 127.38,36.35,2 126.85,35.16,2 129.31,35.54,2 127.03,37.26,2 125.75,39.03,2 138.38,34.98,1 133.92,34.66,1 130.56,31.59,1 139.04,37.92,1 136.66,36.56,1 129.87,32.75,1 130.71,32.80,1 126.53,33.50,1',
  // Southeast Asia
  '100.50,13.76,5 106.85,-6.21,5 120.98,14.60,5 106.66,10.76,5 112.75,-7.25,4 107.61,-6.91,4 105.85,21.03,4 101.69,3.14,4 103.85,1.29,4 96.17,16.84,4 98.67,3.59,3 110.42,-6.97,3 123.90,10.32,3 104.92,11.56,3 106.63,-6.18,3 106.99,-6.24,3 119.43,-5.15,2 104.76,-2.99,2 115.22,-8.67,2 125.61,7.07,2 108.22,16.05,2 106.68,20.86,2 100.33,5.41,2 103.74,1.49,2 96.08,21.98,2 114.59,-3.32,2 109.34,0.03,2 100.35,-0.95,2 101.45,0.51,2 110.37,-7.80,2 112.63,-7.98,2 110.83,-7.57,2 106.79,-6.60,2 106.79,-6.40,2 104.03,1.13,2 105.78,10.03,2 98.98,18.79,2',
  '102.63,17.97,1 114.94,4.89,1 116.83,-1.24,1 124.84,1.47,1 123.61,-10.17,1 140.70,-2.55,1 128.19,-3.70,1 95.32,5.55,1 103.61,-1.61,1 102.27,-3.79,1 122.56,10.72,1 123.95,10.68,1 124.64,8.45,1 122.08,6.91,1 120.60,16.41,1 120.59,15.15,1 106.82,10.95,1 107.59,16.46,1 109.20,12.24,1 107.07,10.35,1 102.83,16.43,1 102.10,14.97,1 100.47,7.01,1 98.39,7.88,1 100.88,12.92,1 101.09,4.60,1 110.36,1.55,1 116.07,5.98,1 102.25,2.19,1 103.33,3.81,1 96.07,19.76,1 97.63,16.49,1 103.86,13.36,1 103.20,13.10,1 102.14,19.88,1 104.78,16.56,1',
  // South Asia
  '77.21,28.61,5 72.88,19.08,5 88.36,22.57,5 80.27,13.08,5 77.59,12.97,5 78.49,17.39,5 67.00,24.86,5 74.34,31.55,5 90.41,23.81,5 72.57,23.02,4 73.86,18.52,4 72.83,21.17,4 75.79,26.91,4 80.95,26.85,4 80.33,26.45,3 79.09,21.15,3 75.86,22.72,3 77.41,23.26,3 85.14,25.59,3 73.14,31.45,3 73.04,33.60,3 91.81,22.36,3 85.32,27.71,3 79.86,6.93,3 69.21,34.53,3',
  '73.18,22.31,2 75.86,30.90,2 78.01,27.18,2 73.79,19.99,2 70.80,22.30,2 77.71,28.98,2 82.97,25.32,2 74.80,34.08,2 74.87,31.63,2 81.85,25.44,2 85.31,23.34,2 76.96,11.02,2 78.12,9.93,2 76.27,9.93,2 76.94,8.52,2 83.22,17.69,2 80.65,16.51,2 91.74,26.14,2 85.82,20.30,2 81.63,21.25,2 79.99,23.18,2 78.18,26.22,2 73.02,26.24,2 76.78,30.73,2 73.14,33.73,2 71.52,30.16,2 71.58,34.01,2 89.54,22.85,2 68.37,25.38,2 74.19,32.16,2 86.20,22.80,2 86.43,23.80,2',
  '75.86,25.21,1 78.03,30.32,1 73.83,15.49,1 67.01,30.18,1 76.64,12.30,1 75.12,15.36,1 74.86,12.91,1 78.70,10.79,1 78.15,11.66,1 79.59,17.97,1 80.44,16.31,1 79.99,14.44,1 81.78,17.00,1 88.43,26.73,1 87.31,23.52,1 86.98,23.69,1 86.15,23.67,1 85.88,20.46,1 84.79,19.31,1 83.97,21.47,1 82.14,22.08,1 81.38,21.21,1 75.78,23.18,1 74.64,26.45,1 73.31,28.02,1 73.71,24.59,1 78.09,27.88,1 79.43,28.37,1 78.77,28.84,1 83.37,26.76,1 85.36,26.12,1 85.00,24.79,1 85.90,26.15,1 91.88,25.58,1 93.94,24.82,1 91.29,23.83,1 92.72,23.73,1 94.11,25.67,1 93.62,27.10,1 88.61,27.33,1 89.64,27.47,1 83.99,28.21,1 87.27,26.45,1 80.01,9.66,1 80.63,7.29,1 73.51,4.18,1 74.52,32.49,1 71.68,29.40,1 72.67,32.08,1 68.86,27.71,1 68.21,27.56,1 73.22,34.15,1 72.36,34.77,1 62.20,34.35,1 65.71,31.63,1 67.11,36.71,1 70.45,34.43,1 68.87,36.73,1',
  // Central and West Asia
  '51.39,35.69,5 28.98,41.01,5 44.36,33.31,4 46.68,24.71,4 39.17,21.49,4 32.86,39.93,4 27.14,38.42,4 59.57,36.30,3 51.67,32.65,3 47.98,29.38,3 35.93,31.95,3 34.78,32.08,3 29.06,40.19,3 49.87,40.41,3 69.24,41.31,3 76.89,43.24,3 52.53,29.59,2 46.29,38.08,2 47.78,30.51,2 43.13,36.34,2 39.82,21.42,2 39.61,24.47,2 50.10,26.43,2 55.27,25.20,3 54.37,24.45,2 51.53,25.29,2 58.59,23.61,2 44.21,15.35,2 35.50,33.89,2 36.29,33.51,2 37.13,36.20,2 35.21,31.78,2 30.71,36.88,2 35.32,37.00,2 37.38,37.07,2 32.48,37.87,2 44.83,41.72,2 44.51,40.19,2 71.43,51.17,2 74.57,42.87,2 68.78,38.56,2 106.91,47.92,2 45.03,12.79,1 66.96,39.65,1 58.38,37.95,1',
  // Europe
  '-0.13,51.51,5 2.35,48.86,5 37.62,55.76,5 13.40,52.52,4 -3.70,40.42,4 12.50,41.90,4 9.19,45.46,4 2.17,41.39,4 23.73,37.98,4 30.31,59.94,4 14.27,40.85,3 7.70,45.07,3 -9.14,38.72,3 4.90,52.37,3 4.35,50.85,3 9.99,53.55,3 11.58,48.14,3 6.96,50.94,3 8.68,50.11,3 16.37,48.21,3 14.44,50.07,3 21.01,52.23,3 19.04,47.50,3 26.10,44.43,3 18.07,59.33,3 -1.90,52.48,3 -2.24,53.48,3 4.83,45.76,3 27.56,53.90,3 30.52,50.45,3 49.12,55.79,3 50.15,53.20,3 60.65,56.84,3 82.95,55.03,3 61.44,55.16,3 39.70,47.24,3 44.00,56.30,3',
  '-0.38,39.47,2 -5.99,37.39,2 -8.61,41.16,2 4.48,51.92,2 4.40,51.22,2 9.19,48.78,2 6.78,51.23,2 7.47,51.51,2 7.01,51.46,2 12.37,51.34,2 13.74,51.05,2 9.73,52.37,2 11.08,49.45,2 19.94,50.06,2 17.03,51.11,2 16.93,52.41,2 18.65,54.35,2 19.46,51.76,2 23.32,42.70,2 20.46,44.82,2 15.98,45.81,2 22.94,40.64,2 12.57,55.68,2 11.97,57.71,2 10.75,59.91,2 24.94,60.17,2 -6.26,53.35,2 -1.55,53.80,2 -4.25,55.86,2 -2.98,53.41,2 5.37,43.30,2 1.44,43.60,2 -0.58,44.84,2 -1.55,47.22,2 3.06,50.63,2 8.54,47.38,2 36.25,49.99,2 30.72,46.48,2 35.05,48.46,2 73.37,54.99,2 55.97,54.74,2 92.85,56.02,2 39.18,51.67,2 46.03,51.53,2 44.51,48.71,2 38.98,45.04,2 56.28,58.01,2 65.53,57.15,2 104.28,52.29,2 135.07,48.48,2 131.89,43.12,2 83.78,53.35,2 84.95,56.50,2 53.20,56.85,2',
  '8.80,53.08,1 14.51,46.05,1 17.11,48.14,1 -3.19,55.95,1 -3.18,51.48,1 -5.93,54.60,1 7.27,43.70,1 7.75,48.58,1 6.14,46.20,1 7.45,46.95,1 7.59,47.56,1 6.13,49.61,1 -21.94,64.15,1 24.75,59.44,1 24.11,56.95,1 25.28,54.69,1 24.03,49.84,1 28.83,47.01,1 129.73,62.03,1 33.07,68.97,1 40.54,64.54,1 88.20,69.35,1 150.83,59.56,1 158.65,53.02,1 86.08,55.35,1 87.11,53.76,1 39.88,57.63,1 20.51,54.71,1 48.03,46.35,1 47.50,42.98,1 45.69,43.32,1 44.68,43.02,1 43.61,43.49,1 41.97,45.04,1 45.02,53.20,1 37.62,54.20,1 39.74,54.63,1 34.37,53.24,1 36.19,51.73,1 36.58,50.60,1 55.10,51.77,1 59.04,53.41,1 73.42,61.25,1 76.55,60.94,1 66.61,66.53,1 39.72,43.60,1',
  // Africa
  '31.24,30.04,5 3.39,6.45,5 29.92,31.20,4 15.27,-4.44,4 13.23,-8.84,4 28.05,-26.20,4 36.82,-1.29,4 39.28,-6.79,4 38.76,9.03,4 -7.59,33.57,4 -4.01,5.36,4 8.52,12.00,3 3.90,7.38,3 7.49,9.06,3 31.21,30.01,3 18.42,-33.92,3 31.02,-29.86,3 32.53,15.50,3 3.04,36.75,3 10.18,36.80,3 -17.45,14.72,3 -0.19,5.60,3 -8.00,12.64,3 11.52,3.85,3 9.70,4.05,3 32.58,0.35,3 28.32,-15.39,3 31.05,-17.83,3 47.52,-18.91,3',
  '7.01,4.82,2 27.48,-11.66,2 28.19,-25.75,2 39.67,-4.05,2 -0.64,35.70,2 13.19,32.90,2 -6.85,33.97,2 -8.01,31.63,2 -1.62,6.69,2 -1.52,12.37,2 -13.71,9.51,2 2.11,13.51,2 15.04,12.13,2 15.27,-4.26,2 30.06,-1.94,2 32.57,-25.97,2 45.32,2.05,2 1.22,6.14,2 2.62,6.37,2 5.63,6.34,2 6.79,6.17,2 7.44,10.52,2 23.59,-6.15,2',
  '25.60,-33.96,1 -13.23,8.47,1 -10.80,6.32,1 9.42,0.39,1 18.56,4.39,1 31.58,4.86,1 17.07,-22.56,1 25.92,-24.63,1 33.77,-13.96,1 35.01,-15.79,1 34.85,-19.84,1 32.90,-2.52,1 36.68,-3.39,1 34.77,-0.09,1 35.27,0.51,1 41.87,9.59,1 39.48,13.50,1 37.47,12.60,1 37.22,19.62,1 20.07,32.12,1 15.09,32.38,1 10.76,34.74,1 6.61,36.37,1 7.77,36.90,1 -5.81,35.76,1 -9.60,30.43,1 -15.95,18.09,1 -23.51,14.92,1 -16.58,13.45,1 -15.60,11.86,1 7.49,6.46,1 8.89,9.93,1 13.15,11.83,1 7.72,11.09,1 4.54,8.50,1 3.35,7.15,1 5.75,5.52,1 8.34,4.98,1 7.91,5.03,1 25.19,0.52,1 22.42,-5.90,1 28.86,-2.51,1 29.22,-1.68,1 15.74,-12.78,1 13.41,-12.58,1 13.49,-14.92,1 28.64,-12.97,1 28.21,-12.80,1 28.58,-20.15,1 32.67,-18.97,1 33.59,-16.16,1 39.27,-15.12,1 49.38,-18.15,1 46.32,-15.72,1 57.50,-20.16,1 55.45,-20.88,1 43.15,11.59,1 38.93,15.32,1',
  // North America
  '-74.01,40.71,5 -118.24,34.05,5 -87.63,41.88,5 -79.38,43.65,5 -99.13,19.43,5 -95.37,29.76,4 -112.07,33.45,4 -75.17,39.95,4 -96.80,32.78,4 -122.42,37.77,4 -77.04,38.91,4 -71.06,42.36,4 -83.05,42.33,4 -84.39,33.75,4 -80.19,25.76,4 -73.57,45.50,4 -103.35,20.67,4 -100.32,25.69,4 -98.49,29.42,3 -117.16,32.72,3 -121.89,37.34,3 -97.74,30.27,3 -97.33,32.76,3 -80.84,35.23,3 -122.33,47.61,3 -104.99,39.74,3 -76.61,39.29,3 -122.68,45.52,3 -115.14,36.17,3 -93.27,44.98,3 -81.69,41.50,3 -82.46,27.95,3 -90.20,38.63,3 -79.99,40.44,3 -81.38,28.54,3 -123.12,49.28,3 -114.07,51.05,3 -98.21,19.04,3 -117.04,32.51,3 -82.37,23.11,3 -69.93,18.49,3 -90.51,14.63,3',
  '-81.66,30.33,2 -83.00,39.96,2 -86.16,39.77,2 -86.78,36.16,2 -97.52,35.47,2 -85.76,38.25,2 -90.05,35.15,2 -87.91,43.04,2 -106.65,35.08,2 -110.97,32.22,2 -121.49,38.58,2 -94.58,39.10,2 -84.51,39.10,2 -111.89,40.76,2 -77.44,37.54,2 -78.88,42.89,2 -76.29,36.85,2 -78.64,35.78,2 -86.80,33.52,2 -90.07,29.95,2 -106.49,31.76,2 -119.79,36.74,2 -117.40,33.95,2 -157.86,21.31,2 -113.49,53.55,2 -75.70,45.42,2 -97.14,49.90,2 -71.21,46.81,2 -79.87,43.26,2 -101.68,21.12,2 -106.49,31.74,2 -89.62,21.03,2 -106.07,28.63,2 -101.00,25.42,2 -102.29,21.88,2 -110.97,29.07,2 -115.24,32.63,2 -107.39,24.81,2 -100.39,20.59,2 -100.98,22.16,2 -99.66,19.29,2 -89.22,13.69,2 -87.21,14.08,2 -86.24,12.11,2 -84.09,9.93,2 -79.52,8.98,2 -66.11,18.47,2 -72.34,18.54,2',
  '-72.67,41.76,1 -77.61,43.16,1 -71.41,41.82,1 -72.93,41.31,1 -73.76,42.65,1 -76.15,43.05,1 -76.88,40.27,1 -75.49,40.60,1 -79.79,36.07,1 -81.03,34.00,1 -79.93,32.78,1 -81.09,32.08,1 -91.15,30.45,1 -92.29,34.75,1 -90.18,32.30,1 -83.92,35.96,1 -85.31,35.05,1 -84.50,38.04,1 -84.19,39.76,1 -83.54,41.65,1 -85.67,42.96,1 -93.61,41.59,1 -95.93,41.26,1 -97.34,37.69,1 -95.99,36.15,1 -119.02,35.37,1 -121.29,37.96,1 -121.00,37.64,1 -119.18,34.20,1 -119.70,34.42,1 -119.81,39.53,1 -116.20,43.62,1 -117.43,47.66,1 -122.44,47.25,1 -123.09,44.05,1 -123.04,44.94,1 -149.90,61.22,1 -147.72,64.84,1 -80.49,43.45,1 -81.25,42.98,1 -63.57,44.65,1 -123.37,48.43,1 -104.62,50.45,1 -106.67,52.13,1 -52.71,47.56,1 -114.37,62.45,1 -135.06,60.72,1 -99.90,16.86,1 -86.85,21.16,1 -96.13,19.19,1 -96.72,17.07,1 -93.11,16.75,1 -92.92,17.99,1 -101.19,19.71,1 -97.85,22.22,1 -106.42,23.25,1 -104.67,24.03,1 -102.58,22.77,1 -99.23,18.92,1 -98.74,20.12,1 -96.93,19.54,1 -90.53,19.85,1 -110.31,24.14,1 -76.79,18.00,1 -77.35,25.04,1',
  // South America
  '-46.63,-23.55,5 -43.21,-22.91,5 -58.44,-34.60,5 -70.65,-33.45,5 -77.04,-12.05,5 -74.08,4.71,5 -47.93,-15.79,4 -43.94,-19.92,4 -75.57,6.25,4 -66.90,10.48,4 -38.51,-12.97,3 -38.54,-3.73,3 -60.02,-3.12,3 -49.27,-25.43,3 -34.88,-8.05,3 -51.23,-30.03,3 -48.50,-1.46,3 -49.25,-16.69,3 -47.06,-22.91,3 -64.18,-31.42,3 -60.64,-32.95,3 -76.52,3.42,3 -74.85,10.96,3 -78.52,-0.18,3 -79.89,-2.20,3 -68.15,-16.49,3 -63.18,-17.78,3 -57.63,-25.26,3 -56.16,-34.90,3',
  '-44.30,-2.53,2 -35.74,-9.67,2 -35.21,-5.79,2 -42.80,-5.09,2 -34.86,-7.12,2 -56.10,-15.60,2 -54.65,-20.47,2 -40.31,-20.32,2 -48.55,-27.60,2 -46.33,-23.96,2 -47.81,-21.18,2 -68.85,-32.89,2 -57.95,-34.92,2 -65.22,-26.83,2 -71.63,-33.05,2 -73.05,-36.83,2 -71.54,-16.41,2 -79.03,-8.11,2 -75.51,10.42,2 -73.12,7.12,2 -71.65,10.63,2 -68.01,10.16,2 -66.16,-17.39,2',
  '-37.07,-10.95,1 -48.28,-18.92,1 -47.53,-23.50,1 -51.16,-23.30,1 -48.85,-26.30,1 -57.56,-38.00,1 -65.41,-24.79,1 -60.71,-31.63,1 -68.06,-38.95,1 -68.30,-54.80,1 -70.40,-23.65,1 -79.84,-6.77,1 -80.63,-5.19,1 -71.97,-13.53,1 -73.25,-3.75,1 -75.69,4.81,1 -69.35,10.07,1 -79.00,-2.90,1 -58.16,6.80,1 -55.20,5.85,1 -52.31,4.92,1',
  // Oceania
  '151.21,-33.87,4 144.96,-37.81,4 153.03,-27.47,3 115.86,-31.95,3 174.76,-36.85,3 138.60,-34.93,2 153.40,-28.02,2 149.13,-35.28,2 174.78,-41.29,2 172.64,-43.53,2 151.78,-32.93,1 150.88,-34.42,1 147.33,-42.88,1 144.36,-38.15,1 146.77,-19.26,1 145.77,-16.92,1 130.84,-12.46,1 175.28,-37.79,1 176.17,-37.69,1 170.50,-45.87,1 147.15,-9.44,1 166.46,-22.27,1 178.44,-18.14,1 -149.57,-17.68,1',
];

interface LightPoint {
  lng: number;
  lat: number;
  /** Brightness tier; cores keep their 1..5 weight, satellites less. */
  weight: number;
}

/** Deterministic RNG so the sprawl scatter is stable between visits. */
function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

let lightPointsCache: LightPoint[] | null = null;

/**
 * Parse the city table and expand each core with a seeded scatter of
 * fainter satellite points (metro sprawl / neighbouring towns), so
 * the night side reads as settled regions rather than isolated dots.
 * Built once, lazily, and shared if the layer is re-initialized.
 */
function lightPoints(): LightPoint[] {
  if (lightPointsCache) return lightPointsCache;
  const random = seededRandom(20261216);
  const points: LightPoint[] = [];
  for (const chunk of CITY_LIGHTS) {
    for (const entry of chunk.split(' ')) {
      const [lng, lat, weight] = entry.split(',').map(Number);
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
      points.push({ lng, lat, weight });
      const satellites =
        weight >= 5
          ? 14
          : weight >= 4
            ? 9
            : weight >= 3
              ? 5
              : weight >= 2
                ? 2
                : 0;
      const sigma = 0.32 + 0.11 * weight;
      const lngScale = 1 / Math.max(0.35, Math.cos((lat * Math.PI) / 180));
      for (let i = 0; i < satellites; i++) {
        // Sum of three uniforms ≈ a small gaussian.
        const gauss = () => random() + random() + random() - 1.5;
        const satLat = Math.max(-84, Math.min(84, lat + gauss() * sigma));
        let satLng = lng + gauss() * sigma * lngScale;
        satLng = (((satLng % 360) + 540) % 360) - 180;
        points.push({
          lng: satLng,
          lat: satLat,
          weight: weight * 0.3 * (0.5 + random()),
        });
      }
    }
  }
  lightPointsCache = points;
  return points;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smoothstep = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};

/** Night veil strength by zoom: full at globe zoom, a whisper at
 * region zoom, gone (and not painted) at detail zoom. */
function nightStrength(zoom: number): number {
  if (zoom <= 5.5) return 1;
  if (zoom >= 9) return 0;
  if (zoom < 7.5) return 1 - 0.78 * smoothstep((zoom - 5.5) / 2);
  return 0.22 * (1 - smoothstep((zoom - 7.5) / 1.5));
}

/** City lights belong to the whole-planet view; fade them out as
 * the visitor leans in, before individual dots look like blobs. */
function lightsStrength(zoom: number): number {
  if (zoom <= 4.6) return 1;
  if (zoom >= 6.2) return 0;
  return 1 - smoothstep((zoom - 4.6) / 1.6);
}

export function initDayNight(
  map: maplibregl.Map,
  container: HTMLElement,
  options: DayNightOptions = {},
): DayNightHandle {
  const now = options.now ?? (() => new Date());
  const maxNightAlpha = clamp01(options.maxNightAlpha ?? 0.84);
  const showLights = options.cityLights ?? true;
  const updateIntervalMs = options.updateIntervalMs ?? 60_000;

  // Weak devices get a coarser overlay and sparser sampling, the
  // same signals the globe itself uses for its pixel ratio.
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean };
    deviceMemory?: number;
  };
  const weakDevice =
    !!nav.connection?.saveData ||
    (nav.deviceMemory !== undefined && nav.deviceMemory <= 2) ||
    (navigator.hardwareConcurrency || 8) <= 4;
  const resolutionDivisor = weakDevice ? 5 : 3.5;
  const baseSampleStep = weakDevice ? 3 : 2;
  let sampleStep = baseSampleStep;

  const canvas = document.createElement('canvas');
  canvas.className = 'travel-earth-daynight';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.position = 'absolute';
  canvas.style.inset = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  canvas.style.pointerEvents = 'none';

  // Directly above the map canvas, below everything appended after
  // it (shade disc, markers): the night veils tiles, never markers.
  const canvasContainer = map.getCanvasContainer();
  const mapCanvas = map.getCanvas();
  if (mapCanvas.parentElement === canvasContainer) {
    mapCanvas.after(canvas);
  } else {
    canvasContainer.prepend(canvas);
  }
  const ctx = canvas.getContext('2d');

  // Warm radial sprite for city lights, tinted once and stamped at
  // varying size/alpha with additive blending.
  const sprite = document.createElement('canvas');
  sprite.width = 64;
  sprite.height = 64;
  const spriteCtx = sprite.getContext('2d');
  if (spriteCtx) {
    const gradient = spriteCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255, 232, 190, 0.95)');
    gradient.addColorStop(0.25, 'rgba(255, 205, 140, 0.55)');
    gradient.addColorStop(0.6, 'rgba(255, 160, 80, 0.16)');
    gradient.addColorStop(1, 'rgba(255, 140, 60, 0)');
    spriteCtx.fillStyle = gradient;
    spriteCtx.fillRect(0, 0, 64, 64);
  }

  let sun: SubsolarPoint = subsolarPoint(now());
  let destroyed = false;
  let raf = 0;
  let imageData: ImageData | null = null;
  let painted = false;
  let frameCostEma = 0;
  let framesSinceAdapt = 0;
  let minLightWeight = 0;

  const draw = () => {
    if (destroyed || !ctx) return;
    const started = performance.now();

    const cssWidth = container.clientWidth || mapCanvas.clientWidth;
    const cssHeight = container.clientHeight || mapCanvas.clientHeight;
    if (cssWidth <= 0 || cssHeight <= 0) return;

    const zoom = map.getZoom();
    const strength = nightStrength(zoom);
    const lights = showLights ? lightsStrength(zoom) : 0;
    if (strength <= 0 && lights <= 0) {
      if (painted) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        painted = false;
      }
      return;
    }

    // Low-resolution backing store; CSS stretches it over the stage
    // and the browser's bilinear upscale softens the terminator.
    const width = Math.max(
      2,
      Math.min(
        cssWidth,
        480,
        Math.max(128, Math.round(cssWidth / resolutionDivisor)),
      ),
    );
    const height = Math.max(2, Math.round((width * cssHeight) / cssWidth));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      imageData = null;
    }
    if (!imageData) imageData = ctx.createImageData(width, height);
    const data = imageData.data;
    data.fill(0);
    const scaleX = width / cssWidth;
    const scaleY = height / cssHeight;

    const center = map.getCenter();
    const centerPoint = map.project(center);
    const discRadius = globeDiscRadiusPx({
      zoom,
      height: cssHeight,
      centerLat: center.lat,
      pitch: map.getPitch(),
    });
    // At high zoom the disc swallows the viewport and the mask is a
    // no-op; skip the per-pixel distance work then.
    const masked = discRadius < Math.hypot(cssWidth, cssHeight);

    // Only the disc's bounding box can be night; the rest of the
    // stage is space and stays transparent.
    const x0 = Math.max(0, Math.floor((centerPoint.x - discRadius) * scaleX));
    const x1 = Math.min(
      width,
      Math.ceil((centerPoint.x + discRadius) * scaleX),
    );
    const y0 = Math.max(0, Math.floor((centerPoint.y - discRadius) * scaleY));
    const y1 = Math.min(
      height,
      Math.ceil((centerPoint.y + discRadius) * scaleY),
    );
    if (x1 <= x0 || y1 <= y0) {
      ctx.clearRect(0, 0, width, height);
      painted = false;
      return;
    }

    // Sample solar elevation on a coarse grid over the box. The
    // terminator gradient spans thousands of kilometres, so a grid
    // every few overlay pixels plus bilinear interpolation is
    // indistinguishable from per-pixel math at a fraction of the
    // unprojection cost. Samples store premultiplied RGBA.
    const step = sampleStep;
    const sampleCols = Math.ceil((x1 - x0) / step) + 1;
    const sampleRows = Math.ceil((y1 - y0) / step) + 1;
    const samples = new Float32Array(sampleCols * sampleRows * 4);
    const sinDecl = Math.sin((sun.lat * Math.PI) / 180);
    const cosDecl = Math.cos((sun.lat * Math.PI) / 180);

    for (let row = 0; row < sampleRows; row++) {
      for (let col = 0; col < sampleCols; col++) {
        let cssX = (x0 + col * step + 0.5) / scaleX;
        let cssY = (y0 + row * step + 0.5) / scaleY;
        if (masked) {
          // Samples past the limb would unproject to nonsense and
          // bleed into the disc through interpolation; pull them
          // back onto the limb so edge values are true surface
          // values, and let the per-pixel mask cut the outside.
          const dx = cssX - centerPoint.x;
          const dy = cssY - centerPoint.y;
          const dist = Math.hypot(dx, dy);
          const limit = discRadius * 0.998;
          if (dist > limit && dist > 0) {
            cssX = centerPoint.x + (dx / dist) * limit;
            cssY = centerPoint.y + (dy / dist) * limit;
          }
        }
        const lngLat = map.unproject([cssX, cssY]);
        const lat = Math.max(-90, Math.min(90, lngLat.lat));
        const latRad = (lat * Math.PI) / 180;
        const sinElevation =
          Math.sin(latRad) * sinDecl +
          Math.cos(latRad) *
            cosDecl *
            Math.cos(((lngLat.lng - sun.lng) * Math.PI) / 180);

        const offset = (row * sampleCols + col) * 4;
        // Full day: transparent. Deep night: constant veil. Only
        // the twilight band needs the actual elevation angle.
        if (sinElevation > 0.14) continue;
        let nightAlpha: number;
        let nightR: number;
        let nightG: number;
        let nightB: number;
        let warmAlpha = 0;
        const warmR = 255;
        let warmG = 150;
        let warmB = 70;
        if (sinElevation < -0.34) {
          nightAlpha = maxNightAlpha;
          nightR = 2;
          nightG = 7;
          nightB = 18;
        } else {
          const elevation = (Math.asin(sinElevation) * 180) / Math.PI;
          // Veil fades in from just before sunset to nautical
          // twilight's end; colour deepens from twilight blue to
          // near-black navy.
          nightAlpha = maxNightAlpha * smoothstep((3 - elevation) / 17);
          const depth = clamp01(-elevation / 18);
          nightR = 36 + (2 - 36) * depth;
          nightG = 52 + (7 - 52) * depth;
          nightB = 84 + (18 - 84) * depth;
          // A restrained warm breath along the terminator, peaking
          // just after sunset and gone by civil twilight's end.
          const band = (elevation + 1.2) / 3;
          warmAlpha = 0.14 * Math.exp(-band * band);
          const dusk = clamp01(-elevation / 6);
          warmG = 166 + (96 - 166) * dusk;
          warmB = 88 + (52 - 88) * dusk;
        }
        // Warm over night, premultiplied, scaled by zoom strength.
        const alpha = (nightAlpha + warmAlpha * (1 - nightAlpha)) * strength;
        samples[offset] =
          (nightR * nightAlpha + warmR * warmAlpha * (1 - nightAlpha)) *
          strength;
        samples[offset + 1] =
          (nightG * nightAlpha + warmG * warmAlpha * (1 - nightAlpha)) *
          strength;
        samples[offset + 2] =
          (nightB * nightAlpha + warmB * warmAlpha * (1 - nightAlpha)) *
          strength;
        samples[offset + 3] = alpha;
      }
    }

    // Bilinear fill of the bounding box, with a feathered limb mask
    // so the veil ends exactly at the planet's silhouette.
    const feather = 1 / Math.min(scaleX, scaleY); // ~1 overlay pixel
    for (let y = y0; y < y1; y++) {
      const fy = (y - y0) / step;
      const row = Math.min(sampleRows - 2, Math.floor(fy));
      const ty = fy - row;
      const cssY = (y + 0.5) / scaleY;
      const dyCss = cssY - centerPoint.y;
      for (let x = x0; x < x1; x++) {
        const fx = (x - x0) / step;
        const col = Math.min(sampleCols - 2, Math.floor(fx));
        const tx = fx - col;
        const i00 = (row * sampleCols + col) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + sampleCols * 4;
        const i11 = i01 + 4;
        const w00 = (1 - tx) * (1 - ty);
        const w10 = tx * (1 - ty);
        const w01 = (1 - tx) * ty;
        const w11 = tx * ty;
        let alpha =
          samples[i00 + 3] * w00 +
          samples[i10 + 3] * w10 +
          samples[i01 + 3] * w01 +
          samples[i11 + 3] * w11;
        if (alpha <= 0.003) continue;
        let mask = 1;
        if (masked) {
          const dxCss = (x + 0.5) / scaleX - centerPoint.x;
          const distSq = dxCss * dxCss + dyCss * dyCss;
          const inner = discRadius - feather;
          if (distSq > inner * inner) {
            const dist = Math.sqrt(distSq);
            if (dist >= discRadius) continue;
            mask = smoothstep((discRadius - dist) / feather);
          }
        }
        alpha *= mask;
        const offset = (y * width + x) * 4;
        // Un-premultiply for ImageData.
        data[offset] =
          ((samples[i00] * w00 +
            samples[i10] * w10 +
            samples[i01] * w01 +
            samples[i11] * w11) *
            mask) /
          alpha;
        data[offset + 1] =
          ((samples[i00 + 1] * w00 +
            samples[i10 + 1] * w10 +
            samples[i01 + 1] * w01 +
            samples[i11 + 1] * w11) *
            mask) /
          alpha;
        data[offset + 2] =
          ((samples[i00 + 2] * w00 +
            samples[i10 + 2] * w10 +
            samples[i01 + 2] * w01 +
            samples[i11 + 2] * w11) *
            mask) /
          alpha;
        data[offset + 3] = alpha * 255;
      }
    }
    ctx.putImageData(imageData, 0, 0);
    painted = true;

    // City lights over the veil, only where the sun is well below
    // the horizon (fading in from -6° to -13°) and only on the
    // visible cap: past the horizon a point projects onto space.
    if (lights > 0) {
      const horizon = horizonAngleDegrees({
        zoom,
        height: cssHeight,
        centerLat: center.lat,
        pitch: map.getPitch(),
      });
      const discRadiusOverlay = discRadius * scaleX;
      ctx.globalCompositeOperation = 'lighter';
      for (const point of lightPoints()) {
        if (point.weight < minLightWeight) continue;
        const elevation = solarElevationDeg(point.lng, point.lat, sun);
        if (elevation > -6) continue;
        const angle = centralAngleDegrees(
          point.lng,
          point.lat,
          center.lng,
          center.lat,
        );
        if (angle >= horizon - 0.35) continue;
        const projected = map.project([point.lng, point.lat]);
        const px = projected.x * scaleX;
        const py = projected.y * scaleY;
        if (px < -8 || py < -8 || px > width + 8 || py > height + 8) continue;
        const nightFactor = smoothstep((-6 - elevation) / 7);
        // Fade across the last degrees before the limb so lights
        // sink with the surface instead of popping at the edge.
        const limbFade = smoothstep((horizon - 0.35 - angle) / 6);
        const alpha =
          Math.min(0.75, 0.16 + 0.11 * point.weight) *
          nightFactor *
          limbFade *
          lights;
        if (alpha <= 0.01) continue;
        const radius = Math.min(
          3.5,
          Math.max(0.45, discRadiusOverlay * (0.0045 + 0.0032 * point.weight)),
        );
        ctx.globalAlpha = alpha;
        ctx.drawImage(sprite, px - radius, py - radius, radius * 2, radius * 2);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    // Adaptive quality: if repaints run long (big stage, slow CPU),
    // sample more sparsely; recover when there is headroom again.
    const cost = performance.now() - started;
    frameCostEma = frameCostEma === 0 ? cost : frameCostEma * 0.8 + cost * 0.2;
    if (++framesSinceAdapt >= 20) {
      framesSinceAdapt = 0;
      if (frameCostEma > 14 && sampleStep < 4) sampleStep += 1;
      else if (frameCostEma < 5 && sampleStep > baseSampleStep) sampleStep -= 1;
      // Likewise thin the faintest satellite lights first.
      minLightWeight = frameCostEma > 22 ? 1.5 : frameCostEma > 14 ? 0.8 : 0;
    }
  };

  const schedule = () => {
    if (destroyed || raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      draw();
    });
  };

  const refreshSun = () => {
    sun = subsolarPoint(now());
    schedule();
  };

  const onVisibility = () => {
    if (!document.hidden) refreshSun();
  };

  map.on('move', schedule);
  map.on('resize', schedule);
  map.on('load', schedule);
  document.addEventListener('visibilitychange', onVisibility);
  const observer =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
  observer?.observe(container);
  const timer =
    updateIntervalMs > 0
      ? setInterval(refreshSun, updateIntervalMs)
      : undefined;

  schedule();

  return {
    refresh: () => {
      if (destroyed) return;
      sun = subsolarPoint(now());
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      draw();
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (timer !== undefined) clearInterval(timer);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      try {
        map.off('move', schedule);
        map.off('resize', schedule);
        map.off('load', schedule);
      } catch {
        // Map already removed; its listeners went with it.
      }
      canvas.remove();
    },
  };
}
