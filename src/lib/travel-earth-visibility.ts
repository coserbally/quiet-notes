/**
 * Spherical occlusion for the guest globe's DOM markers.
 *
 * MapLibre renders the globe with a perspective camera, so the visible
 * cap of the planet is much smaller than a hemisphere at globe zoom:
 * the horizon's central angle (measured from the sub-camera point)
 * shrinks as the camera gets closer. A marker whose central angle is
 * past that horizon projects *outside* the disc silhouette, onto the
 * space background — it must be hidden outright, not just faded.
 *
 * The constants mirror MapLibre GL 6.x globe projection:
 *  - worldSize = 512 * 2^zoom (tileSize 512)
 *  - globeRadiusPx = worldSize / (2π · cos(centerLat)) — the radius is
 *    divided by cos(lat) so zoom matches mercator at the map center
 *  - cameraToCenterDistance = 0.5 / tan(fov/2) · height, fov ≈ 36.87°
 *  - the camera sits at (1 + cameraToCenterDistance / globeRadiusPx)
 *    globe radii from the planet center (pitch 0)
 * A surface point is visible while its central angle from the
 * sub-camera point stays within acos(1 / cameraDistanceInRadii) —
 * the same horizon plane the globe shaders clip with.
 */

const TILE_SIZE = 512;
const FOV_RADIANS = 0.6435011087932844;
const MAX_MERCATOR_LATITUDE = 85.051129;
/** Hide slightly inside the true horizon so a dot never straddles space. */
const SAFETY_MARGIN_DEGREES = 0.35;

export interface GlobeCameraGeometry {
  zoom: number;
  /** Viewport height in CSS pixels (the globe canvas height). */
  height: number;
  centerLat: number;
  /** MapLibre pitch in degrees; this globe locks pitch, but stay safe. */
  pitch?: number;
}

/**
 * Central angle in degrees from the sub-camera point to the visible
 * horizon, for the given camera. Markers at a larger central angle
 * from the map center are behind the planet. With pitch, the
 * sub-camera point shifts away from the map center, so the offset is
 * subtracted: conservative (never shows a floating marker) at the cost
 * of hiding a sliver early on one side.
 */
function cameraGeometry(camera: GlobeCameraGeometry) {
  const { zoom, height, centerLat } = camera;
  const worldSize = TILE_SIZE * 2 ** zoom;
  const planetScale = Math.cos(
    (Math.min(Math.abs(centerLat), MAX_MERCATOR_LATITUDE) * Math.PI) / 180,
  );
  const globeRadiusPx = worldSize / (2 * Math.PI) / planetScale;
  const cameraToCenterPx = (0.5 / Math.tan(FOV_RADIANS / 2)) * height;
  // Camera distance above the surface point, in globe radii.
  const altitude = cameraToCenterPx / globeRadiusPx;
  return { globeRadiusPx, cameraToCenterPx, altitude };
}

export function horizonAngleDegrees(camera: GlobeCameraGeometry): number {
  const { zoom, height, pitch = 0 } = camera;
  if (!Number.isFinite(zoom) || !Number.isFinite(height) || height <= 0) {
    return 0;
  }
  const { altitude } = cameraGeometry(camera);
  const pitchRadians = (pitch * Math.PI) / 180;
  const distance = Math.sqrt(
    altitude * altitude + 1 + 2 * altitude * Math.cos(pitchRadians),
  );
  const horizon = Math.acos(Math.min(1, 1 / distance));
  const subCameraOffset = Math.atan2(
    altitude * Math.sin(pitchRadians),
    altitude * Math.cos(pitchRadians) + 1,
  );
  return Math.max(0, ((horizon - subCameraOffset) * 180) / Math.PI);
}

/**
 * Projected radius of the globe disc in CSS pixels, for overlays that
 * must hug the planet's silhouette (sunlight shading, atmosphere
 * glow). The disc's angular radius satisfies tan(θ) = 1/√(D²−1)
 * with D the camera distance in globe radii; multiplying by the
 * camera-to-center pixel distance gives the on-screen radius. This
 * is the same geometry the horizon angle comes from, so the overlay
 * edge and the marker occlusion limb always agree.
 */
export function globeDiscRadiusPx(camera: GlobeCameraGeometry): number {
  const { zoom, height } = camera;
  if (!Number.isFinite(zoom) || !Number.isFinite(height) || height <= 0) {
    return 0;
  }
  const { cameraToCenterPx, altitude } = cameraGeometry(camera);
  const distance = 1 + altitude;
  return cameraToCenterPx / Math.sqrt(distance * distance - 1);
}

/** Great-circle central angle between two lng/lat points, in degrees. */
export function centralAngleDegrees(
  lng: number,
  lat: number,
  centerLng: number,
  centerLat: number,
): number {
  const latRad = (lat * Math.PI) / 180;
  const centerLatRad = (centerLat * Math.PI) / 180;
  const dLng = ((lng - centerLng) * Math.PI) / 180;
  const cosAngle =
    Math.sin(centerLatRad) * Math.sin(latRad) +
    Math.cos(centerLatRad) * Math.cos(latRad) * Math.cos(dLng);
  return (Math.acos(Math.min(1, Math.max(-1, cosAngle))) * 180) / Math.PI;
}

export interface MarkerVisibility {
  /** True when the marker is past the horizon and must not render. */
  occluded: boolean;
  /** 0 at the horizon, 1 well inside the disc; smoothstepped. */
  fade: number;
}

/**
 * Visibility of one surface marker: fully present inside the disc,
 * naturally fading across a band just inside the horizon, and fully
 * occluded (to be display:none'd) at or beyond it.
 */
export function markerVisibility(
  angleDegrees: number,
  horizonDegrees: number,
): MarkerVisibility {
  const limit = horizonDegrees - SAFETY_MARGIN_DEGREES;
  if (!Number.isFinite(angleDegrees) || angleDegrees >= limit) {
    return { occluded: true, fade: 0 };
  }
  const band = Math.min(8, Math.max(1.5, horizonDegrees * 0.09));
  const t = Math.min(1, Math.max(0, (limit - angleDegrees) / band));
  return { occluded: false, fade: t * t * (3 - 2 * t) };
}
