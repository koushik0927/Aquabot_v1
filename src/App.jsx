import React, { useEffect, useState } from 'react';
import { CAMERA_MODES, MISSION_STATES } from './simulation/constants';
import { simulationEngine } from './simulation/SimulationEngine';
import { Scene } from './components/Scene';
import { LeftSensorPanel, RightMissionPanel } from './components/Dashboard';
import { BottomControlBar, SettingsModal, TopNavBar } from './components/Controls';
import { MissionReport } from './components/MissionReport';

export default function App() {
  const [snap, setSnap] = useState(() => simulationEngine.getUiSnapshot());
  const [cameraMode, setCameraMode] = useState(CAMERA_MODES.ORBIT);
  const [resetNonce, setResetNonce] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [reportDismissed, setReportDismissed] = useState(false);

  useEffect(() => {
    const unsub = simulationEngine.subscribe((nextSnap) => {
      setSnap(nextSnap);
      if (nextSnap.missionState !== MISSION_STATES.MISSION_COMPLETED) {
        setReportDismissed(false);
      }
    });
    return unsub;
  }, []);

  // Keyboard controls for Manual Mode (W/A/S/D + Space)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (simulationEngine.state.mode !== 'MANUAL') return;
      const k = e.key.toLowerCase();
      if (k === 'w') simulationEngine.setManualInput('forward', true);
      else if (k === 's') simulationEngine.setManualInput('backward', true);
      else if (k === 'a') simulationEngine.setManualInput('left', true);
      else if (k === 'd') simulationEngine.setManualInput('right', true);
      else if (e.code === 'Space') {
        e.preventDefault();
        simulationEngine.emergencyStopManual();
      }
    };
    const onKeyUp = (e) => {
      const k = e.key.toLowerCase();
      if (k === 'w') simulationEngine.setManualInput('forward', false);
      else if (k === 's') simulationEngine.setManualInput('backward', false);
      else if (k === 'a') simulationEngine.setManualInput('left', false);
      else if (k === 'd') simulationEngine.setManualInput('right', false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const showReport =
    snap.missionState === MISSION_STATES.MISSION_COMPLETED && !reportDismissed;

  return (
    <div className="app-shell">
      <TopNavBar
        snap={snap}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        onOpenSettings={() => setShowSettings(true)}
      />

      <main className="main-workspace">
        <LeftSensorPanel snap={snap} />

        <section className="viewport-container">
          <Scene
            cameraMode={cameraMode}
            resetNonce={resetNonce}
            showPlannedPath={snap.settings.showPlannedPath}
          />
          <div className="viewport-badge">
            <span>DIGITAL TWIN • 3D LAKE SIMULATION</span>
            <span>CAM: {cameraMode}</span>
          </div>
        </section>

        <RightMissionPanel snap={snap} />
      </main>

      <BottomControlBar
        snap={snap}
        cameraMode={cameraMode}
        onChangeCameraMode={setCameraMode}
        onResetCamera={() => {
          setCameraMode(CAMERA_MODES.ORBIT);
          setResetNonce((n) => n + 1);
        }}
      />

      {showSettings && (
        <SettingsModal snap={snap} onClose={() => setShowSettings(false)} />
      )}

      {showReport && (
        <MissionReport snap={snap} onClose={() => setReportDismissed(true)} />
      )}
    </div>
  );
}
