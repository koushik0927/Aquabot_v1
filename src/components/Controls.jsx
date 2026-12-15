import React from 'react';
import {
  Anchor,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Clock,
  Gamepad2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Square,
  X,
} from 'lucide-react';
import { CAMERA_MODES, MISSION_STATES } from '../simulation/constants';
import { simulationEngine } from '../simulation/SimulationEngine';

export function TopNavBar({ snap, isFullscreen, onToggleFullscreen, onOpenSettings }) {
  return (
    <header className="top-bar">
      <div className="brand-group">
        <div className="brand-icon">
          <Anchor size={18} />
        </div>
        <div>
          <div className="brand-title">AQUABOT</div>
          <div className="brand-sub">AUTONOMOUS SURFACE CLEANING SYSTEM</div>
        </div>
      </div>

      <div className="top-status-group">
        <div className="top-pill">
          <span className="pill-label">MODE</span>
          <span className={`pill-value ${snap.mode === 'MANUAL' ? 'warn' : 'cyan'}`}>
            {snap.mode}
          </span>
        </div>
        <div className="top-pill">
          <span className="pill-label">MISSION</span>
          <span className="pill-value ok">{snap.missionState.replace(/_/g, ' ')}</span>
        </div>
        <div className="top-pill">
          <Clock size={13} className="icon-cyan" />
          <span className="pill-value mono">{snap.elapsedFormatted}</span>
        </div>
      </div>

      <div className="top-actions">
        <button className="icon-btn" onClick={onOpenSettings} title="Simulation Settings">
          <Settings size={16} />
        </button>
        <button
          className="icon-btn"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Exit Fullscreen' : 'Presentation Fullscreen'}
        >
          {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
      </div>
    </header>
  );
}

export function BottomControlBar({
  snap,
  cameraMode,
  onChangeCameraMode,
  onResetCamera,
}) {
  const isPaused = snap.missionState === MISSION_STATES.PAUSED;
  const isRunning =
    snap.missionState !== MISSION_STATES.IDLE &&
    snap.missionState !== MISSION_STATES.STOPPED &&
    snap.missionState !== MISSION_STATES.PAUSED &&
    snap.missionState !== MISSION_STATES.MISSION_COMPLETED;

  return (
    <footer className="bottom-bar">
      {/* Mission Lifecycle Controls */}
      <div className="ctrl-group">
        {!isRunning && !isPaused ? (
          <button
            className="btn btn-primary"
            onClick={() => simulationEngine.startMission()}
          >
            <Play size={14} /> START MISSION
          </button>
        ) : isPaused ? (
          <button
            className="btn btn-primary"
            onClick={() => simulationEngine.resumeMission()}
          >
            <Play size={14} /> RESUME
          </button>
        ) : (
          <button
            className="btn btn-warn"
            onClick={() => simulationEngine.pauseMission()}
          >
            <Pause size={14} /> PAUSE
          </button>
        )}

        <button
          className="btn btn-danger"
          onClick={() => simulationEngine.stopMission()}
          disabled={
            snap.missionState === MISSION_STATES.IDLE ||
            snap.missionState === MISSION_STATES.STOPPED
          }
        >
          <Square size={13} /> STOP
        </button>

        <button className="btn btn-ghost" onClick={() => simulationEngine.reset()}>
          <RotateCcw size={13} /> RESET
        </button>
      </div>

      {/* Mode & Manual Teleop Controls */}
      <div className="ctrl-group">
        <button
          className={`btn ${snap.mode === 'MANUAL' ? 'btn-warn' : 'btn-ghost'}`}
          onClick={() =>
            simulationEngine.setMode(snap.mode === 'AUTONOMOUS' ? 'MANUAL' : 'AUTONOMOUS')
          }
        >
          <Gamepad2 size={14} /> {snap.mode === 'MANUAL' ? 'MANUAL (WASD)' : 'AUTONOMOUS'}
        </button>

        {snap.mode === 'MANUAL' && (
          <div className="manual-pad">
            <button
              className="pad-btn"
              onMouseDown={() => simulationEngine.setManualInput('forward', true)}
              onMouseUp={() => simulationEngine.setManualInput('forward', false)}
              onMouseLeave={() => simulationEngine.setManualInput('forward', false)}
              title="Forward (W)"
            >
              <ArrowUp size={13} />
            </button>
            <button
              className="pad-btn"
              onMouseDown={() => simulationEngine.setManualInput('left', true)}
              onMouseUp={() => simulationEngine.setManualInput('left', false)}
              onMouseLeave={() => simulationEngine.setManualInput('left', false)}
              title="Turn Left (A)"
            >
              <ArrowLeft size={13} />
            </button>
            <button
              className="pad-btn"
              onMouseDown={() => simulationEngine.setManualInput('backward', true)}
              onMouseUp={() => simulationEngine.setManualInput('backward', false)}
              onMouseLeave={() => simulationEngine.setManualInput('backward', false)}
              title="Reverse (S)"
            >
              <ArrowDown size={13} />
            </button>
            <button
              className="pad-btn"
              onMouseDown={() => simulationEngine.setManualInput('right', true)}
              onMouseUp={() => simulationEngine.setManualInput('right', false)}
              onMouseLeave={() => simulationEngine.setManualInput('right', false)}
              title="Turn Right (D)"
            >
              <ArrowRight size={13} />
            </button>
            <button
              className={`btn btn-sm ${snap.robot.conveyorActive ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => simulationEngine.toggleManualConveyor()}
            >
              CONVEYOR
            </button>
          </div>
        )}
      </div>

      {/* Simulation Speed */}
      <div className="ctrl-group">
        <span className="ctrl-label">SPEED</span>
        {[0.5, 1, 2, 4].map((spd) => (
          <button
            key={spd}
            className={`btn btn-sm ${snap.simSpeed === spd ? 'btn-cyan' : 'btn-ghost'}`}
            onClick={() => simulationEngine.setSimSpeed(spd)}
          >
            {spd}x
          </button>
        ))}
      </div>

      {/* Camera Views */}
      <div className="ctrl-group">
        <Camera size={13} className="icon-cyan" />
        {[
          { id: CAMERA_MODES.ORBIT, label: 'Orbit' },
          { id: CAMERA_MODES.FOLLOW, label: 'Follow' },
          { id: CAMERA_MODES.TOP, label: 'Top' },
          { id: CAMERA_MODES.FRONT, label: 'Front' },
          { id: CAMERA_MODES.SIDE, label: 'Side' },
        ].map((cam) => (
          <button
            key={cam.id}
            className={`btn btn-sm ${cameraMode === cam.id ? 'btn-cyan' : 'btn-ghost'}`}
            onClick={() => onChangeCameraMode(cam.id)}
          >
            {cam.label}
          </button>
        ))}
        <button className="btn btn-sm btn-ghost" onClick={onResetCamera} title="Reset Camera">
          <RotateCcw size={12} />
        </button>
      </div>
    </footer>
  );
}

export function SettingsModal({ snap, onClose }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>SIMULATION SETTINGS</span>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <label className="setting-row">
            <span>Show 3D LiDAR Scan Rays</span>
            <input
              type="checkbox"
              checked={snap.settings.showLidarRays}
              onChange={(e) =>
                simulationEngine.updateSettings({ showLidarRays: e.target.checked })
              }
            />
          </label>
          <label className="setting-row">
            <span>Show Planned Cleaning Path</span>
            <input
              type="checkbox"
              checked={snap.settings.showPlannedPath}
              onChange={(e) =>
                simulationEngine.updateSettings({ showPlannedPath: e.target.checked })
              }
            />
          </label>
          <label className="setting-row">
            <span>Low Battery RTB Threshold ({snap.settings.lowBatteryThreshold}%)</span>
            <input
              type="range"
              min={10}
              max={40}
              value={snap.settings.lowBatteryThreshold}
              onChange={(e) =>
                simulationEngine.updateSettings({
                  lowBatteryThreshold: Number(e.target.value),
                })
              }
            />
          </label>
        </div>
      </div>
    </div>
  );
}
