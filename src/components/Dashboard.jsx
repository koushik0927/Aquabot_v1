import React from 'react';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Camera,
  Cpu,
  MapPin,
  Navigation,
  Radar,
  Radio,
  Trash2,
} from 'lucide-react';
import { LidarView } from './LidarView';
import { CameraView } from './CameraView';
import { MissionMap } from './MissionMap';
import { MISSION_STATES } from '../simulation/constants';

export function LeftSensorPanel({ snap }) {
  const us = snap.sensors.ultrasonic;
  const isIdle = snap.missionState === MISSION_STATES.IDLE || snap.missionState === MISSION_STATES.STOPPED;

  return (
    <aside className="side-panel left-panel">
      <div className="panel-header">
        <Radar size={15} className="icon-cyan" />
        <span>SENSOR TELEMETRY</span>
        <span className={`status-pill ${isIdle ? 'pill-muted' : 'pill-active'}`}>
          {isIdle ? 'STANDBY' : 'LIVE'}
        </span>
      </div>

      {/* 1. LiDAR 360 */}
      <section className="panel-card">
        <div className="card-title-row">
          <span className="card-title">360° LiDAR SCANNER</span>
          <span className="mono-val cyan">{snap.sensors.lidarPointsCount} PTS</span>
        </div>
        <LidarView snap={snap} />
      </section>

      {/* 2. Forward AI Camera */}
      <section className="panel-card">
        <div className="card-title-row">
          <span className="card-title">
            <Camera size={12} /> FORWARD CV CAMERA
          </span>
          <span className="mono-val">
            {snap.sensors.cameraDetections.length > 0 ? 'LOCKED' : 'SCANNING'}
          </span>
        </div>
        <CameraView snap={snap} />
      </section>

      {/* 3. Ultrasonic Proximity */}
      <section className="panel-card">
        <div className="card-title-row">
          <span className="card-title">
            <Radio size={12} /> ULTRASONIC ARRAY
          </span>
          <span className={`mono-val ${us.anyWarning ? 'warn' : 'ok'}`}>
            {us.anyWarning ? 'PROXIMITY ALERT' : `MIN ${us.minDistance}m`}
          </span>
        </div>
        <div className="ultrasonic-grid">
          {Object.values(us.readings).map((ch) => (
            <div key={ch.label} className={`us-cell ${ch.warning ? 'us-warn' : ''}`}>
              <span className="us-lbl">{ch.label}</span>
              <span className="us-dist">{ch.distance.toFixed(1)}m</span>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Virtual GPS */}
      <section className="panel-card">
        <div className="card-title-row">
          <span className="card-title">
            <MapPin size={12} /> GPS LOCALIZATION
          </span>
          <span className="mono-val ok">FIX 3D</span>
        </div>
        <div className="kv-grid">
          <div className="kv-item">
            <span className="kv-k">LAT</span>
            <span className="kv-v">{snap.robot.gps.lat.toFixed(5)}°N</span>
          </div>
          <div className="kv-item">
            <span className="kv-k">LON</span>
            <span className="kv-v">{snap.robot.gps.lon.toFixed(5)}°E</span>
          </div>
          <div className="kv-item">
            <span className="kv-k">HDG</span>
            <span className="kv-v">{snap.robot.headingDeg}°</span>
          </div>
          <div className="kv-item">
            <span className="kv-k">POS</span>
            <span className="kv-v">
              {snap.robot.x}, {snap.robot.z}
            </span>
          </div>
        </div>
      </section>
    </aside>
  );
}

export function RightMissionPanel({ snap }) {
  const proc = snap.processing;
  const batPct = snap.battery.percentage;
  const batClass = batPct <= 25 ? 'bar-danger' : batPct <= 50 ? 'bar-warn' : 'bar-ok';
  const storePct = snap.storage.percentage;

  return (
    <aside className="side-panel right-panel">
      <div className="panel-header">
        <Activity size={15} className="icon-cyan" />
        <span>MISSION MONITOR</span>
        <span className="status-pill pill-cyan">{snap.missionState.replace(/_/g, ' ')}</span>
      </div>

      {/* Key Metrics */}
      <section className="panel-card">
        <div className="metrics-grid">
          <div className="metric-box">
            <span className="m-label">SPEED</span>
            <span className="m-val">{snap.robot.speed.toFixed(2)} m/s</span>
          </div>
          <div className="metric-box">
            <span className="m-label">DISTANCE</span>
            <span className="m-val">{snap.distanceTravelled} m</span>
          </div>
          <div className="metric-box">
            <span className="m-label">DETECTED</span>
            <span className="m-val cyan">
              {snap.wasteDetectedCount}/{snap.totalWasteCount}
            </span>
          </div>
          <div className="metric-box">
            <span className="m-label">COLLECTED</span>
            <span className="m-val ok">{snap.storage.count}</span>
          </div>
        </div>

        {/* Battery Bar */}
        <div className="progress-block">
          <div className="progress-head">
            <span>
              <BatteryCharging size={12} /> BATTERY ({snap.battery.voltage}V)
            </span>
            <span className="mono-val">
              {batPct}% • {snap.battery.status}
            </span>
          </div>
          <div className="progress-track">
            <div className={`progress-fill ${batClass}`} style={{ width: `${batPct}%` }} />
          </div>
        </div>

        {/* Storage Capacity Bar */}
        <div className="progress-block">
          <div className="progress-head">
            <span>
              <Trash2 size={12} /> STORAGE BIN ({snap.storage.count}/{snap.storage.capacity})
            </span>
            <span className="mono-val">{storePct}%</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill bar-cyan" style={{ width: `${storePct}%` }} />
          </div>
        </div>

        {/* Mission Progress */}
        <div className="progress-block">
          <div className="progress-head">
            <span>
              <Navigation size={12} /> ROUTE COVERAGE
            </span>
            <span className="mono-val">{snap.pathProgress}%</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill bar-ok" style={{ width: `${snap.pathProgress}%` }} />
          </div>
        </div>

        <div className="target-row">
          <span className="kv-k">TARGET:</span>
          <span className="mono-val cyan">{snap.currentTargetLabel}</span>
          {snap.sensors.ultrasonic.anyWarning && (
            <span className="warn-badge">
              <AlertTriangle size={11} /> OBSTACLE
            </span>
          )}
        </div>
      </section>

      {/* Tactical Mission Map */}
      <section className="panel-card">
        <div className="card-title-row">
          <span className="card-title">NAVIGATION & SLAM MAP</span>
          <span className="mono-val">{snap.obstaclesDetectedCount} OBS</span>
        </div>
        <MissionMap snap={snap} />
      </section>

      {/* Simulated ROS 2 Processing Pipeline */}
      <section className="panel-card">
        <div className="card-title-row">
          <span className="card-title">
            <Cpu size={12} /> ROS 2 PIPELINE (SIM)
          </span>
          <span className="mono-val cyan">{proc.stage}</span>
        </div>
        <div className="ros-pipeline">
          <div className="ros-col">
            <span className="ros-col-lbl">INPUT</span>
            <span className="ros-chip active">LiDAR</span>
            <span className="ros-chip active">CV Cam</span>
            <span className="ros-chip active">GPS/US</span>
          </div>
          <div className="ros-arrow">→</div>
          <div className="ros-col">
            <span className="ros-col-lbl">CORE</span>
            <span className={`ros-chip ${proc.activeNodes.includes('SLAM_MAP') ? 'lit' : ''}`}>
              SLAM
            </span>
            <span className={`ros-chip ${proc.activeNodes.includes('CV_NODE') ? 'lit' : ''}`}>
              Detect
            </span>
            <span
              className={`ros-chip ${
                proc.activeNodes.includes('LOCAL_PLANNER') ||
                proc.activeNodes.includes('PATH_PLANNER')
                  ? 'lit'
                  : ''
              }`}
            >
              Planner
            </span>
          </div>
          <div className="ros-arrow">→</div>
          <div className="ros-col">
            <span className="ros-col-lbl">OUTPUT</span>
            <span className="ros-out">{proc.thrusterCmd}</span>
            <span className="ros-out">{proc.collectionCmd}</span>
          </div>
        </div>
      </section>

      {/* Mission Event Log */}
      <section className="panel-card log-card">
        <div className="card-title-row">
          <span className="card-title">MISSION EVENT LOG</span>
          <span className="mono-val">{snap.logs.length}</span>
        </div>
        <div className="log-list">
          {[...snap.logs].reverse().map((entry, i) => (
            <div key={i} className={`log-item log-${entry.level}`}>
              <span className="log-time">[{entry.time}]</span>
              <span className="log-text">{entry.text}</span>
            </div>
          ))}
        </div>
      </section>
    </aside>
  );
}
