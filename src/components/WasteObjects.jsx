import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { simulationEngine } from '../simulation/SimulationEngine';

function WasteMesh({ type }) {
  if (type === 'bottle') {
    return (
      <group rotation={[Math.PI / 2, 0, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.13, 0.14, 0.52, 10]} />
          <meshStandardMaterial color="#38bdf8" transparent opacity={0.82} roughness={0.15} metalness={0.1} />
        </mesh>
        <mesh position={[0, 0.31, 0]}>
          <cylinderGeometry args={[0.06, 0.12, 0.12, 10]} />
          <meshStandardMaterial color="#bae6fd" transparent opacity={0.85} roughness={0.15} />
        </mesh>
        <mesh position={[0, 0.39, 0]}>
          <cylinderGeometry args={[0.065, 0.065, 0.07, 10]} />
          <meshStandardMaterial color="#0284c7" roughness={0.4} />
        </mesh>
      </group>
    );
  }
  if (type === 'can') {
    return (
      <group rotation={[Math.PI / 2, 0, 0.3]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.11, 0.11, 0.32, 12]} />
          <meshStandardMaterial color="#ef4444" metalness={0.75} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.165, 0]}>
          <cylinderGeometry args={[0.1, 0.1, 0.02, 12]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
        </mesh>
      </group>
    );
  }
  if (type === 'bag') {
    return (
      <group>
        <mesh castShadow scale={[1.2, 0.45, 1.0]}>
          <dodecahedronGeometry args={[0.24, 1]} />
          <meshStandardMaterial color="#f1f5f9" transparent opacity={0.88} roughness={0.65} />
        </mesh>
        <mesh position={[0.14, 0.04, 0.08]} scale={[0.7, 0.35, 0.6]}>
          <dodecahedronGeometry args={[0.18, 0]} />
          <meshStandardMaterial color="#cbd5e1" transparent opacity={0.85} roughness={0.7} />
        </mesh>
      </group>
    );
  }
  // general debris
  return (
    <group>
      <mesh castShadow rotation={[0.1, 0.4, 0.08]}>
        <boxGeometry args={[0.48, 0.12, 0.22]} />
        <meshStandardMaterial color="#d97706" roughness={0.85} />
      </mesh>
      <mesh position={[0.12, 0.05, -0.05]}>
        <boxGeometry args={[0.22, 0.1, 0.18]} />
        <meshStandardMaterial color="#fbbf24" roughness={0.7} />
      </mesh>
    </group>
  );
}

function SingleWasteItem({ index }) {
  const groupRef = useRef();
  const ringRef = useRef();

  useFrame(({ clock }) => {
    const item = simulationEngine.state.waste[index];
    const robot = simulationEngine.state.robot;
    if (!item || !groupRef.current) return;

    if (item.status === 'collected') {
      groupRef.current.visible = false;
      return;
    }

    groupRef.current.visible = true;
    const t = clock.getElapsedTime();

    if (item.status === 'floating') {
      const waveY =
        Math.sin(item.x * 0.24 + item.z * 0.16 + t * 1.1) * 0.045 +
        Math.sin(-item.x * 0.18 + item.z * 0.31 + t * 1.45) * 0.032;
      groupRef.current.position.set(
        item.x,
        -0.01 + waveY + Math.sin(t * 1.9 + index) * 0.018,
        item.z
      );
      groupRef.current.rotation.set(
        Math.sin(t * 1.4 + index) * 0.06,
        item.rotation + Math.sin(t * 0.4 + index) * 0.08,
        Math.cos(t * 1.3 + index) * 0.06
      );
      if (ringRef.current) {
        ringRef.current.visible = true;
        const pulse = 0.85 + ((t * 0.45 + index * 0.3) % 1) * 0.45;
        ringRef.current.scale.set(pulse, pulse, 1);
      }
    } else if (item.status === 'collecting') {
      // Animate smooth transfer from water -> front conveyor -> storage bin
      const p = item.collectProgress;
      const sinH = Math.sin(robot.heading);
      const cosH = Math.cos(robot.heading);
      // Local Z: from +1.55 (intake mouth) -> +0.2 (conveyor top) -> -0.55 (storage bin)
      // Local Y: from 0.05 -> 0.62 (top of conveyor) -> 0.38 (inside bin)
      const localZ = 1.55 - p * 2.1;
      const localY = p < 0.65 ? 0.06 + (p / 0.65) * 0.58 : 0.64 - ((p - 0.65) / 0.35) * 0.26;
      const wx = robot.x + sinH * localZ;
      const wz = robot.z + cosH * localZ;
      groupRef.current.position.set(wx, robot.y + localY, wz);
      groupRef.current.rotation.set(0, robot.heading, 0);
      if (ringRef.current) ringRef.current.visible = false;
    }
  });

  const item = simulationEngine.state.waste[index];
  if (!item) return null;

  return (
    <group ref={groupRef}>
      <WasteMesh type={item.type} />
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <ringGeometry args={[0.26, 0.29, 20]} />
        <meshBasicMaterial color="#cbd5e1" transparent opacity={0.14} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function WasteObjects() {
  const count = simulationEngine.state.waste.length;
  return (
    <group>
      {Array.from({ length: count }).map((_, idx) => (
        <SingleWasteItem key={idx} index={idx} />
      ))}
    </group>
  );
}
