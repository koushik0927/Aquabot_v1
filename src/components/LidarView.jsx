import React, { useEffect, useRef } from 'react';
import { LIDAR_MAX_RANGE } from '../simulation/SensorSimulation';

export function LidarView({ snap }) {
  const canvasRef = useRef();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const maxR = Math.min(cx, cy) - 8;

    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = '#070b10';
    ctx.fillRect(0, 0, w, h);

    // Subtle engineering range rings
    ctx.strokeStyle = 'rgba(139, 155, 176, 0.18)';
    ctx.lineWidth = 1;
    [0.33, 0.66, 1.0].forEach((f) => {
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * f, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Crosshairs
    ctx.beginPath();
    ctx.moveTo(cx - maxR, cy);
    ctx.lineTo(cx + maxR, cy);
    ctx.moveTo(cx, cy - maxR);
    ctx.lineTo(cx, cy + maxR);
    ctx.stroke();

    // Draw LiDAR rays & hit points in robot-local frame (Forward = UP)
    const rays = snap.sensors.lidarRays || [];
    for (let i = 0; i < rays.length; i++) {
      const ray = rays[i];
      const normDist = Math.min(1, ray.distance / LIDAR_MAX_RANGE);
      const px = cx + Math.sin(ray.localAngle) * normDist * maxR;
      const py = cy - Math.cos(ray.localAngle) * normDist * maxR;

      ctx.strokeStyle = ray.hit ? 'rgba(56, 189, 248, 0.18)' : 'rgba(139, 155, 176, 0.05)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(px, py);
      ctx.stroke();

      if (ray.hit) {
        ctx.fillStyle = ray.distance < 6 ? '#ef4444' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(px, py, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Robot center icon
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx + 4, cy + 4);
    ctx.lineTo(cx - 4, cy + 4);
    ctx.closePath();
    ctx.fill();

    // Range label
    ctx.fillStyle = 'rgba(148, 163, 184, 0.8)';
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.fillText(`${LIDAR_MAX_RANGE}m`, cx + 4, cy - maxR + 10);
  }, [snap]);

  return (
    <div className="sensor-visual-box">
      <canvas ref={canvasRef} width={180} height={150} className="sensor-canvas" />
      <div className="sensor-overlay-tag">360° SCAN • MIN {snap.sensors.lidarMinDist}m</div>
    </div>
  );
}
