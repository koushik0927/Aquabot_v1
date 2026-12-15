import { GPS_ORIGIN, LAKE_RADIUS } from './constants';

export const LIDAR_MAX_RANGE = 22;
export const LIDAR_RAY_COUNT = 72; // Every 5 degrees
export const ULTRASONIC_MAX_RANGE = 6.5;
export const ULTRASONIC_WARNING_RANGE = 3.2;

/**
 * Ray-circle intersection in 2D (X, Z plane).
 * Returns distance t >= 0 or null if no hit within maxRange.
 */
function intersectRayCircle(ox, oz, dx, dz, cx, cz, r, maxRange) {
  const fx = ox - cx;
  const fz = oz - cz;
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - r * r;
  let discriminant = b * b - 4 * c;
  if (discriminant < 0) return null;
  discriminant = Math.sqrt(discriminant);
  const t1 = (-b - discriminant) / 2;
  if (t1 >= 0.4 && t1 <= maxRange) return t1;
  return null;
}

/**
 * Ray-inside-circle (shoreline boundary) intersection.
 */
function intersectShoreline(ox, oz, dx, dz, boundaryRadius, maxRange) {
  const b = 2 * (ox * dx + oz * dz);
  const c = ox * ox + oz * oz - boundaryRadius * boundaryRadius;
  const disc = b * b - 4 * c;
  if (disc < 0) return maxRange;
  const t = (-b + Math.sqrt(disc)) / 2;
  return t > 0 && t <= maxRange ? t : null;
}

/**
 * Simulates 360-degree LiDAR scan against actual scene obstacles and shoreline.
 */
export function scanLidar(robot, obstacles) {
  const rays = [];
  const pointCloud = [];
  let minDistance = LIDAR_MAX_RANGE;
  let nearestObstacle = null;
  const detectedObstacleIds = new Set();

  // LiDAR unit is mounted near center of robot
  const ox = robot.x;
  const oz = robot.z;
  const shoreLimit = LAKE_RADIUS - 4;

  for (let i = 0; i < LIDAR_RAY_COUNT; i++) {
    const localAngle = (i / LIDAR_RAY_COUNT) * Math.PI * 2;
    const worldAngle = robot.heading + localAngle;
    const dx = Math.sin(worldAngle);
    const dz = Math.cos(worldAngle);

    let closestDist = LIDAR_MAX_RANGE;
    let hitType = null;
    let hitObs = null;

    // Check obstacles
    for (let j = 0; j < obstacles.length; j++) {
      const obs = obstacles[j];
      const d = intersectRayCircle(ox, oz, dx, dz, obs.x, obs.z, obs.radius, closestDist);
      if (d !== null && d < closestDist) {
        closestDist = d;
        hitType = obs.type;
        hitObs = obs;
      }
    }

    // Check shoreline
    const shoreD = intersectShoreline(ox, oz, dx, dz, shoreLimit, closestDist);
    if (shoreD !== null && shoreD < closestDist) {
      closestDist = shoreD;
      hitType = 'shore';
      hitObs = null;
    }

    const hit = hitType !== null;
    const hx = ox + dx * closestDist;
    const hz = oz + dz * closestDist;

    rays.push({
      localAngle,
      worldAngle,
      distance: closestDist,
      hit,
      hitType,
      x: hx,
      z: hz,
    });

    if (hit) {
      pointCloud.push({ x: hx, z: hz, type: hitType, distance: closestDist });
      if (hitObs) {
        detectedObstacleIds.add(hitObs.id);
      }
      if (closestDist < minDistance) {
        minDistance = closestDist;
        nearestObstacle = hitObs;
      }
    }
  }

  return {
    rays,
    pointCloud,
    minDistance,
    nearestObstacle,
    detectedObstacleIds: Array.from(detectedObstacleIds),
  };
}

/**
 * Simulates 4 ultrasonic proximity sensors around the catamaran hull.
 */
export function scanUltrasonic(robot, obstacles) {
  const sensorOffsets = [
    { key: 'frontLeft', label: 'FL', localAngle: 0.42, offsetX: 0.75, offsetZ: 1.5 },
    { key: 'frontRight', label: 'FR', localAngle: -0.42, offsetX: -0.75, offsetZ: 1.5 },
    { key: 'port', label: 'PORT', localAngle: Math.PI / 2, offsetX: 0.95, offsetZ: 0 },
    { key: 'starboard', label: 'STBD', localAngle: -Math.PI / 2, offsetX: -0.95, offsetZ: 0 },
  ];

  const cosH = Math.cos(robot.heading);
  const sinH = Math.sin(robot.heading);
  const shoreLimit = LAKE_RADIUS - 4;

  const readings = {};
  let anyWarning = false;
  let minDistance = ULTRASONIC_MAX_RANGE;

  for (const s of sensorOffsets) {
    const ox = robot.x + s.offsetX * cosH + s.offsetZ * sinH;
    const oz = robot.z - s.offsetX * sinH + s.offsetZ * cosH;
    const worldAngle = robot.heading + s.localAngle;
    const dx = Math.sin(worldAngle);
    const dz = Math.cos(worldAngle);

    let closest = ULTRASONIC_MAX_RANGE;

    for (const obs of obstacles) {
      const d = intersectRayCircle(ox, oz, dx, dz, obs.x, obs.z, obs.radius, closest);
      if (d !== null && d < closest) closest = d;
    }

    const shoreD = intersectShoreline(ox, oz, dx, dz, shoreLimit, closest);
    if (shoreD !== null && shoreD < closest) closest = shoreD;

    const warning = closest < ULTRASONIC_WARNING_RANGE;
    if (warning) anyWarning = true;
    if (closest < minDistance) minDistance = closest;

    readings[s.key] = {
      label: s.label,
      distance: Number(closest.toFixed(2)),
      warning,
      active: closest < ULTRASONIC_MAX_RANGE,
    };
  }

  return {
    readings,
    anyWarning,
    minDistance: Number(minDistance.toFixed(2)),
  };
}

/**
 * Converts world (x, z) meters into virtual GPS coordinates.
 */
export function worldToGps(x, z) {
  const lat = GPS_ORIGIN.lat + z / GPS_ORIGIN.metersPerDegLat;
  const lon = GPS_ORIGIN.lon + x / GPS_ORIGIN.metersPerDegLon;
  return {
    lat: Number(lat.toFixed(6)),
    lon: Number(lon.toFixed(6)),
  };
}
