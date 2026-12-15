import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DOCK_POSITION, INITIAL_OBSTACLES, LAKE_RADIUS } from '../simulation/constants';
import { simulationEngine } from '../simulation/SimulationEngine';

const waterVertexShader = /* glsl */ `
  uniform float uTime;
  uniform vec2 uRobotPos;
  uniform float uRobotHeading;
  uniform float uRobotSpeed;
  varying vec3 vWorldPos;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vec2 p = worldPosition.xz;

    // Overlapping directional freshwater lake swells (calm amplitude)
    float w1 = sin(dot(p, vec2(0.24, 0.16)) + uTime * 1.1) * 0.045;
    float w2 = sin(dot(p, vec2(-0.18, 0.31)) + uTime * 1.45) * 0.032;
    float w3 = sin(dot(p, vec2(0.42, -0.27)) + uTime * 1.85) * 0.018;
    float w4 = cos(dot(p, vec2(-0.55, -0.45)) - uTime * 2.2) * 0.012;

    // Velocity-dependent Kelvin wake behind robot
    vec2 rel = p - uRobotPos;
    float sinH = sin(uRobotHeading);
    float cosH = cos(uRobotHeading);
    float along = rel.x * sinH + rel.y * cosH;
    float lat = rel.x * cosH - rel.y * sinH;

    float speedFactor = smoothstep(0.08, 1.6, uRobotSpeed);
    float wake = 0.0;
    if (along < 1.8 && along > -12.0 && abs(lat) < 6.5) {
      float behind = max(0.0, 1.5 - along);
      float vLine = abs(abs(lat) - (0.94 + behind * 0.34));
      float envelope = exp(-vLine * 1.4) * exp(-behind * 0.22);
      wake = sin(behind * 3.8 - uTime * 6.5) * 0.038 * envelope * speedFactor;
    }

    worldPosition.y += w1 + w2 + w3 + w4 + wake;
    vWorldPos = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const waterFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec2 uRobotPos;
  uniform float uRobotHeading;
  uniform float uRobotSpeed;
  uniform vec3 uSunDir;
  varying vec3 vWorldPos;

  // Multi-directional wave height derivative helper for crisp natural normals
  vec2 waveGrad(vec2 p, float t) {
    vec2 g = vec2(0.0);
    // Low-frequency lake swells
    g += vec2(0.24, 0.16) * cos(dot(p, vec2(0.24, 0.16)) + t * 1.1) * 0.035;
    g += vec2(-0.18, 0.31) * cos(dot(p, vec2(-0.18, 0.31)) + t * 1.45) * 0.028;
    g += vec2(0.42, -0.27) * cos(dot(p, vec2(0.42, -0.27)) + t * 1.85) * 0.020;
    // Medium wind chop
    g += vec2(1.15, 0.85) * cos(dot(p, vec2(1.15, 0.85)) + t * 2.4) * 0.014;
    g += vec2(-0.95, 1.35) * cos(dot(p, vec2(-0.95, 1.35)) - t * 2.8) * 0.012;
    // Fine capillary ripples
    g += vec2(2.8, -2.1) * cos(dot(p, vec2(2.8, -2.1)) + t * 3.6) * 0.008;
    g += vec2(-2.4, -3.1) * cos(dot(p, vec2(-2.4, -3.1)) + t * 4.1) * 0.007;
    return g;
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float r = length(p);

    // Robot-local coordinates for realistic hull-water & wake interaction
    vec2 rel = p - uRobotPos;
    float sinH = sin(uRobotHeading);
    float cosH = cos(uRobotHeading);
    float along = rel.x * sinH + rel.y * cosH;
    float lat = rel.x * cosH - rel.y * sinH;

    vec2 grad = waveGrad(p, uTime);

    // Subtle local hull ripples (gentle meniscus even at rest, stronger when moving)
    float speedFactor = smoothstep(0.06, 1.6, uRobotSpeed);
    float hullDistPort = length(vec2((lat - 0.94) * 2.4, clamp(along, -1.65, 1.75) - along));
    float hullDistStbd = length(vec2((lat + 0.94) * 2.4, clamp(along, -1.65, 1.75) - along));
    float hullDist = min(hullDistPort, hullDistStbd);

    float hullMeniscus = exp(-hullDist * 4.8) * 0.18;
    float hullRipple = exp(-hullDist * 2.2) * sin(hullDist * 14.0 - uTime * 3.2) * (0.012 + 0.024 * speedFactor);
    grad += normalize(rel + vec2(0.0001)) * hullRipple;

    // Velocity-dependent Kelvin V-wake & stern thruster turbulence
    float wakeFoam = 0.0;
    if (along < 1.85 && along > -13.0 && abs(lat) < 7.0) {
      float behind = max(0.0, 1.6 - along);
      float armOffset = 0.94 + behind * 0.34;
      float vArm = exp(-abs(abs(lat) - armOffset) * 2.6) * exp(-behind * 0.24);
      float bowCrest = exp(-length(vec2(abs(lat) - 0.94, along - 1.72)) * 2.8);
      float sternWash = (exp(-abs(lat - 0.94) * 3.8) + exp(-abs(lat + 0.94) * 3.8)) *
                        smoothstep(0.5, -1.6, along) * exp(-max(0.0, -1.5 - along) * 0.38);

      float ripplePattern = 0.55 + 0.45 * sin(behind * 5.2 - uTime * 8.5 + lat * 2.0);
      wakeFoam = (vArm * 0.26 * ripplePattern + bowCrest * 0.28 + sternWash * 0.32) * speedFactor;
      grad += vec2(sinH, cosH) * vArm * 0.03 * speedFactor;
    }

    vec3 normal = normalize(vec3(-grad.x, 1.0, -grad.y));
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndotv = max(dot(viewDir, normal), 0.0);

    // Schlick Fresnel for realistic grazing-angle sky reflection
    float fresnel = 0.02 + 0.98 * pow(1.0 - ndotv, 4.2);

    // Natural freshwater lake palette (deep slate-teal to shallow olive-teal)
    vec3 deepLake = vec3(0.032, 0.125, 0.165);
    vec3 shallowLake = vec3(0.075, 0.225, 0.245);
    vec3 skyReflect = vec3(0.52, 0.68, 0.78);

    float depthMix = smoothstep(53.5, 16.0, r);
    vec3 baseWater = mix(shallowLake, deepLake, depthMix);
    vec3 waterCol = mix(baseWater, skyReflect, clamp(fresnel * 0.52, 0.0, 0.62));

    // Controlled natural sunlight glints (no oversized white blotches)
    vec3 halfVec = normalize(uSunDir + viewDir);
    float ndoth = max(dot(normal, halfVec), 0.0);
    float tightGlint = pow(ndoth, 240.0) * 0.55;
    float softSheen = pow(ndoth, 36.0) * 0.055;
    waterCol += vec3(1.0, 0.97, 0.90) * (tightGlint + softSheen);

    // Subtle shoreline foam & sediment blending
    float shoreBlend = smoothstep(49.5, 53.8, r);
    float shoreFoam = shoreBlend * (0.14 + 0.1 * sin(p.x * 0.9 + p.y * 0.7 + uTime * 1.8));
    vec3 foamCol = vec3(0.76, 0.84, 0.86);
    waterCol = mix(waterCol, foamCol, clamp(wakeFoam + hullMeniscus * 0.35 + shoreFoam, 0.0, 0.55));

    // Distance atmospheric blend toward horizon
    float fogFactor = smoothstep(65.0, 140.0, length(vWorldPos.xz - cameraPosition.xz));
    waterCol = mix(waterCol, vec3(0.58, 0.71, 0.80), fogFactor * 0.55);

    // Soft shoreline alpha fade into sandy/grass bank
    float alpha = mix(0.95, 0.65, smoothstep(51.5, 54.8, r));
    gl_FragColor = vec4(waterCol, alpha);
  }
`;

function ShorelineTerrain() {
  const geo = useMemo(() => {
    const g = new THREE.RingGeometry(LAKE_RADIUS - 3.5, 145, 96, 18);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      if (r > LAKE_RADIUS - 1.5) {
        const t = (r - (LAKE_RADIUS - 1.5)) / 90;
        const hill =
          Math.sin(x * 0.05) * Math.cos(z * 0.05) * 4.5 * t +
          Math.sin(x * 0.12 + z * 0.09) * 1.4 * t +
          t * 6.5;
        pos.setY(i, Math.max(-0.18, hill));
      } else {
        pos.setY(i, -0.45);
      }
    }
    g.computeVertexNormals();
    return g;
  }, []);

  return (
    <mesh geometry={geo} receiveShadow>
      <meshStandardMaterial color="#3c563a" roughness={0.94} metalness={0.02} />
    </mesh>
  );
}

function Trees() {
  const trees = useMemo(() => {
    const list = [];
    for (let i = 0; i < 42; i++) {
      const angle = (i / 42) * Math.PI * 2 + (i % 3) * 0.06;
      if (Math.abs(angle - Math.atan2(DOCK_POSITION.z, DOCK_POSITION.x)) < 0.25) continue;
      const radius = LAKE_RADIUS + 4 + (i % 5) * 4.2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const scale = 0.85 + (i % 4) * 0.25;
      list.push({ x, z, scale, key: i });
    }
    return list;
  }, []);

  return (
    <group>
      {trees.map((t) => (
        <group key={t.key} position={[t.x, 0.8, t.z]} scale={t.scale}>
          <mesh position={[0, 1.4, 0]} castShadow>
            <cylinderGeometry args={[0.25, 0.4, 2.8, 7]} />
            <meshStandardMaterial color="#4a382a" roughness={0.92} />
          </mesh>
          <mesh position={[0, 3.6, 0]} castShadow>
            <coneGeometry args={[1.9, 3.6, 8]} />
            <meshStandardMaterial color="#2b4b30" roughness={0.88} />
          </mesh>
          <mesh position={[0, 5.2, 0]} castShadow>
            <coneGeometry args={[1.4, 2.8, 8]} />
            <meshStandardMaterial color="#325737" roughness={0.88} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function DockStation() {
  // Compact, realistic modular floating pontoon dock that supports the scene without dominating foreground
  const planks = useMemo(() => {
    const arr = [];
    for (let i = 0; i < 11; i++) {
      arr.push(-1.4 + i * 0.28);
    }
    return arr;
  }, []);

  return (
    <group position={[DOCK_POSITION.x, 0, DOCK_POSITION.z]}>
      {/* Submerged HDPE Flotation Pontoons */}
      {[-1.55, 0, 1.55].map((px, i) => (
        <mesh key={i} position={[px, 0.04, 0]} castShadow>
          <boxGeometry args={[0.42, 0.24, 3.0]} />
          <meshStandardMaterial color="#181e26" roughness={0.78} metalness={0.1} />
        </mesh>
      ))}

      {/* Galvanized Steel Perimeter Frame */}
      <mesh position={[0, 0.2, 0]} receiveShadow>
        <boxGeometry args={[4.1, 0.1, 3.1]} />
        <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.42} />
      </mesh>

      {/* Weathered Composite Deck Planks */}
      {planks.map((pz, idx) => (
        <mesh key={idx} position={[0, 0.27, pz]} castShadow receiveShadow>
          <boxGeometry args={[3.95, 0.045, 0.23]} />
          <meshStandardMaterial
            color={idx % 2 === 0 ? '#5b5247' : '#52493f'}
            roughness={0.88}
            metalness={0.04}
          />
        </mesh>
      ))}

      {/* Rubber Dock Edge Fenders along Lake Berth (+Z side) */}
      <mesh position={[0, 0.22, 1.58]}>
        <boxGeometry args={[4.0, 0.1, 0.09]} />
        <meshStandardMaterial color="#1e293b" roughness={0.9} />
      </mesh>

      {/* Corner Mooring Cleats */}
      {[
        [-1.8, 1.35],
        [1.8, 1.35],
      ].map(([cx, cz], i) => (
        <mesh key={i} position={[cx, 0.33, cz]} castShadow>
          <boxGeometry args={[0.14, 0.07, 0.07]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.3} />
        </mesh>
      ))}

      {/* Compact Shore Charging & Telemetry Post */}
      <group position={[-1.65, 0.3, -1.15]}>
        <mesh position={[0, 0.55, 0]} castShadow>
          <boxGeometry args={[0.24, 1.1, 0.24]} />
          <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.38} />
        </mesh>
        <mesh position={[0, 1.14, 0]}>
          <cylinderGeometry args={[0.08, 0.08, 0.08, 12]} />
          <meshStandardMaterial color="#0ea5e9" emissive="#0284c7" emissiveIntensity={0.85} />
        </mesh>
      </group>

      {/* Narrow Approach Gangway toward Shoreline */}
      <mesh position={[-2.6, 0.26, -4.4]} rotation={[0, 0.42, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.25, 0.12, 6.8]} />
        <meshStandardMaterial color="#52493f" roughness={0.88} />
      </mesh>
    </group>
  );
}

function DistantBuildings() {
  const buildings = [
    { x: 64, z: -28, w: 7, h: 4.5, d: 5, color: '#cbd5e1' },
    { x: 68, z: -18, w: 5, h: 6.5, d: 5, color: '#94a3b8' },
    { x: -66, z: 22, w: 8, h: 4.0, d: 6, color: '#e2e8f0' },
  ];
  return (
    <group>
      {buildings.map((b, i) => (
        <mesh key={i} position={[b.x, b.h / 2 + 1.4, b.z]} castShadow receiveShadow>
          <boxGeometry args={[b.w, b.h, b.d]} />
          <meshStandardMaterial color={b.color} roughness={0.78} />
        </mesh>
      ))}
    </group>
  );
}

function LakeObstacles() {
  const boatRef = useRef();

  useFrame(({ clock }) => {
    if (boatRef.current) {
      const t = clock.getElapsedTime();
      boatRef.current.position.y = Math.sin(t * 1.4) * 0.055;
      boatRef.current.rotation.z = Math.sin(t * 1.1) * 0.035;
    }
  });

  return (
    <group>
      {INITIAL_OBSTACLES.map((obs) => {
        if (obs.type === 'rock') {
          return (
            <group key={obs.id} position={[obs.x, 0.12, obs.z]}>
              <mesh
                castShadow
                receiveShadow
                scale={[obs.radius * 0.72, obs.height * 0.55, obs.radius * 0.65]}
              >
                <dodecahedronGeometry args={[1, 1]} />
                <meshStandardMaterial color="#5c5752" roughness={0.94} metalness={0.04} />
              </mesh>
              <mesh
                position={[0.4, -0.1, 0.3]}
                castShadow
                scale={[obs.radius * 0.45, obs.height * 0.35, obs.radius * 0.45]}
              >
                <dodecahedronGeometry args={[1, 0]} />
                <meshStandardMaterial color="#44403c" roughness={0.95} />
              </mesh>
            </group>
          );
        }
        if (obs.type === 'buoy') {
          return (
            <group key={obs.id} position={[obs.x, 0, obs.z]}>
              <mesh position={[0, 0.22, 0]} castShadow>
                <cylinderGeometry args={[0.72, 0.82, 0.65, 16]} />
                <meshStandardMaterial color="#c2410c" roughness={0.48} metalness={0.15} />
              </mesh>
              <mesh position={[0, 0.95, 0]} castShadow>
                <cylinderGeometry args={[0.1, 0.18, 1.25, 10]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.45} />
              </mesh>
              <mesh position={[0, 1.65, 0]}>
                <sphereGeometry args={[0.14, 10, 10]} />
                <meshStandardMaterial color="#f59e0b" emissive="#d97706" emissiveIntensity={1.1} />
              </mesh>
            </group>
          );
        }
        if (obs.type === 'boat') {
          return (
            <group key={obs.id} ref={boatRef} position={[obs.x, 0, obs.z]} rotation={[0, -0.6, 0]}>
              <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
                <boxGeometry args={[2.1, 0.75, 4.8]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.48} metalness={0.1} />
              </mesh>
              <mesh position={[0, 0.52, 0]}>
                <boxGeometry args={[2.16, 0.12, 4.85]} />
                <meshStandardMaterial color="#1e3a5f" roughness={0.45} />
              </mesh>
              <mesh position={[0, 0.92, -0.4]} castShadow>
                <boxGeometry args={[1.5, 0.72, 1.9]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.45} />
              </mesh>
              <mesh position={[0, 0.96, 0.56]}>
                <boxGeometry args={[1.35, 0.42, 0.08]} />
                <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.15} />
              </mesh>
            </group>
          );
        }
        return null;
      })}
    </group>
  );
}

export function Lake() {
  const shaderRef = useRef();

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uRobotPos: { value: new THREE.Vector2(0, 0) },
      uRobotHeading: { value: 0 },
      uRobotSpeed: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.65, 0.45).normalize() },
    }),
    []
  );

  useFrame(({ clock }) => {
    if (shaderRef.current) {
      const r = simulationEngine.state.robot;
      shaderRef.current.uniforms.uTime.value = clock.getElapsedTime();
      shaderRef.current.uniforms.uRobotPos.value.set(r.x, r.z);
      shaderRef.current.uniforms.uRobotHeading.value = r.heading;
      shaderRef.current.uniforms.uRobotSpeed.value = Math.abs(r.speed);
    }
  });

  return (
    <group>
      {/* Natural Freshwater Lake Surface */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <circleGeometry args={[LAKE_RADIUS + 0.5, 144]} />
        <shaderMaterial
          ref={shaderRef}
          vertexShader={waterVertexShader}
          fragmentShader={waterFragmentShader}
          uniforms={uniforms}
          transparent
        />
      </mesh>

      {/* Lake Bed */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.5, 0]}>
        <circleGeometry args={[LAKE_RADIUS + 2, 48]} />
        <meshStandardMaterial color="#091a22" roughness={1} />
      </mesh>

      <ShorelineTerrain />
      <Trees />
      <DockStation />
      <DistantBuildings />
      <LakeObstacles />
    </group>
  );
}
