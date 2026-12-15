import React, { useEffect, useRef } from 'react';
import { LAKE_RADIUS } from '../simulation/constants';

export function MissionMap({ snap }) {
  const canvasRef = useRef();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = (Math.min(w, h) / 2 - 10) / LAKE_RADIUS;

    // World (x, z) -> Canvas (px, py)
    const toPx = (x, z) => ({
      x: cx + x * scale,
      y: cy - z * scale, // +Z (North) is UP
    });

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#070b10';
    ctx.fillRect(0, 0, w, h);

    // Subtle engineering coordinate grid
    ctx.strokeStyle = 'rgba(139, 155, 176, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = 20; gx < w; gx += 25) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 20; gy < h; gy += 25) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Lake boundary circle
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.5)';
    ctx.fillStyle = 'rgba(15, 36, 46, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, LAKE_RADIUS * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const md = snap.mapData;

    // Planned lawnmower route
    if (md.waypoints.length > 1) {
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.28)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      md.waypoints.forEach((wp, idx) => {
        const p = toPx(wp.x, wp.z);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Actual travelled trajectory
    if (md.trajectory.length > 1) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      md.trajectory.forEach((pt, idx) => {
        const p = toPx(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
    }

    // Dock / Home marker
    const home = toPx(md.homeX, md.homeZ);
    ctx.fillStyle = '#10b981';
    ctx.fillRect(home.x - 4, home.y - 4, 8, 8);

    // Obstacles
    md.obstacles.forEach((obs) => {
      const p = toPx(obs.x, obs.z);
      ctx.fillStyle = obs.detected ? '#ef4444' : 'rgba(239, 68, 68, 0.35)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(2.5, obs.radius * scale), 0, Math.PI * 2);
      ctx.fill();
    });

    // Floating waste
    md.waste.forEach((item) => {
      if (item.status === 'collected') return;
      const p = toPx(item.x, item.z);
      ctx.fillStyle = item.detected ? '#fbbf24' : 'rgba(251, 191, 36, 0.45)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    });

    // Avoidance waypoint
    if (md.avoidanceWaypoint) {
      const ap = toPx(md.avoidanceWaypoint.x, md.avoidanceWaypoint.z);
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(ap.x, ap.y, 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Robot pose
    const rp = toPx(md.robotX, md.robotZ);
    ctx.save();
    ctx.translate(rp.x, rp.y);
    ctx.rotate(md.robotHeading);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 4);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [snap]);

  return (
    <div className="sensor-visual-box">
      <canvas ref={canvasRef} width={220} height={150} className="sensor-canvas" />
      <div className="sensor-overlay-tag">TACTICAL SLAM MAP</div>
    </div>
  );
}
