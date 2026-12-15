export const MISSION_STATES = {
  IDLE: 'IDLE',
  INITIALIZING: 'INITIALIZING',
  DEPLOYING: 'DEPLOYING',
  NAVIGATING: 'NAVIGATING',
  SCANNING: 'SCANNING',
  WASTE_DETECTED: 'WASTE_DETECTED',
  APPROACHING_WASTE: 'APPROACHING_WASTE',
  COLLECTING: 'COLLECTING',
  AVOIDING_OBSTACLE: 'AVOIDING_OBSTACLE',
  RETURNING_TO_BASE: 'RETURNING_TO_BASE',
  DOCKING: 'DOCKING',
  MISSION_COMPLETED: 'MISSION_COMPLETED',
  PAUSED: 'PAUSED',
  STOPPED: 'STOPPED',
};

export const CAMERA_MODES = {
  ORBIT: 'ORBIT',
  FOLLOW: 'FOLLOW',
  TOP: 'TOP',
  FRONT: 'FRONT',
  SIDE: 'SIDE',
};

export const WASTE_TYPES = {
  BOTTLE: {
    id: 'bottle',
    label: 'Plastic Bottle',
    shortLabel: 'PET Bottle',
    color: '#38bdf8',
    baseConfidence: 0.94,
  },
  BAG: {
    id: 'bag',
    label: 'Plastic Bag',
    shortLabel: 'HDPE Bag',
    color: '#e2e8f0',
    baseConfidence: 0.89,
  },
  CAN: {
    id: 'can',
    label: 'Aluminum Can',
    shortLabel: 'Alu Can',
    color: '#f87171',
    baseConfidence: 0.96,
  },
  DEBRIS: {
    id: 'debris',
    label: 'Floating Debris',
    shortLabel: 'Debris',
    color: '#fbbf24',
    baseConfidence: 0.85,
  },
};

// Lake & Dock geometry constants
export const LAKE_RADIUS = 56;
export const CLEANING_BOUNDS = {
  minX: -24,
  maxX: 24,
  minZ: -20,
  maxZ: 24,
};

export const DOCK_POSITION = { x: -24, z: -30 };
export const HOME_POSITION = { x: -24, z: -24, heading: 0 };

// Virtual GPS Origin (simulated lake coordinates)
export const GPS_ORIGIN = {
  lat: 12.9716,
  lon: 77.5946,
  metersPerDegLat: 111320,
  metersPerDegLon: 108450,
};

export const STORAGE_CAPACITY = 12; // Max waste items before RTB
export const LOW_BATTERY_THRESHOLD = 20; // % before RTB

// Deterministic obstacles in the lake (used by 3D scene, LiDAR raycast, Ultrasonic, & Avoidance)
export const INITIAL_OBSTACLES = [
  { id: 'obs-rock-1', type: 'rock', label: 'Submerged Rock', x: -12, z: -4, radius: 2.3, height: 1.8 },
  { id: 'obs-buoy-1', type: 'buoy', label: 'Channel Buoy A', x: -12, z: 12, radius: 1.4, height: 2.6 },
  { id: 'obs-rock-2', type: 'rock', label: 'Granite Outcrop', x: 0, z: 4, radius: 2.6, height: 2.1 },
  { id: 'obs-buoy-2', type: 'buoy', label: 'Channel Buoy B', x: 12, z: -6, radius: 1.4, height: 2.6 },
  { id: 'obs-rock-3', type: 'rock', label: 'Boulder Cluster', x: 12, z: 14, radius: 2.4, height: 1.9 },
  { id: 'obs-boat-1', type: 'boat', label: 'Anchored Skiff', x: 24, z: 6, radius: 3.0, height: 2.2 },
  { id: 'obs-buoy-3', type: 'buoy', label: 'Perimeter Buoy', x: -26, z: 16, radius: 1.4, height: 2.4 },
];

// Deterministic floating waste objects placed near the lawnmower route
export const INITIAL_WASTE = [
  { id: 'w-01', type: 'bottle', x: -22, z: -12, rotation: 0.4 },
  { id: 'w-02', type: 'can', x: -23, z: 4, rotation: 1.2 },
  { id: 'w-03', type: 'bag', x: -20, z: 18, rotation: 2.1 },
  { id: 'w-04', type: 'bottle', x: -13, z: 18, rotation: 0.8 },
  { id: 'w-05', type: 'debris', x: -10, z: 4, rotation: 1.7 },
  { id: 'w-06', type: 'can', x: -13, z: -12, rotation: 2.6 },
  { id: 'w-07', type: 'bag', x: -2, z: -15, rotation: 0.3 },
  { id: 'w-08', type: 'bottle', x: 2, z: -4, rotation: 1.9 },
  { id: 'w-09', type: 'can', x: -1, z: 15, rotation: 2.4 },
  { id: 'w-10', type: 'debris', x: 10, z: 20, rotation: 0.9 },
  { id: 'w-11', type: 'bottle', x: 14, z: 4, rotation: 1.5 },
  { id: 'w-12', type: 'bag', x: 11, z: -14, rotation: 2.8 },
  { id: 'w-13', type: 'can', x: 21, z: -12, rotation: 0.6 },
  { id: 'w-14', type: 'bottle', x: 21, z: 16, rotation: 2.2 },
];

// Boustrophedon (lawnmower) coverage waypoints
export function generateLawnmowerWaypoints() {
  const lanes = [-22, -12, 0, 12, 22];
  const minZ = -18;
  const maxZ = 22;
  const waypoints = [];

  lanes.forEach((x, idx) => {
    if (idx % 2 === 0) {
      waypoints.push({ x, z: minZ, label: `Lane ${idx + 1} Start` });
      waypoints.push({ x, z: 0, label: `Lane ${idx + 1} Mid` });
      waypoints.push({ x, z: maxZ, label: `Lane ${idx + 1} End` });
    } else {
      waypoints.push({ x, z: maxZ, label: `Lane ${idx + 1} Start` });
      waypoints.push({ x, z: 0, label: `Lane ${idx + 1} Mid` });
      waypoints.push({ x, z: minZ, label: `Lane ${idx + 1} End` });
    }
  });

  return waypoints;
}
