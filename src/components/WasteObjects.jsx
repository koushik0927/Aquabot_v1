import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Clone, useGLTF } from '@react-three/drei';
import { simulationEngine } from '../simulation/SimulationEngine';

function WasteModel({ type, index, assets }) {
  if (type === 'bottle') {
    const useAlt = index % 2 === 1;
    const obj = useAlt ? assets.cleanerBottle.scene : assets.bleachBottle.scene;
    const scale = useAlt ? 2.0 : 1.7;
    return (
      <group rotation={[Math.PI / 2, 0, 0.25]} position={[0, 0.03, 0]} scale={scale}>
        <Clone object={obj} castShadow receiveShadow />
      </group>
    );
  }

  if (type === 'can') {
    return (
      <group rotation={[Math.PI / 2, 0.2, 0.4]} position={[0, 0.02, 0]} scale={2.2}>
        <Clone object={assets.canRusted.scene} castShadow receiveShadow />
      </group>
    );
  }

  if (type === 'bag') {
    return (
      <group position={[0, -0.15, 0]} rotation={[0.1, 0.5, -0.08]} scale={[0.85, 0.52, 0.82]}>
        <Clone object={assets.trashbag.scene} castShadow receiveShadow />
      </group>
    );
  }

  // General floating packaging / debris
  return (
    <group position={[0, 0.01, 0]} rotation={[0.05, 0.6, 0.04]} scale={2.3}>
      <Clone object={assets.foodCans.scene} castShadow receiveShadow />
    </group>
  );
}

function SingleWasteItem({ index, assets }) {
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
        Math.sin(item.x * 0.24 + item.z * 0.16 + t * 1.05) * 0.032 +
        Math.sin(-item.x * 0.18 + item.z * 0.31 + t * 1.38) * 0.024;
      groupRef.current.position.set(
        item.x,
        -0.015 + waveY + Math.sin(t * 1.85 + index) * 0.015,
        item.z
      );
      groupRef.current.rotation.set(
        Math.sin(t * 1.35 + index) * 0.055,
        item.rotation + Math.sin(t * 0.35 + index) * 0.07,
        Math.cos(t * 1.25 + index) * 0.055
      );
      if (ringRef.current) {
        ringRef.current.visible = true;
        const pulse = 0.85 + ((t * 0.4 + index * 0.3) % 1) * 0.4;
        ringRef.current.scale.set(pulse, pulse, 1);
      }
    } else if (item.status === 'collecting') {
      // Smoothly animate transfer from water -> front conveyor -> storage bin
      const p = item.collectProgress;
      const sinH = Math.sin(robot.heading);
      const cosH = Math.cos(robot.heading);
      const localZ = 1.55 - p * 2.1;
      const localY = p < 0.65 ? 0.05 + (p / 0.65) * 0.58 : 0.63 - ((p - 0.65) / 0.35) * 0.26;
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
      <WasteModel type={item.type} index={index} assets={assets} />
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]}>
        <ringGeometry args={[0.24, 0.27, 20]} />
        <meshBasicMaterial color="#cbd5e1" transparent opacity={0.11} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function WasteObjects() {
  const bleachBottle = useGLTF('/assets/waste/bottles/bleach_bottle/bleach_bottle_1k.gltf');
  const cleanerBottle = useGLTF('/assets/waste/bottles/multi_cleaner_bottle/multi_cleaner_bottle_1k.gltf');
  const canRusted = useGLTF('/assets/waste/cans/can_rusted/can_rusted_1k.gltf');
  const foodCans = useGLTF('/assets/waste/cans/russian_food_cans_01/russian_food_cans_01_1k.gltf');
  const trashbag = useGLTF('/assets/waste/plastic-bags/trashbag/trashbag_1k.gltf');

  const assets = useMemo(
    () => ({ bleachBottle, cleanerBottle, canRusted, foodCans, trashbag }),
    [bleachBottle, cleanerBottle, canRusted, foodCans, trashbag]
  );

  const count = simulationEngine.state.waste.length;
  return (
    <group>
      {Array.from({ length: count }).map((_, idx) => (
        <SingleWasteItem key={idx} index={idx} assets={assets} />
      ))}
    </group>
  );
}
