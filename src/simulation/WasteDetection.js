import { WASTE_TYPES } from './constants';

export const CAMERA_FOV_RAD = (76 * Math.PI) / 180; // 76 deg horizontal FOV
export const CAMERA_MAX_RANGE = 15.5;

function normalizeAngle(a) {
  let res = a;
  while (res > Math.PI) res -= Math.PI * 2;
  while (res < -Math.PI) res += Math.PI * 2;
  return res;
}

/**
 * Simulates forward-facing camera waste detection against actual scene waste objects.
 */
export function detectWaste(robot, wasteItems) {
  const detections = [];
  const halfFov = CAMERA_FOV_RAD / 2;

  for (const item of wasteItems) {
    if (item.status !== 'floating') continue;

    const dx = item.x - robot.x;
    const dz = item.z - robot.z;
    const dist = Math.hypot(dx, dz);

    if (dist > CAMERA_MAX_RANGE || dist < 0.5) continue;

    const angleToItem = Math.atan2(dx, dz);
    const relAngle = normalizeAngle(angleToItem - robot.heading);

    if (Math.abs(relAngle) <= halfFov) {
      const meta = WASTE_TYPES[item.type.toUpperCase()] || WASTE_TYPES.DEBRIS;
      // Normalized screen coordinates [0..1] for the Camera HUD
      // Note: relAngle > 0 is to the left in right-handed +Z forward? Let's verify:
      // forward = (sin(h), cos(h)). If h=0, forward=(0,1). Item at x=+1, z=+5 -> atan2(1,5) > 0.
      // Looking from behind robot toward +Z, +X is to the LEFT! So relAngle > 0 is left (nx < 0.5).
      const nx = 0.5 - (relAngle / CAMERA_FOV_RAD);
      // Perspective vertical placement: closer objects appear lower in frame
      const ny = Math.min(0.84, Math.max(0.36, 0.36 + (1 - dist / CAMERA_MAX_RANGE) * 0.42));
      const boxScale = Math.min(0.24, Math.max(0.07, 1.35 / (dist + 1.5)));

      // Confidence slightly varies with distance (closer = higher confidence)
      const distFactor = Math.max(0, 1 - dist / (CAMERA_MAX_RANGE * 1.3));
      const confidence = Math.min(0.99, Number((meta.baseConfidence * 0.88 + distFactor * 0.12).toFixed(2)));

      detections.push({
        id: item.id,
        type: item.type,
        label: meta.label,
        shortLabel: meta.shortLabel,
        color: meta.color,
        distance: Number(dist.toFixed(2)),
        relAngle,
        confidence,
        bbox: {
          x: Math.max(0.05, Math.min(0.95 - boxScale, nx - boxScale / 2)),
          y: Math.max(0.1, Math.min(0.9 - boxScale, ny - boxScale / 2)),
          w: boxScale,
          h: boxScale * 0.85,
        },
      });
    }
  }

  detections.sort((a, b) => a.distance - b.distance);

  return {
    detections,
    primaryTarget: detections.length > 0 ? detections[0] : null,
  };
}
