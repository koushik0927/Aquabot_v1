import React from 'react';
import { CheckCircle2, RotateCcw, X } from 'lucide-react';
import { simulationEngine } from '../simulation/SimulationEngine';

export function MissionReport({ snap, onClose }) {
  const types = snap.storage.collectedTypes;

  return (
    <div className="modal-backdrop">
      <div className="modal-card report-card">
        <div className="modal-header">
          <div className="report-title">
            <CheckCircle2 size={18} className="icon-ok" />
            <span>MISSION COMPLETED — SUMMARY REPORT</span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="report-stats-grid">
            <div className="report-stat">
              <span className="m-label">DURATION</span>
              <span className="m-val">{snap.elapsedFormatted}</span>
            </div>
            <div className="report-stat">
              <span className="m-label">DISTANCE</span>
              <span className="m-val">{snap.distanceTravelled} m</span>
            </div>
            <div className="report-stat">
              <span className="m-label">WASTE COLLECTED</span>
              <span className="m-val ok">
                {snap.storage.count} / {snap.totalWasteCount}
              </span>
            </div>
            <div className="report-stat">
              <span className="m-label">BATTERY LEFT</span>
              <span className="m-val cyan">{snap.battery.percentage}%</span>
            </div>
          </div>

          <div className="report-breakdown">
            <div className="card-title">COLLECTED WASTE CLASSIFICATION</div>
            <div className="breakdown-grid">
              <div className="bd-item">
                <span>Plastic Bottles</span>
                <span className="mono-val cyan">{types.bottle}</span>
              </div>
              <div className="bd-item">
                <span>Plastic Bags</span>
                <span className="mono-val cyan">{types.bag}</span>
              </div>
              <div className="bd-item">
                <span>Aluminum Cans</span>
                <span className="mono-val cyan">{types.can}</span>
              </div>
              <div className="bd-item">
                <span>Floating Debris</span>
                <span className="mono-val cyan">{types.debris}</span>
              </div>
            </div>
          </div>

          <div className="report-actions">
            <button
              className="btn btn-primary"
              onClick={() => {
                simulationEngine.reset();
                onClose();
              }}
            >
              <RotateCcw size={14} /> RESET & NEW MISSION
            </button>
            <button className="btn btn-ghost" onClick={onClose}>
              CLOSE
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
