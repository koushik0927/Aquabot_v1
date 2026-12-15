import React from 'react';

export function CameraView({ snap }) {
  const detections = snap.sensors.cameraDetections || [];

  return (
    <div className="camera-feed-box">
      {/* Simulated Water & Horizon Backdrop */}
      <div className="camera-sky" />
      <div className="camera-water" />

      {/* Center Reticle */}
      <div className="camera-reticle" />

      {/* Bounding Boxes from Live Simulation Detections */}
      {detections.map((det) => (
        <div
          key={det.id}
          className="cv-bbox"
          style={{
            left: `${det.bbox.x * 100}%`,
            top: `${det.bbox.y * 100}%`,
            width: `${det.bbox.w * 100}%`,
            height: `${det.bbox.h * 100}%`,
            borderColor: det.color,
          }}
        >
          <span className="cv-label" style={{ backgroundColor: det.color }}>
            {det.shortLabel} {Math.round(det.confidence * 100)}% • {det.distance}m
          </span>
        </div>
      ))}

      <div className="camera-hud-top">
        <span>CAM-01 • 76° FOV</span>
        <span className={detections.length > 0 ? 'hud-alert' : 'hud-ok'}>
          {detections.length > 0 ? `${detections.length} TARGET(S)` : 'CLEAR'}
        </span>
      </div>
      <div className="camera-hud-bottom">
        <span>SIMULATED CV</span>
        <span>640×480 @ 30FPS</span>
      </div>
    </div>
  );
}
