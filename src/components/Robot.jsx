import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { simulationEngine } from '../simulation/SimulationEngine';
import { MISSION_STATES } from '../simulation/constants';

/**
 * Generates a sculpted marine catamaran pontoon hull using extruded 2D side-profile
 * with beveled chines, tapered bow sheer, and transom stern.
 */
function createCatamaranHullGeometry(length = 3.55, width = 0.44, height = 0.44) {
  // Side profile in X-Y (will map X -> Z length, Y -> Y height, extrude along width)
  // Bow at +Z (+1.85), Stern at -Z (-1.70)
  const shape = new THREE.Shape();
  shape.moveTo(-1.7, -0.14); // Stern bottom
  shape.lineTo(1.05, -0.14); // Flat keel midbody
  shape.quadraticCurveTo(1.55, -0.11, 1.88, 0.14); // Curved bow forefoot up to stem
  shape.lineTo(1.82, 0.28); // Raised bow deck sheer
  shape.lineTo(-1.62, 0.24); // Main deck sheer line
  shape.lineTo(-1.7, 0.12); // Transom top
  shape.closePath();

  const extrudeSettings = {
    steps: 1,
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 3,
  };

  const geo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  // Center extrusion along Z first, then rotate so profile X -> +Z (forward)
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);

  // Taper the bow width cleanly in X for a realistic narrow marine entry
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    let xScale = 1.0;
    if (z > 0.6) {
      const t = Math.min(1, (z - 0.6) / 1.32);
      xScale = 1.0 - 0.78 * (t * t);
    } else if (z < -1.1) {
      const t = Math.min(1, (-1.1 - z) / 0.65);
      xScale = 1.0 - 0.22 * t;
    }
    // Slight V-chine taper near the keel
    if (y < -0.02) {
      xScale *= 0.86;
    }
    pos.setX(i, x * xScale);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a curved intake guide wing for the bow collector mouth.
 */
function createIntakeWingGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.45, -0.12);
  shape.lineTo(0.45, 0.2);
  shape.lineTo(0, 0.24);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function CatamaranHull({ side, hullGeo }) {
  // side: +1 (Port / +X) or -1 (Starboard / -X)
  const x = side * 0.94;
  return (
    <group position={[x, 0.04, 0]}>
      {/* Sculpted Marine Composite Upper Hull */}
      <mesh geometry={hullGeo} castShadow receiveShadow>
        <meshStandardMaterial
          color="#d9e0e7"
          roughness={0.42}
          metalness={0.08}
        />
      </mesh>

      {/* Anti-fouling Dark Underwater Lower Hull Skirt */}
      <mesh position={[0, -0.09, -0.08]} castShadow>
        <boxGeometry args={[0.46, 0.14, 3.02]} />
        <meshStandardMaterial color="#15202b" roughness={0.62} metalness={0.12} />
      </mesh>

      {/* Recessed Boot-Top Waterline Stripe */}
      <mesh position={[0, -0.01, 0.02]}>
        <boxGeometry args={[0.515, 0.032, 3.12]} />
        <meshStandardMaterial color="#0c4a6e" roughness={0.45} metalness={0.18} />
      </mesh>

      {/* Rubber Rub-Rail / Gunwale Bumper */}
      <mesh position={[side * 0.245, 0.21, 0.05]}>
        <boxGeometry args={[0.045, 0.055, 3.05]} />
        <meshStandardMaterial color="#1f2937" roughness={0.88} metalness={0.05} />
      </mesh>

      {/* Bow Mooring Cleat / Tow Eye */}
      <mesh position={[0, 0.3, 1.56]} castShadow>
        <boxGeometry args={[0.06, 0.05, 0.12]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.28} />
      </mesh>

      {/* Ultrasonic Sensor Housing (Front Bow) */}
      <group position={[-side * 0.14, 0.21, 1.55]} rotation={[0, -side * 0.35, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.042, 0.048, 0.07, 12]} />
          <meshStandardMaterial color="#1e293b" roughness={0.65} metalness={0.2} />
        </mesh>
        <mesh position={[0, 0, 0.036]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.028, 0.028, 0.015, 12]} />
          <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.3} />
        </mesh>
      </group>

      {/* Ultrasonic Sensor Housing (Lateral) */}
      <group position={[side * 0.26, 0.16, 0.1]} rotation={[0, 0, Math.PI / 2]}>
        <mesh>
          <cylinderGeometry args={[0.038, 0.042, 0.06, 12]} />
          <meshStandardMaterial color="#1e293b" roughness={0.65} metalness={0.2} />
        </mesh>
        <mesh position={[0, side * 0.032, 0]}>
          <cylinderGeometry args={[0.025, 0.025, 0.012, 12]} />
          <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.3} />
        </mesh>
      </group>
    </group>
  );
}

function StructuralDeck() {
  return (
    <group>
      {/* Main Transverse Aluminum Box-Section Crossbeams */}
      {[1.05, 0.32, -0.45, -1.25].map((bz, idx) => (
        <group key={idx} position={[0, 0.31, bz]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[1.92, 0.085, 0.14]} />
            <meshStandardMaterial color="#475569" metalness={0.72} roughness={0.38} />
          </mesh>
          {/* Bolted Hull Mounting Gussets */}
          {[-0.86, 0.86].map((gx, j) => (
            <mesh key={j} position={[gx, -0.03, 0]} castShadow>
              <boxGeometry args={[0.24, 0.06, 0.2]} />
              <meshStandardMaterial color="#334155" metalness={0.78} roughness={0.35} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Longitudinal Side Deck Stringers */}
      {[-0.72, 0.72].map((sx, idx) => (
        <mesh key={idx} position={[sx, 0.33, -0.1]} castShadow receiveShadow>
          <boxGeometry args={[0.1, 0.07, 2.5]} />
          <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.4} />
        </mesh>
      ))}

      {/* Non-Slip Walkable Side Deck Plates */}
      {[-0.84, 0.84].map((px, idx) => (
        <mesh key={idx} position={[px, 0.365, -0.15]} receiveShadow>
          <boxGeometry args={[0.3, 0.022, 2.35]} />
          <meshStandardMaterial color="#1e293b" roughness={0.85} metalness={0.15} />
        </mesh>
      ))}

      {/* Tubular Aluminum Safety Grab Rails */}
      {[-0.96, 0.96].map((rx, idx) => (
        <group key={idx} position={[rx, 0.48, -0.12]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.018, 0.018, 2.2, 8]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.28} />
          </mesh>
          {[-1.0, 0, 1.0].map((pz, k) => (
            <mesh key={k} position={[0, -0.08, pz]} castShadow>
              <cylinderGeometry args={[0.015, 0.015, 0.16, 8]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.28} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function SolarPanelArray() {
  // Two distinct PV modules mounted side-by-side in an angled aluminum rack
  const cells = useMemo(() => {
    const arr = [];
    for (let mod = 0; mod < 2; mod++) {
      const baseX = mod === 0 ? -0.37 : 0.37;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 3; c++) {
          arr.push({
            x: baseX + (c - 1) * 0.21,
            z: -0.52 + r * 0.32,
            key: `${mod}-${r}-${c}`,
          });
        }
      }
    }
    return arr;
  }, []);

  return (
    <group position={[0, 0.72, -0.15]}>
      {/* Main Aluminum Rack Subframe */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[1.5, 0.04, 1.44]} />
        <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.32} />
      </mesh>

      {/* Dark PV Backsheet / Seam Base */}
      <mesh position={[0, 0.022, 0]}>
        <boxGeometry args={[1.42, 0.01, 1.36]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.4} roughness={0.5} />
      </mesh>

      {/* Individual Monocrystalline Photovoltaic Cells */}
      {cells.map((c) => (
        <mesh key={c.key} position={[c.x, 0.03, c.z]}>
          <boxGeometry args={[0.195, 0.008, 0.295]} />
          <meshStandardMaterial
            color="#0b1d36"
            metalness={0.72}
            roughness={0.18}
          />
        </mesh>
      ))}

      {/* Module Center Divider Rail */}
      <mesh position={[0, 0.032, 0]}>
        <boxGeometry args={[0.04, 0.014, 1.42]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.28} />
      </mesh>

      {/* 4 Angled Mounting Stanchions & Foot Plates */}
      {[
        [-0.68, -0.58],
        [0.68, -0.58],
        [-0.68, 0.58],
        [0.68, 0.58],
      ].map(([sx, sz], i) => (
        <group key={i} position={[sx, -0.18, sz]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.026, 0.028, 0.35, 10]} />
            <meshStandardMaterial color="#64748b" metalness={0.82} roughness={0.3} />
          </mesh>
          <mesh position={[0, -0.17, 0]}>
            <boxGeometry args={[0.09, 0.025, 0.09]} />
            <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.35} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function Robot() {
  const rootRef = useRef();
  const lidarHeadRef = useRef();
  const leftPropRef = useRef();
  const rightPropRef = useRef();
  const leftGripperRef = useRef();
  const rightGripperRef = useRef();
  const frontRollerRef = useRef();
  const rearRollerRef = useRef();
  const slatsRef = useRef([]);
  const binFillRef = useRef();
  const lidarRaysGroupRef = useRef();
  const sternWashLeftRef = useRef();
  const sternWashRightRef = useRef();

  const hullGeo = useMemo(() => createCatamaranHullGeometry(), []);
  const wingGeo = useMemo(() => createIntakeWingGeometry(), []);

  const lidarLineGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(72 * 2 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  useFrame(({ clock }, delta) => {
    const s = simulationEngine.state;
    const r = s.robot;
    if (!rootRef.current) return;

    const t = clock.getElapsedTime();

    // Position & Orientation (robot sits naturally at waterline y = 0)
    rootRef.current.position.set(r.x, r.y - 0.02, r.z);
    rootRef.current.rotation.set(r.pitch, r.heading, r.roll);

    // LiDAR turret spin
    if (lidarHeadRef.current) {
      lidarHeadRef.current.rotation.y = r.lidarAngle;
    }

    // Thruster propellers spin proportional to commanded thrust
    const leftSpin = (r.leftThrust * 28 + (Math.abs(r.leftThrust) > 0.02 ? 1 : 0)) * delta;
    const rightSpin = (r.rightThrust * 28 + (Math.abs(r.rightThrust) > 0.02 ? 1 : 0)) * delta;
    if (leftPropRef.current) leftPropRef.current.rotation.z += leftSpin;
    if (rightPropRef.current) rightPropRef.current.rotation.z += rightSpin;

    // Movement-dependent stern thruster wash (dissipates completely when stationary)
    const speedNorm = Math.min(1, Math.abs(r.speed) / 3.4);
    const pulse = 0.92 + Math.sin(t * 14) * 0.08;
    if (sternWashLeftRef.current) {
      const thrustMag = Math.min(1, Math.abs(r.leftThrust));
      const active = speedNorm > 0.06 || thrustMag > 0.08;
      sternWashLeftRef.current.visible = active;
      if (active) {
        const len = (0.35 + speedNorm * 1.45) * pulse;
        sternWashLeftRef.current.scale.set(0.75 + speedNorm * 0.45, 1, len);
        sternWashLeftRef.current.material.opacity = Math.min(0.32, (speedNorm * 0.25 + thrustMag * 0.08));
      }
    }
    if (sternWashRightRef.current) {
      const thrustMag = Math.min(1, Math.abs(r.rightThrust));
      const active = speedNorm > 0.06 || thrustMag > 0.08;
      sternWashRightRef.current.visible = active;
      if (active) {
        const len = (0.35 + speedNorm * 1.45) * pulse;
        sternWashRightRef.current.scale.set(0.75 + speedNorm * 0.45, 1, len);
        sternWashRightRef.current.material.opacity = Math.min(0.32, (speedNorm * 0.25 + thrustMag * 0.08));
      }
    }

    // Conveyor rollers & moving belt slats
    if (r.conveyorActive) {
      if (frontRollerRef.current) frontRollerRef.current.rotation.x -= delta * 6.5;
      if (rearRollerRef.current) rearRollerRef.current.rotation.x -= delta * 6.5;
    }
    slatsRef.current.forEach((mesh, i) => {
      if (!mesh) return;
      const offset = ((i / 8) + r.conveyorPhase) % 1;
      // Conveyor spans local z = +1.42 (water intake) to z = +0.08 (bin chute)
      const z = 1.42 - offset * 1.34;
      const y = 0.02 + offset * 0.48;
      mesh.position.set(0, y, z);
    });

    // Articulated Front Gripper Arms
    const openAngle = 0.08 + r.gripperOpen * 0.42;
    if (leftGripperRef.current) leftGripperRef.current.rotation.y = -openAngle;
    if (rightGripperRef.current) rightGripperRef.current.rotation.y = openAngle;

    // Storage Bin Fill Level (synchronized with simulation storage.count)
    if (binFillRef.current) {
      const fillRatio = Math.max(0.03, s.storage.count / s.storage.capacity);
      binFillRef.current.scale.y = fillRatio;
      binFillRef.current.position.y = 0.16 + (fillRatio * 0.34) / 2;
      binFillRef.current.visible = s.storage.count > 0;
    }

    // LiDAR 360° Ray Visualization (origin matched to simulation center (x, z))
    if (lidarRaysGroupRef.current) {
      const active =
        s.settings.showLidarRays &&
        s.missionState !== MISSION_STATES.IDLE &&
        s.missionState !== MISSION_STATES.STOPPED;
      lidarRaysGroupRef.current.visible = active;
      if (active && s.sensors.lidar.rays.length === 72) {
        const posAttr = lidarLineGeo.attributes.position;
        const rays = s.sensors.lidar.rays;
        for (let i = 0; i < rays.length; i++) {
          const ray = rays[i];
          const lx = Math.sin(ray.localAngle) * ray.distance;
          const lz = Math.cos(ray.localAngle) * ray.distance;
          const idx = i * 6;
          posAttr.array[idx] = 0;
          posAttr.array[idx + 1] = 1.06;
          posAttr.array[idx + 2] = 0.18;
          posAttr.array[idx + 3] = lx;
          posAttr.array[idx + 4] = 0.15;
          posAttr.array[idx + 5] = lz;
        }
        posAttr.needsUpdate = true;
      }
    }
  });

  return (
    <group ref={rootRef}>
      {/* Twin Sculpted Catamaran Hulls */}
      <CatamaranHull side={1} hullGeo={hullGeo} />
      <CatamaranHull side={-1} hullGeo={hullGeo} />

      {/* Central Structural Aluminum Deck & Framing */}
      <StructuralDeck />

      {/* Two-Module Photovoltaic Solar Array */}
      <SolarPanelArray />

      {/* Front Skimmer & Sloped Conveyor Assembly */}
      <group>
        {/* Rubberized Conveyor Belt Surface */}
        <mesh position={[0, 0.25, 0.75]} rotation={[0.35, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.92, 0.06, 1.46]} />
          <meshStandardMaterial color="#18181b" roughness={0.88} metalness={0.08} />
        </mesh>

        {/* Stainless Side Channel Guides & Tension Plates */}
        {[-0.49, 0.49].map((cx, i) => (
          <mesh key={i} position={[cx, 0.32, 0.75]} rotation={[0.35, 0, 0]} castShadow>
            <boxGeometry args={[0.055, 0.16, 1.48]} />
            <meshStandardMaterial color="#64748b" metalness={0.78} roughness={0.32} />
          </mesh>
        ))}

        {/* Flared Bow Collection Guide Wings */}
        <mesh geometry={wingGeo} position={[0.58, 0.12, 1.56]} rotation={[0, -0.45, 0]} castShadow>
          <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.4} />
        </mesh>
        <mesh
          geometry={wingGeo}
          position={[-0.58, 0.12, 1.56]}
          rotation={[0, Math.PI + 0.45, 0]}
          castShadow
        >
          <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.4} />
        </mesh>

        {/* Conveyor Drive Motor Housing (Port Side) */}
        <mesh position={[0.56, 0.48, 0.14]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.055, 0.055, 0.14, 12]} />
          <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.4} />
        </mesh>

        {/* Front & Rear Conveyor Rollers */}
        <mesh ref={frontRollerRef} position={[0, 0.02, 1.42]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.055, 0.055, 0.9, 14]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.28} />
        </mesh>
        <mesh ref={rearRollerRef} position={[0, 0.5, 0.08]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.055, 0.055, 0.9, 14]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.28} />
        </mesh>

        {/* 8 Animated Rubber Cleat Slats */}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <mesh
            key={i}
            ref={(el) => (slatsRef.current[i] = el)}
            position={[0, 0.2, 0.8]}
          >
            <boxGeometry args={[0.86, 0.028, 0.045]} />
            <meshStandardMaterial color="#3f3f46" roughness={0.85} />
          </mesh>
        ))}
      </group>

      {/* Articulated Front Gripper / Skimmer Paddles */}
      <group position={[0.51, 0.12, 1.52]} ref={leftGripperRef}>
        <mesh position={[0, 0, 0.22]} castShadow>
          <boxGeometry args={[0.06, 0.11, 0.46]} />
          <meshStandardMaterial color="#0284c7" metalness={0.4} roughness={0.45} />
        </mesh>
      </group>
      <group position={[-0.51, 0.12, 1.52]} ref={rightGripperRef}>
        <mesh position={[0, 0, 0.22]} castShadow>
          <boxGeometry args={[0.06, 0.11, 0.46]} />
          <meshStandardMaterial color="#0284c7" metalness={0.4} roughness={0.45} />
        </mesh>
      </group>

      {/* Waste Storage Compartment (Central-Rear Hopper) */}
      <group position={[0, 0, -0.62]}>
        {/* Structural Outer Frame */}
        <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.04, 0.05, 0.98]} />
          <meshStandardMaterial color="#1e293b" roughness={0.75} metalness={0.2} />
        </mesh>
        {/* Perforated / Translucent Industrial Polymer Walls */}
        <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.0, 0.38, 0.94]} />
          <meshStandardMaterial
            color="#334155"
            transparent
            opacity={0.58}
            roughness={0.62}
            metalness={0.18}
          />
        </mesh>
        {/* Top Reinforcement Rim */}
        <mesh position={[0, 0.535, 0]}>
          <boxGeometry args={[1.04, 0.035, 0.98]} />
          <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.35} />
        </mesh>
        {/* Dynamic Waste Fill Volume */}
        <mesh ref={binFillRef} position={[0, 0.22, 0]} visible={false}>
          <boxGeometry args={[0.88, 0.34, 0.82]} />
          <meshStandardMaterial color="#4d7c0f" roughness={0.82} />
        </mesh>
      </group>

      {/* IP67 Central Avionics & Battery Enclosure */}
      <group position={[0, 0.44, 0.15]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.64, 0.22, 0.46]} />
          <meshStandardMaterial color="#1e293b" metalness={0.35} roughness={0.52} />
        </mesh>
        {/* Lid Flange */}
        <mesh position={[0, 0.115, 0]}>
          <boxGeometry args={[0.67, 0.025, 0.49]} />
          <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.35} />
        </mesh>
        {/* Telemetry Status Indicator LED Bar */}
        <mesh position={[0, 0.06, 0.232]}>
          <boxGeometry args={[0.24, 0.022, 0.015]} />
          <meshStandardMaterial color="#0ea5e9" emissive="#0284c7" emissiveIntensity={0.9} />
        </mesh>
      </group>

      {/* Raised Sensor Arch + 360° LiDAR Turret */}
      <group position={[0, 0.88, 0.18]}>
        {/* Aluminum Sensor Pedestal */}
        <mesh position={[0, -0.06, 0]} castShadow>
          <cylinderGeometry args={[0.055, 0.08, 0.2, 12]} />
          <meshStandardMaterial color="#64748b" metalness={0.78} roughness={0.32} />
        </mesh>
        {/* Pedestal Base Flange */}
        <mesh position={[0, -0.15, 0]}>
          <cylinderGeometry args={[0.11, 0.11, 0.025, 12]} />
          <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.35} />
        </mesh>
        {/* Rotating LiDAR Puck (VLP-16 style) */}
        <group ref={lidarHeadRef}>
          <mesh position={[0, 0.09, 0]} castShadow>
            <cylinderGeometry args={[0.13, 0.13, 0.15, 20]} />
            <meshStandardMaterial color="#1e293b" metalness={0.68} roughness={0.28} />
          </mesh>
          {/* Optical Band */}
          <mesh position={[0, 0.09, 0]}>
            <cylinderGeometry args={[0.134, 0.134, 0.065, 20]} />
            <meshStandardMaterial color="#090d16" metalness={0.9} roughness={0.12} />
          </mesh>
          {/* Top Cooling Cap */}
          <mesh position={[0, 0.17, 0]}>
            <cylinderGeometry args={[0.12, 0.13, 0.02, 20]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.26} />
          </mesh>
        </group>
      </group>

      {/* LiDAR 360° Ray Visualization */}
      <group ref={lidarRaysGroupRef}>
        <lineSegments geometry={lidarLineGeo}>
          <lineBasicMaterial color="#38bdf8" transparent opacity={0.22} />
        </lineSegments>
      </group>

      {/* Forward Stereo AI Camera Module with Sun Hood */}
      <group position={[0, 0.72, 0.78]}>
        <mesh castShadow>
          <boxGeometry args={[0.26, 0.11, 0.16]} />
          <meshStandardMaterial color="#1f2937" metalness={0.45} roughness={0.5} />
        </mesh>
        {/* Protective Sun Hood */}
        <mesh position={[0, 0.062, 0.03]}>
          <boxGeometry args={[0.28, 0.018, 0.2]} />
          <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.4} />
        </mesh>
        {/* Dual Stereo Lenses */}
        {[-0.065, 0.065].map((lx, i) => (
          <mesh key={i} position={[lx, 0, 0.085]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.028, 0.028, 0.025, 14]} />
            <meshStandardMaterial color="#0f172a" metalness={0.9} roughness={0.1} />
          </mesh>
        ))}
      </group>

      {/* GPS / GNSS Mast & Puck Antenna */}
      <group position={[-0.6, 0.88, -0.62]}>
        <mesh position={[0, 0.11, 0]} castShadow>
          <cylinderGeometry args={[0.018, 0.024, 0.36, 10]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.31, 0]} castShadow>
          <cylinderGeometry args={[0.085, 0.095, 0.045, 16]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.38} metalness={0.05} />
        </mesh>
      </group>

      {/* Rear Propulsion Assemblies (Port & Starboard Ducted Thrusters) */}
      {[
        { x: 0.94, ref: leftPropRef, washRef: sternWashLeftRef },
        { x: -0.94, ref: rightPropRef, washRef: sternWashRightRef },
      ].map((t, idx) => (
        <group key={idx} position={[t.x, -0.1, -1.68]}>
          {/* Transom Mounting Strut */}
          <mesh position={[0, 0.16, 0.06]} castShadow>
            <boxGeometry args={[0.055, 0.28, 0.14]} />
            <meshStandardMaterial color="#334155" metalness={0.78} roughness={0.32} />
          </mesh>
          {/* Kort Nozzle / Propeller Guard */}
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.155, 0.145, 0.24, 18, 1, true]} />
            <meshStandardMaterial
              color="#1e293b"
              metalness={0.65}
              roughness={0.4}
              side={THREE.DoubleSide}
            />
          </mesh>
          {/* Brushless Motor Pod & 3-Blade Propeller */}
          <group ref={t.ref}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.048, 0.042, 0.22, 12]} />
              <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.3} />
            </mesh>
            {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((ang, b) => (
              <mesh key={b} rotation={[0, 0, ang]} position={[0, 0, -0.04]}>
                <boxGeometry args={[0.23, 0.045, 0.016]} />
                <meshStandardMaterial color="#0284c7" metalness={0.45} roughness={0.35} />
              </mesh>
            ))}
          </group>
          {/* Movement-Dependent Stern Thruster Wash */}
          <mesh
            ref={t.washRef}
            position={[0, 0.11, -0.78]}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
          >
            <planeGeometry args={[0.36, 1.35]} />
            <meshBasicMaterial
              color="#d8ecf5"
              transparent
              opacity={0.2}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}
