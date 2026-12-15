import {
  DOCK_POSITION,
  HOME_POSITION,
  INITIAL_OBSTACLES,
  INITIAL_WASTE,
  LAKE_RADIUS,
  LOW_BATTERY_THRESHOLD,
  MISSION_STATES,
  STORAGE_CAPACITY,
  generateLawnmowerWaypoints,
} from './constants';
import { LIDAR_MAX_RANGE, scanLidar, scanUltrasonic, worldToGps } from './SensorSimulation';
import { detectWaste } from './WasteDetection';

function normalizeAngle(a) {
  let res = a;
  while (res > Math.PI) res -= Math.PI * 2;
  while (res < -Math.PI) res += Math.PI * 2;
  return res;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export class SimulationEngine {
  constructor() {
    this.listeners = new Set();
    this.lastUiNotify = 0;
    this.reset();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    fn(this.getUiSnapshot());
    return () => this.listeners.delete(fn);
  }

  notify(force = false) {
    const now = performance.now();
    if (!force && now - this.lastUiNotify < 80) return; // ~12.5 Hz UI updates, 60 FPS 3D
    this.lastUiNotify = now;
    const snap = this.getUiSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  reset() {
    this.state = {
      missionState: MISSION_STATES.IDLE,
      previousState: null,
      mode: 'AUTONOMOUS', // 'AUTONOMOUS' | 'MANUAL'
      simSpeed: 1,
      elapsedTime: 0,
      distanceTravelled: 0,
      initTimer: 0,
      collectTimer: 0,

      robot: {
        x: HOME_POSITION.x,
        z: HOME_POSITION.z,
        y: 0,
        heading: HOME_POSITION.heading,
        speed: 0,
        angularVel: 0,
        leftThrust: 0,
        rightThrust: 0,
        pitch: 0,
        roll: 0,
        lidarAngle: 0,
        conveyorActive: false,
        conveyorPhase: 0,
        gripperOpen: 1, // 1 = open, 0 = closed
        gps: worldToGps(HOME_POSITION.x, HOME_POSITION.z),
      },

      manualInput: {
        forward: false,
        backward: false,
        left: false,
        right: false,
        conveyorOverride: false,
      },

      battery: {
        percentage: 100,
        voltage: 25.4,
        currentDraw: 0.4,
        solarInput: 1.8,
        status: 'CHARGING AT DOCK',
        remainingMinutes: 145,
      },

      storage: {
        count: 0,
        capacity: STORAGE_CAPACITY,
        percentage: 0,
        collectedTypes: { bottle: 0, bag: 0, can: 0, debris: 0 },
      },

      waypoints: generateLawnmowerWaypoints(),
      currentWaypointIndex: 0,
      avoidanceWaypoint: null,
      avoidanceCooldown: 0,
      activeWasteTargetId: null,
      collectingWasteId: null,

      obstacles: INITIAL_OBSTACLES.map((o) => ({ ...o, detected: false })),
      waste: INITIAL_WASTE.map((w) => ({
        ...w,
        status: 'floating', // 'floating' | 'collecting' | 'collected'
        detected: false,
        collectProgress: 0,
        localOffset: { x: 0, y: 0, z: 0 },
      })),

      trajectory: [{ x: HOME_POSITION.x, z: HOME_POSITION.z }],
      lastTrajectoryPos: { x: HOME_POSITION.x, z: HOME_POSITION.z },

      sensors: {
        lidar: { rays: [], pointCloud: [], minDistance: LIDAR_MAX_RANGE, nearestObstacle: null, detectedObstacleIds: [] },
        camera: { detections: [], primaryTarget: null },
        ultrasonic: {
          readings: {
            frontLeft: { label: 'FL', distance: 6.5, warning: false, active: false },
            frontRight: { label: 'FR', distance: 6.5, warning: false, active: false },
            port: { label: 'PORT', distance: 6.5, warning: false, active: false },
            starboard: { label: 'STBD', distance: 6.5, warning: false, active: false },
          },
          anyWarning: false,
          minDistance: 6.5,
        },
      },

      processing: {
        stage: 'STANDBY',
        activeNodes: [],
        steeringCmd: 'HOLD',
        thrusterCmd: '0% / 0%',
        collectionCmd: 'STANDBY',
      },

      logs: [
        { time: '00:00', level: 'info', text: 'AQUABOT digital twin initialized at Dock Station.' },
      ],
      settings: {
        lowBatteryThreshold: LOW_BATTERY_THRESHOLD,
        showLidarRays: true,
        showPlannedPath: true,
      },
    };

    // Initial sensor sweep so panels show real data immediately
    this.updateSensors();
    this.notify(true);
  }

  formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  addLog(text, level = 'info') {
    const time = this.formatTime(this.state.elapsedTime);
    const logs = this.state.logs;
    // Prevent duplicate consecutive identical log messages
    if (logs.length > 0 && logs[logs.length - 1].text === text) return;
    logs.push({ time, level, text });
    if (logs.length > 60) logs.shift();
  }

  startMission() {
    const s = this.state;
    if (s.missionState === MISSION_STATES.PAUSED) {
      this.resumeMission();
      return;
    }
    if (
      s.missionState !== MISSION_STATES.IDLE &&
      s.missionState !== MISSION_STATES.STOPPED &&
      s.missionState !== MISSION_STATES.MISSION_COMPLETED
    ) {
      return;
    }
    if (s.missionState === MISSION_STATES.MISSION_COMPLETED || s.missionState === MISSION_STATES.STOPPED) {
      this.reset();
    }
    this.state.mode = 'AUTONOMOUS';
    this.state.missionState = MISSION_STATES.INITIALIZING;
    this.state.initTimer = 1.4;
    this.addLog('Mission initialized. Running pre-flight sensor diagnostics.', 'info');
    this.notify(true);
  }

  pauseMission() {
    const s = this.state;
    if (
      s.missionState === MISSION_STATES.IDLE ||
      s.missionState === MISSION_STATES.PAUSED ||
      s.missionState === MISSION_STATES.STOPPED ||
      s.missionState === MISSION_STATES.MISSION_COMPLETED
    ) {
      return;
    }
    s.previousState = s.missionState;
    s.missionState = MISSION_STATES.PAUSED;
    s.robot.leftThrust = 0;
    s.robot.rightThrust = 0;
    s.robot.speed = 0;
    this.addLog('Mission paused by operator.', 'warn');
    this.notify(true);
  }

  resumeMission() {
    const s = this.state;
    if (s.missionState !== MISSION_STATES.PAUSED) return;
    s.missionState = s.previousState || MISSION_STATES.NAVIGATING;
    s.previousState = null;
    this.addLog('Mission resumed.', 'info');
    this.notify(true);
  }

  stopMission() {
    const s = this.state;
    if (s.missionState === MISSION_STATES.IDLE || s.missionState === MISSION_STATES.STOPPED) return;
    s.missionState = MISSION_STATES.STOPPED;
    s.robot.leftThrust = 0;
    s.robot.rightThrust = 0;
    s.robot.speed = 0;
    s.robot.conveyorActive = false;
    this.addLog('Mission aborted. Thrusters disarmed.', 'error');
    this.notify(true);
  }

  setMode(mode) {
    const s = this.state;
    if (s.mode === mode) return;
    s.mode = mode;
    if (mode === 'MANUAL') {
      if (s.missionState === MISSION_STATES.IDLE || s.missionState === MISSION_STATES.STOPPED) {
        s.missionState = MISSION_STATES.NAVIGATING;
      }
      this.addLog('Switched to MANUAL teleoperation mode (WASD + Space).', 'warn');
    } else {
      this.addLog('Switched to AUTONOMOUS navigation mode.', 'info');
    }
    this.notify(true);
  }

  setManualInput(key, value) {
    this.state.manualInput[key] = value;
  }

  toggleManualConveyor() {
    if (this.state.mode !== 'MANUAL') return;
    this.state.manualInput.conveyorOverride = !this.state.manualInput.conveyorOverride;
    this.state.robot.conveyorActive = this.state.manualInput.conveyorOverride;
    this.addLog(
      `Manual conveyor ${this.state.robot.conveyorActive ? 'activated' : 'deactivated'}.`,
      'info'
    );
    this.notify(true);
  }

  emergencyStopManual() {
    this.state.manualInput.forward = false;
    this.state.manualInput.backward = false;
    this.state.manualInput.left = false;
    this.state.manualInput.right = false;
    this.state.robot.leftThrust = 0;
    this.state.robot.rightThrust = 0;
    this.state.robot.speed = 0;
    this.notify(true);
  }

  setSimSpeed(speed) {
    this.state.simSpeed = speed;
    this.notify(true);
  }

  updateSettings(partial) {
    Object.assign(this.state.settings, partial);
    this.notify(true);
  }

  updateSensors() {
    const s = this.state;
    s.sensors.lidar = scanLidar(s.robot, s.obstacles);
    s.sensors.camera = detectWaste(s.robot, s.waste);
    s.sensors.ultrasonic = scanUltrasonic(s.robot, s.obstacles);

    // Mark detected obstacles
    for (const obsId of s.sensors.lidar.detectedObstacleIds) {
      const obs = s.obstacles.find((o) => o.id === obsId);
      if (obs && !obs.detected) {
        obs.detected = true;
      }
    }

    // Mark detected waste
    for (const det of s.sensors.camera.detections) {
      const w = s.waste.find((item) => item.id === det.id);
      if (w && !w.detected) {
        w.detected = true;
      }
    }
  }

  step(rawDt) {
    const s = this.state;
    const clampedRaw = Math.min(rawDt, 0.05);
    const dt = clampedRaw * s.simSpeed;

    // Gentle idle bobbing even when paused/idle
    const timeSec = performance.now() * 0.001;
    s.robot.y = Math.sin(timeSec * 1.8) * 0.045;
    s.robot.roll = Math.sin(timeSec * 1.3) * 0.02;

    if (
      s.missionState === MISSION_STATES.IDLE ||
      s.missionState === MISSION_STATES.PAUSED ||
      s.missionState === MISSION_STATES.STOPPED ||
      s.missionState === MISSION_STATES.MISSION_COMPLETED
    ) {
      // Gentle solar charging at dock when idle/completed
      if (
        (s.missionState === MISSION_STATES.IDLE || s.missionState === MISSION_STATES.MISSION_COMPLETED) &&
        Math.hypot(s.robot.x - HOME_POSITION.x, s.robot.z - HOME_POSITION.z) < 4
      ) {
        s.battery.status = 'CHARGING AT DOCK';
        s.battery.percentage = Math.min(100, s.battery.percentage + clampedRaw * 0.8);
      }
      this.notify();
      return;
    }

    s.elapsedTime += dt;
    s.robot.lidarAngle = (s.robot.lidarAngle + dt * 5.5) % (Math.PI * 2);
    if (s.avoidanceCooldown > 0) s.avoidanceCooldown = Math.max(0, s.avoidanceCooldown - dt);

    // Update sensors against scene objects
    this.updateSensors();

    // Update processing & state machine
    if (s.mode === 'MANUAL') {
      this.stepManualControl(dt);
    } else {
      this.stepAutonomous(dt);
    }

    // Physics integration (differential thrust -> velocity & heading)
    this.stepPhysics(dt);

    // Battery & Energy simulation
    this.stepBattery(dt);

    // Update GPS & trajectory
    s.robot.gps = worldToGps(s.robot.x, s.robot.z);
    const distFromLast = Math.hypot(
      s.robot.x - s.lastTrajectoryPos.x,
      s.robot.z - s.lastTrajectoryPos.z
    );
    if (distFromLast > 0.9) {
      s.trajectory.push({ x: s.robot.x, z: s.robot.z });
      if (s.trajectory.length > 600) s.trajectory.shift();
      s.lastTrajectoryPos = { x: s.robot.x, z: s.robot.z };
    }

    this.notify();
  }

  stepManualControl(dt) {
    const s = this.state;
    const inp = s.manualInput;
    let thrust = 0;
    let steer = 0;
    if (inp.forward) thrust += 0.85;
    if (inp.backward) thrust -= 0.55;
    if (inp.left) steer += 0.65;
    if (inp.right) steer -= 0.65;

    s.robot.leftThrust = clamp(thrust + steer, -1, 1);
    s.robot.rightThrust = clamp(thrust - steer, -1, 1);
    s.robot.conveyorActive = inp.conveyorOverride;
    if (s.robot.conveyorActive) {
      s.robot.conveyorPhase = (s.robot.conveyorPhase + dt * 2.4) % 1;
      // Allow manual collection if near floating waste
      const nearby = s.waste.find(
        (w) => w.status === 'floating' && Math.hypot(w.x - s.robot.x, w.z - s.robot.z) < 2.6
      );
      if (nearby) {
        nearby.status = 'collected';
        s.storage.count += 1;
        s.storage.collectedTypes[nearby.type] += 1;
        s.storage.percentage = Math.round((s.storage.count / s.storage.capacity) * 100);
        this.addLog(`Manual collection: ${nearby.type} transferred to bin.`, 'success');
      }
    }

    s.processing = {
      stage: 'MANUAL OVERRIDE',
      activeNodes: ['TELEOP', 'THRUSTERS'],
      steeringCmd: steer > 0.1 ? 'TURN LEFT' : steer < -0.1 ? 'TURN RIGHT' : 'CENTER',
      thrusterCmd: `${Math.round(s.robot.leftThrust * 100)}% / ${Math.round(s.robot.rightThrust * 100)}%`,
      collectionCmd: s.robot.conveyorActive ? 'CONVEYOR ON' : 'STANDBY',
    };
  }

  stepAutonomous(dt) {
    const s = this.state;

    // 1. INITIALIZING
    if (s.missionState === MISSION_STATES.INITIALIZING) {
      s.initTimer -= dt;
      s.robot.leftThrust = 0;
      s.robot.rightThrust = 0;
      s.processing = {
        stage: 'SCANNING',
        activeNodes: ['ROS2_CORE', 'LIDAR_360', 'CV_NODE', 'GPS_EKF'],
        steeringCmd: 'HOLD',
        thrusterCmd: '0% / 0%',
        collectionCmd: 'STANDBY',
      };
      if (s.initTimer <= 0) {
        s.missionState = MISSION_STATES.DEPLOYING;
        this.addLog('Diagnostics nominal. Deploying from dock to cleaning zone.', 'info');
      }
      return;
    }

    // Check low battery or full storage -> trigger RTB
    const isReturning =
      s.missionState === MISSION_STATES.RETURNING_TO_BASE ||
      s.missionState === MISSION_STATES.DOCKING;

    if (!isReturning && s.missionState !== MISSION_STATES.COLLECTING) {
      if (s.storage.count >= s.storage.capacity) {
        s.missionState = MISSION_STATES.RETURNING_TO_BASE;
        s.activeWasteTargetId = null;
        this.addLog('Storage bin at 100% capacity. Initiating Return-to-Base.', 'warn');
      } else if (s.battery.percentage <= s.settings.lowBatteryThreshold) {
        s.missionState = MISSION_STATES.RETURNING_TO_BASE;
        s.activeWasteTargetId = null;
        this.addLog(`Battery low (${Math.round(s.battery.percentage)}%). Returning to base.`, 'warn');
      }
    }

    // 2. COLLECTING (conveyor + gripper transfer animation)
    if (s.missionState === MISSION_STATES.COLLECTING) {
      s.robot.leftThrust = 0.08;
      s.robot.rightThrust = 0.08;
      s.robot.conveyorActive = true;
      s.robot.conveyorPhase = (s.robot.conveyorPhase + dt * 2.5) % 1;
      s.collectTimer += dt;

      const targetWaste = s.waste.find((w) => w.id === s.collectingWasteId);
      if (targetWaste) {
        const progress = clamp(s.collectTimer / 2.2, 0, 1);
        targetWaste.collectProgress = progress;
        // Gripper closes at 0.25..0.65, opens after
        s.robot.gripperOpen = progress < 0.2 ? 1 : progress < 0.7 ? 0.15 : 1;

        if (progress >= 1) {
          targetWaste.status = 'collected';
          s.storage.count += 1;
          s.storage.collectedTypes[targetWaste.type] += 1;
          s.storage.percentage = Math.round((s.storage.count / s.storage.capacity) * 100);
          s.robot.conveyorActive = false;
          s.robot.gripperOpen = 1;
          s.collectingWasteId = null;
          s.activeWasteTargetId = null;
          this.addLog(
            `Waste transferred to storage (${s.storage.count}/${s.storage.capacity}).`,
            'success'
          );
          if (s.storage.count >= s.storage.capacity) {
            s.missionState = MISSION_STATES.RETURNING_TO_BASE;
            this.addLog('Storage bin full. Returning to dock.', 'warn');
          } else {
            s.missionState = MISSION_STATES.NAVIGATING;
            this.addLog('Cleaning route resumed.', 'info');
          }
        }
      } else {
        s.missionState = MISSION_STATES.NAVIGATING;
      }

      s.processing = {
        stage: 'COLLECTING',
        activeNodes: ['CV_NODE', 'CONVEYOR_CTRL', 'GRIPPER_ACTUATOR'],
        steeringCmd: 'HOLD ALIGN',
        thrusterCmd: '8% / 8%',
        collectionCmd: 'CONVEYOR + GRIPPER ACTIVE',
      };
      return;
    }

    // 3. Obstacle Avoidance Check (LiDAR forward cone + Ultrasonic)
    const forwardRays = s.sensors.lidar.rays.filter(
      (r) => r.hit && (r.localAngle < 0.52 || r.localAngle > Math.PI * 2 - 0.52)
    );
    let closestFrontHit = null;
    for (const r of forwardRays) {
      if (!closestFrontHit || r.distance < closestFrontHit.distance) {
        closestFrontHit = r;
      }
    }

    const obstacleDangerDist = 5.4;
    if (
      closestFrontHit &&
      closestFrontHit.distance < obstacleDangerDist &&
      s.missionState !== MISSION_STATES.AVOIDING_OBSTACLE &&
      s.missionState !== MISSION_STATES.DOCKING &&
      s.avoidanceCooldown <= 0
    ) {
      // Compute lateral detour waypoint perpendicular to heading
      const obs = s.sensors.lidar.nearestObstacle;
      const obsName = obs ? obs.label : 'Shoreline/Boundary';
      // Choose turn direction away from obstacle angle
      const isObstacleOnLeft = closestFrontHit.localAngle < Math.PI;
      const detourAngle = s.robot.heading + (isObstacleOnLeft ? -Math.PI / 2.2 : Math.PI / 2.2);
      const detourDist = 6.5;
      s.avoidanceWaypoint = {
        x: clamp(s.robot.x + Math.sin(detourAngle) * detourDist, -LAKE_RADIUS + 8, LAKE_RADIUS - 8),
        z: clamp(s.robot.z + Math.cos(detourAngle) * detourDist, -LAKE_RADIUS + 8, LAKE_RADIUS - 8),
        label: 'Avoidance Detour',
      };
      s.previousState = s.missionState;
      s.missionState = MISSION_STATES.AVOIDING_OBSTACLE;
      s.activeWasteTargetId = null;
      this.addLog(
        `LiDAR obstacle detected (${obsName} at ${closestFrontHit.distance.toFixed(1)}m). Calculating detour.`,
        'warn'
      );
    }

    // 4. AVOIDING_OBSTACLE
    if (s.missionState === MISSION_STATES.AVOIDING_OBSTACLE && s.avoidanceWaypoint) {
      const dist = this.steerTowards(s.avoidanceWaypoint.x, s.avoidanceWaypoint.z, 0.72);
      s.processing = {
        stage: 'AVOIDING OBSTACLE',
        activeNodes: ['LIDAR_360', 'ULTRASONIC', 'LOCAL_PLANNER'],
        steeringCmd: s.robot.leftThrust > s.robot.rightThrust ? 'EVADE RIGHT' : 'EVADE LEFT',
        thrusterCmd: `${Math.round(s.robot.leftThrust * 100)}% / ${Math.round(s.robot.rightThrust * 100)}%`,
        collectionCmd: 'STANDBY',
      };
      if (dist < 1.8) {
        s.avoidanceWaypoint = null;
        s.avoidanceCooldown = 1.6;
        s.missionState =
          s.previousState === MISSION_STATES.RETURNING_TO_BASE
            ? MISSION_STATES.RETURNING_TO_BASE
            : MISSION_STATES.NAVIGATING;
        this.addLog('Obstacle cleared. Rejoining planned trajectory.', 'info');
      }
      return;
    }

    // 5. RETURNING_TO_BASE & DOCKING
    if (s.missionState === MISSION_STATES.RETURNING_TO_BASE) {
      const dist = this.steerTowards(HOME_POSITION.x, HOME_POSITION.z, 0.85);
      s.processing = {
        stage: 'RETURNING TO BASE',
        activeNodes: ['GPS_EKF', 'GLOBAL_PLANNER', 'THRUSTERS'],
        steeringCmd: 'RTB HOME',
        thrusterCmd: `${Math.round(s.robot.leftThrust * 100)}% / ${Math.round(s.robot.rightThrust * 100)}%`,
        collectionCmd: 'SECURED',
      };
      if (dist < 3.0) {
        s.missionState = MISSION_STATES.DOCKING;
        this.addLog('Approaching docking station. Aligning for berth.', 'info');
      }
      return;
    }

    if (s.missionState === MISSION_STATES.DOCKING) {
      const dist = this.steerTowards(HOME_POSITION.x, HOME_POSITION.z, 0.38);
      s.processing = {
        stage: 'DOCKING',
        activeNodes: ['ULTRASONIC', 'DOCK_ALIGN'],
        steeringCmd: 'FINE BERTH',
        thrusterCmd: `${Math.round(s.robot.leftThrust * 100)}% / ${Math.round(s.robot.rightThrust * 100)}%`,
        collectionCmd: 'SECURED',
      };
      if (dist < 1.1) {
        s.robot.leftThrust = 0;
        s.robot.rightThrust = 0;
        s.robot.speed = 0;
        s.missionState = MISSION_STATES.MISSION_COMPLETED;
        this.addLog(
          `Docking complete. Mission finished: ${s.storage.count} waste items collected.`,
          'success'
        );
        this.notify(true);
      }
      return;
    }

    // 6. Check Camera for Waste Detection (when Deploying/Navigating/Approaching)
    const primaryDet = s.sensors.camera.primaryTarget;
    if (
      primaryDet &&
      primaryDet.distance < 12.5 &&
      s.storage.count < s.storage.capacity &&
      s.missionState !== MISSION_STATES.APPROACHING_WASTE
    ) {
      s.activeWasteTargetId = primaryDet.id;
      s.missionState = MISSION_STATES.APPROACHING_WASTE;
      this.addLog(
        `Camera detected ${primaryDet.label} (${Math.round(primaryDet.confidence * 100)}% conf) at ${primaryDet.distance.toFixed(1)}m.`,
        'info'
      );
    }

    // 7. APPROACHING_WASTE
    if (s.missionState === MISSION_STATES.APPROACHING_WASTE) {
      const targetWaste = s.waste.find(
        (w) => w.id === s.activeWasteTargetId && w.status === 'floating'
      );
      if (!targetWaste) {
        s.activeWasteTargetId = null;
        s.missionState = MISSION_STATES.NAVIGATING;
        return;
      }
      const dist = this.steerTowards(targetWaste.x, targetWaste.z, 0.68);
      s.processing = {
        stage: 'WASTE DETECTED',
        activeNodes: ['CV_NODE', 'TARGET_LOCK', 'LOCAL_PLANNER'],
        steeringCmd: 'TRACK TARGET',
        thrusterCmd: `${Math.round(s.robot.leftThrust * 100)}% / ${Math.round(s.robot.rightThrust * 100)}%`,
        collectionCmd: dist < 4.5 ? 'PRE-ARM CONVEYOR' : 'STANDBY',
      };
      if (dist < 2.2) {
        targetWaste.status = 'collecting';
        targetWaste.collectProgress = 0;
        s.collectingWasteId = targetWaste.id;
        s.collectTimer = 0;
        s.missionState = MISSION_STATES.COLLECTING;
        this.addLog(`Collection initiated for ${targetWaste.type}. Conveyor active.`, 'info');
      }
      return;
    }

    // 8. DEPLOYING or NAVIGATING along lawnmower waypoints
    const wp = s.waypoints[s.currentWaypointIndex];
    if (!wp) {
      s.missionState = MISSION_STATES.RETURNING_TO_BASE;
      this.addLog('Coverage pattern complete. Returning to dock.', 'success');
      return;
    }

    const dist = this.steerTowards(wp.x, wp.z, 0.85);
    if (s.missionState === MISSION_STATES.DEPLOYING && dist < 4.0) {
      s.missionState = MISSION_STATES.NAVIGATING;
      this.addLog('Entered cleaning sector. Executing boustrophedon sweep.', 'info');
    } else if (dist < 1.8) {
      s.currentWaypointIndex += 1;
      if (s.currentWaypointIndex >= s.waypoints.length) {
        s.missionState = MISSION_STATES.RETURNING_TO_BASE;
        this.addLog('All cleaning waypoints completed. Returning to base.', 'success');
      }
    }

    s.processing = {
      stage: s.missionState === MISSION_STATES.DEPLOYING ? 'PLANNING ROUTE' : 'MAPPING',
      activeNodes: ['SLAM_MAP', 'PATH_PLANNER', 'LIDAR_360', 'CV_NODE'],
      steeringCmd: wp.label,
      thrusterCmd: `${Math.round(s.robot.leftThrust * 100)}% / ${Math.round(s.robot.rightThrust * 100)}%`,
      collectionCmd: 'STANDBY',
    };
  }

  /**
   * Differential-thrust steering controller toward (tx, tz).
   * Returns remaining distance.
   */
  steerTowards(tx, tz, baseSpeed) {
    const s = this.state;
    const dx = tx - s.robot.x;
    const dz = tz - s.robot.z;
    const dist = Math.hypot(dx, dz);
    const desiredHeading = Math.atan2(dx, dz);
    const err = normalizeAngle(desiredHeading - s.robot.heading);

    // Proportional differential thrust
    const turnGain = clamp(err * 1.15, -0.75, 0.75);
    const forwardScale = Math.max(0.2, Math.cos(err));
    const fwd = baseSpeed * forwardScale * clamp(dist / 2.2, 0.35, 1);

    s.robot.leftThrust = clamp(fwd + turnGain, -1, 1);
    s.robot.rightThrust = clamp(fwd - turnGain, -1, 1);
    return dist;
  }

  stepPhysics(dt) {
    const r = this.state.robot;
    const maxSpeed = 3.8; // m/s
    const maxTurnRate = 1.65; // rad/s

    const targetLinear = ((r.leftThrust + r.rightThrust) / 2) * maxSpeed;
    const targetAngular = ((r.leftThrust - r.rightThrust) / 2) * maxTurnRate;

    // Smooth water inertia
    const accel = 1 - Math.exp(-3.2 * dt);
    r.speed += (targetLinear - r.speed) * accel;
    r.angularVel += (targetAngular - r.angularVel) * accel;

    r.heading = normalizeAngle(r.heading + r.angularVel * dt);

    const vx = Math.sin(r.heading) * r.speed;
    const vz = Math.cos(r.heading) * r.speed;

    const nextX = r.x + vx * dt;
    const nextZ = r.z + vz * dt;

    // Keep inside lake boundary
    const radialDist = Math.hypot(nextX, nextZ);
    const maxR = LAKE_RADIUS - 4.5;
    if (radialDist < maxR) {
      const stepDist = Math.hypot(nextX - r.x, nextZ - r.z);
      this.state.distanceTravelled += stepDist;
      r.x = nextX;
      r.z = nextZ;
    } else {
      r.speed *= 0.2;
    }

    // Subtle hydrodynamic pitch based on acceleration/speed
    r.pitch = -r.speed * 0.018;
  }

  stepBattery(dt) {
    const s = this.state;
    const r = s.robot;
    const thrustPower = (Math.abs(r.leftThrust) + Math.abs(r.rightThrust)) * 0.5;
    const conveyorPower = r.conveyorActive ? 0.35 : 0;
    const avionicsPower = 0.12;

    const totalDraw = avionicsPower + thrustPower * 0.85 + conveyorPower;
    const solarGain = 0.18; // Solar panel trickle charge
    const netDrainPerSec = (totalDraw - solarGain) * 0.12; // Tuned for demo pacing

    s.battery.currentDraw = Number((totalDraw * 12.5).toFixed(1));
    s.battery.solarInput = 2.2;
    s.battery.percentage = clamp(s.battery.percentage - netDrainPerSec * dt, 0, 100);
    s.battery.voltage = Number((21.6 + (s.battery.percentage / 100) * 3.8).toFixed(1));
    s.battery.status =
      s.battery.percentage <= s.settings.lowBatteryThreshold
        ? 'LOW BATTERY'
        : netDrainPerSec < 0
        ? 'SOLAR NET +'
        : 'DISCHARGING';

    const drainRate = Math.max(0.05, netDrainPerSec);
    s.battery.remainingMinutes = Math.round(s.battery.percentage / (drainRate * 60) * 10);
  }

  getUiSnapshot() {
    const s = this.state;
    const totalWaypoints = s.waypoints.length;
    const pathProgress =
      s.missionState === MISSION_STATES.MISSION_COMPLETED
        ? 100
        : Math.min(100, Math.round((s.currentWaypointIndex / Math.max(1, totalWaypoints)) * 100));

    return {
      missionState: s.missionState,
      mode: s.mode,
      simSpeed: s.simSpeed,
      elapsedTime: s.elapsedTime,
      elapsedFormatted: this.formatTime(s.elapsedTime),
      distanceTravelled: Number(s.distanceTravelled.toFixed(1)),
      pathProgress,
      robot: {
        x: Number(s.robot.x.toFixed(2)),
        z: Number(s.robot.z.toFixed(2)),
        headingDeg: Math.round(((s.robot.heading * 180) / Math.PI + 360) % 360),
        speed: Number(Math.abs(s.robot.speed).toFixed(2)),
        leftThrust: Math.round(s.robot.leftThrust * 100),
        rightThrust: Math.round(s.robot.rightThrust * 100),
        conveyorActive: s.robot.conveyorActive,
        gps: s.robot.gps,
      },
      battery: {
        percentage: Math.round(s.battery.percentage),
        voltage: s.battery.voltage,
        currentDraw: s.battery.currentDraw,
        solarInput: s.battery.solarInput,
        status: s.battery.status,
        remainingMinutes: s.battery.remainingMinutes,
      },
      storage: {
        ...s.storage,
        collectedTypes: { ...s.storage.collectedTypes },
      },
      sensors: {
        lidarMinDist: Number(s.sensors.lidar.minDistance.toFixed(2)),
        lidarPointsCount: s.sensors.lidar.pointCloud.length,
        lidarRays: s.sensors.lidar.rays,
        lidarPointCloud: s.sensors.lidar.pointCloud,
        cameraDetections: s.sensors.camera.detections,
        primaryTarget: s.sensors.camera.primaryTarget,
        ultrasonic: s.sensors.ultrasonic,
      },
      processing: { ...s.processing },
      wasteDetectedCount: s.waste.filter((w) => w.detected).length,
      totalWasteCount: s.waste.length,
      obstaclesDetectedCount: s.obstacles.filter((o) => o.detected).length,
      currentTargetLabel: s.activeWasteTargetId
        ? `Waste ${s.activeWasteTargetId.toUpperCase()}`
        : s.avoidanceWaypoint
        ? 'Avoidance Detour'
        : s.missionState === MISSION_STATES.RETURNING_TO_BASE || s.missionState === MISSION_STATES.DOCKING
        ? 'Dock Station'
        : s.waypoints[s.currentWaypointIndex]?.label || 'Dock Station',
      logs: [...s.logs],
      settings: { ...s.settings },
      mapData: {
        robotX: s.robot.x,
        robotZ: s.robot.z,
        robotHeading: s.robot.heading,
        homeX: HOME_POSITION.x,
        homeZ: HOME_POSITION.z,
        dockX: DOCK_POSITION.x,
        dockZ: DOCK_POSITION.z,
        waypoints: s.waypoints,
        currentWaypointIndex: s.currentWaypointIndex,
        avoidanceWaypoint: s.avoidanceWaypoint,
        trajectory: [...s.trajectory],
        waste: s.waste.map((w) => ({ id: w.id, x: w.x, z: w.z, status: w.status, type: w.type, detected: w.detected })),
        obstacles: s.obstacles.map((o) => ({ id: o.id, x: o.x, z: o.z, radius: o.radius, type: o.type, detected: o.detected })),
      },
    };
  }
}

export const simulationEngine = new SimulationEngine();
