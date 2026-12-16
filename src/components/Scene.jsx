import React, { Component, Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Line, OrbitControls, Sky } from '@react-three/drei';
import * as THREE from 'three';
import { CAMERA_MODES } from '../simulation/constants';
import { simulationEngine } from '../simulation/SimulationEngine';
import { Lake } from './Lake';
import { Robot } from './Robot';
import { WasteObjects } from './WasteObjects';

class WebGLErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="webgl-fallback">
          <h3>3D Viewport Unavailable</h3>
          <p>WebGL context could not be initialized on this device.</p>
        </div>
      );
    }
    return this.props.children;
  }
}

function SimulationTicker() {
  useFrame((_, delta) => {
    simulationEngine.step(delta);
  });
  return null;
}

function CameraController({ cameraMode, resetNonce }) {
  const controlsRef = useRef();
  const { camera } = useThree();
  const prevRobotPos = useRef(new THREE.Vector3());

  useEffect(() => {
    const r = simulationEngine.state.robot;
    prevRobotPos.current.set(r.x, r.y, r.z);

    if (cameraMode === CAMERA_MODES.ORBIT) {
      camera.position.set(r.x - 6.8, 4.9, r.z - 8.2);
      if (controlsRef.current) {
        controlsRef.current.target.set(r.x + 0.5, 0.45, r.z + 1.2);
        controlsRef.current.update();
      }
    } else if (cameraMode === CAMERA_MODES.TOP) {
      camera.position.set(r.x, 38, r.z + 0.01);
      if (controlsRef.current) {
        controlsRef.current.target.set(r.x, 0, r.z);
        controlsRef.current.update();
      }
    } else if (cameraMode === CAMERA_MODES.FRONT) {
      const fx = r.x + Math.sin(r.heading) * 6.2;
      const fz = r.z + Math.cos(r.heading) * 6.2;
      camera.position.set(fx, 2.6, fz);
      if (controlsRef.current) {
        controlsRef.current.target.set(r.x, 0.55, r.z);
        controlsRef.current.update();
      }
    } else if (cameraMode === CAMERA_MODES.SIDE) {
      const sx = r.x + Math.cos(r.heading) * 6.8;
      const sz = r.z - Math.sin(r.heading) * 6.8;
      camera.position.set(sx, 2.8, sz);
      if (controlsRef.current) {
        controlsRef.current.target.set(r.x, 0.5, r.z);
        controlsRef.current.update();
      }
    } else if (cameraMode === CAMERA_MODES.FOLLOW) {
      const bx = r.x - Math.sin(r.heading) * 7.5;
      const bz = r.z - Math.cos(r.heading) * 7.5;
      camera.position.set(bx, 4.2, bz);
      if (controlsRef.current) {
        controlsRef.current.target.set(r.x, 0.55, r.z);
        controlsRef.current.update();
      }
    }
  }, [cameraMode, resetNonce, camera]);

  useFrame((_, delta) => {
    const r = simulationEngine.state.robot;
    if (!controlsRef.current) return;

    if (cameraMode === CAMERA_MODES.FOLLOW) {
      const desiredPos = new THREE.Vector3(
        r.x - Math.sin(r.heading) * 7.5,
        4.2,
        r.z - Math.cos(r.heading) * 7.5
      );
      camera.position.lerp(desiredPos, 1 - Math.exp(-3.5 * delta));
      controlsRef.current.target.lerp(new THREE.Vector3(r.x, 0.55, r.z), 1 - Math.exp(-5 * delta));
      controlsRef.current.update();
    } else if (cameraMode === CAMERA_MODES.TOP) {
      camera.position.lerp(new THREE.Vector3(r.x, 38, r.z + 0.01), 1 - Math.exp(-4 * delta));
      controlsRef.current.target.lerp(new THREE.Vector3(r.x, 0, r.z), 1 - Math.exp(-5 * delta));
      controlsRef.current.update();
    } else if (cameraMode === CAMERA_MODES.FRONT) {
      const desired = new THREE.Vector3(
        r.x + Math.sin(r.heading) * 6.2,
        2.6,
        r.z + Math.cos(r.heading) * 6.2
      );
      camera.position.lerp(desired, 1 - Math.exp(-4 * delta));
      controlsRef.current.target.lerp(new THREE.Vector3(r.x, 0.55, r.z), 1 - Math.exp(-5 * delta));
      controlsRef.current.update();
    } else if (cameraMode === CAMERA_MODES.SIDE) {
      const desired = new THREE.Vector3(
        r.x + Math.cos(r.heading) * 6.8,
        2.8,
        r.z - Math.sin(r.heading) * 6.8
      );
      camera.position.lerp(desired, 1 - Math.exp(-4 * delta));
      controlsRef.current.target.lerp(new THREE.Vector3(r.x, 0.5, r.z), 1 - Math.exp(-5 * delta));
      controlsRef.current.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={Math.PI / 2 - 0.04}
      minDistance={3.5}
      maxDistance={85}
    />
  );
}

function PlannedPathOverlay({ showPlannedPath }) {
  const points = useMemo(() => {
    const wps = simulationEngine.state.waypoints;
    return wps.map((w) => [w.x, 0.14, w.z]);
  }, []);

  if (!showPlannedPath || points.length < 2) return null;

  return (
    <Line
      points={points}
      color="#0ea5e9"
      lineWidth={1.1}
      dashed
      dashSize={0.7}
      gapSize={0.5}
      transparent
      opacity={0.32}
    />
  );
}

export function Scene({ cameraMode, resetNonce, showPlannedPath }) {
  return (
    <WebGLErrorBoundary>
      <Canvas
        shadows
        dpr={[1, 2]}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 0.96,
        }}
        camera={{ position: [-30.8, 4.9, -32.2], fov: 46, near: 0.2, far: 350 }}
      >
        <color attach="background" args={['#9dc3e2']} />
        <fogExp2 attach="fog" args={['#b4cfe3', 0.0028]} />

        <Sky
          sunPosition={[60, 52, 45]}
          turbidity={2.2}
          rayleigh={0.65}
          mieCoefficient={0.003}
          mieDirectionalG={0.82}
        />

        <Suspense fallback={null}>
          <Environment
            files="/assets/environment/hdri/lakeside_1k.hdr"
            environmentIntensity={0.75}
          />
        </Suspense>

        <ambientLight intensity={0.22} color="#dbeafe" />
        <hemisphereLight args={['#cde4f7', '#2f452e', 0.35]} />
        <directionalLight
          position={[55, 48, 40]}
          intensity={1.85}
          color="#fff9eb"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-65}
          shadow-camera-right={65}
          shadow-camera-top={65}
          shadow-camera-bottom={-65}
          shadow-camera-near={5}
          shadow-camera-far={180}
          shadow-bias={-0.0004}
        />

        <SimulationTicker />
        <CameraController cameraMode={cameraMode} resetNonce={resetNonce} />

        <Suspense fallback={null}>
          <Lake />
          <WasteObjects />
        </Suspense>
        <Robot />
        <PlannedPathOverlay showPlannedPath={showPlannedPath} />
      </Canvas>
    </WebGLErrorBoundary>
  );
}
