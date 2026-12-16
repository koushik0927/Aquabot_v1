import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Clone, useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { DOCK_POSITION, INITIAL_OBSTACLES } from '../simulation/constants';
import { simulationEngine } from '../simulation/SimulationEngine';

const WATER_RADIUS = 72;

/**
 * Natural irregular lake shoreline radius (>= 53.7m everywhere so the 52m simulation
 * boundary remains clear and collision-free).
 */
function getShoreRadius(angle) {
  return (
    60.5 +
    Math.sin(angle * 2 + 0.6) * 3.5 +
    Math.cos(angle * 3 - 0.4) * 2.2 +
    Math.sin(angle * 5 + 1.2) * 1.1
  );
}

const waterVertexShader = /* glsl */ `
  uniform float uTime;
  uniform vec2 uRobotPos;
  uniform float uRobotHeading;
  uniform float uRobotSpeed;
  uniform mat4 uTextureMatrix;
  varying vec3 vWorldPos;
  varying vec4 vReflectUv;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vec2 p = worldPosition.xz;

    // Subtle multi-directional freshwater swells
    float w1 = sin(dot(p, vec2(0.24, 0.16)) + uTime * 1.05) * 0.032;
    float w2 = sin(dot(p, vec2(-0.18, 0.31)) + uTime * 1.38) * 0.024;
    float w3 = sin(dot(p, vec2(0.42, -0.27)) + uTime * 1.75) * 0.014;
    float w4 = cos(dot(p, vec2(-0.55, -0.45)) - uTime * 2.1) * 0.009;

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
      wake = sin(behind * 3.8 - uTime * 6.5) * 0.034 * envelope * speedFactor;
    }

    worldPosition.y += w1 + w2 + w3 + w4 + wake;
    vWorldPos = worldPosition.xyz;
    vReflectUv = uTextureMatrix * worldPosition;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const waterFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec2 uRobotPos;
  uniform float uRobotHeading;
  uniform float uRobotSpeed;
  uniform vec3 uSunDir;
  uniform sampler2D uReflectMap;
  varying vec3 vWorldPos;
  varying vec4 vReflectUv;

  vec2 waveGrad(vec2 p, float t) {
    vec2 g = vec2(0.0);
    // Low-frequency lake swells
    g += vec2(0.24, 0.16) * cos(dot(p, vec2(0.24, 0.16)) + t * 1.05) * 0.022;
    g += vec2(-0.18, 0.31) * cos(dot(p, vec2(-0.18, 0.31)) + t * 1.38) * 0.018;
    g += vec2(0.42, -0.27) * cos(dot(p, vec2(0.42, -0.27)) + t * 1.75) * 0.014;
    // Irregular medium wind chop
    g += vec2(1.15, 0.85) * cos(dot(p, vec2(1.15, 0.85)) + t * 2.2) * 0.012;
    g += vec2(-0.95, 1.35) * cos(dot(p, vec2(-0.95, 1.35)) - t * 2.6) * 0.011;
    // Fine capillary ripples
    g += vec2(2.9, -2.2) * cos(dot(p, vec2(2.9, -2.2)) + t * 3.4) * 0.008;
    g += vec2(-2.5, -3.2) * cos(dot(p, vec2(-2.5, -3.2)) + t * 3.9) * 0.007;
    return g;
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float r = length(p);

    // Robot-local coordinates for hull-water & wake interaction
    vec2 rel = p - uRobotPos;
    float sinH = sin(uRobotHeading);
    float cosH = cos(uRobotHeading);
    float along = rel.x * sinH + rel.y * cosH;
    float lat = rel.x * cosH - rel.y * sinH;

    vec2 grad = waveGrad(p, uTime);

    float speedFactor = smoothstep(0.06, 1.6, uRobotSpeed);
    float hullDistPort = length(vec2((lat - 0.94) * 2.4, clamp(along, -1.65, 1.75) - along));
    float hullDistStbd = length(vec2((lat + 0.94) * 2.4, clamp(along, -1.65, 1.75) - along));
    float hullDist = min(hullDistPort, hullDistStbd);

    float hullMeniscus = exp(-hullDist * 5.0) * 0.14;
    float hullRipple = exp(-hullDist * 2.3) * sin(hullDist * 14.0 - uTime * 3.2) * (0.008 + 0.022 * speedFactor);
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
      wakeFoam = (vArm * 0.24 * ripplePattern + bowCrest * 0.24 + sternWash * 0.28) * speedFactor;
      grad += vec2(sinH, cosH) * vArm * 0.025 * speedFactor;
    }

    vec3 normal = normalize(vec3(-grad.x, 1.0, -grad.y));
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndotv = max(dot(viewDir, normal), 0.0);

    // Real-time planar reflection lookup distorted by subtle surface ripples
    vec2 projUv = vReflectUv.xy / max(0.0001, vReflectUv.w);
    vec2 distUv = clamp(projUv + grad * 0.38, 0.002, 0.998);
    vec3 rawReflect = max(vec3(0.0), texture2D(uReflectMap, distUv).rgb);
    // Soft-compress HDR sun/sky peaks so the sky sun disc never blows out into a white blotch
    vec3 reflectCol = rawReflect / (vec3(1.0) + rawReflect * 0.65);

    // Natural freshwater lake palette (rich deep blue-green to murky shoreline olive-teal)
    float patchNoise = sin(p.x * 0.09) * cos(p.y * 0.11) * 0.5 + 0.5;
    vec3 deepLake = mix(vec3(0.025, 0.088, 0.118), vec3(0.032, 0.105, 0.115), patchNoise);
    vec3 shallowLake = vec3(0.055, 0.148, 0.125);

    float depthMix = smoothstep(56.0, 22.0, r);
    vec3 baseWater = mix(shallowLake, deepLake, depthMix);

    // Viewing-angle Schlick Fresnel blend (rich water body overhead, crisp reflections at grazing angles)
    float fresnel = clamp(0.04 + 0.72 * pow(1.0 - ndotv, 3.6), 0.0, 0.74);
    vec3 waterCol = mix(baseWater, reflectCol, fresnel);

    // Subtle natural wave sparkle without bright blobs
    vec3 halfVec = normalize(uSunDir + viewDir);
    float ndoth = max(dot(normal, halfVec), 0.0);
    float tightGlint = pow(ndoth, 520.0) * 0.22;
    waterCol += vec3(1.0, 0.97, 0.90) * tightGlint;

    // Subtle wake & hull contact foam
    vec3 foamCol = vec3(0.76, 0.82, 0.82);
    waterCol = mix(waterCol, foamCol, clamp(wakeFoam + hullMeniscus * 0.3, 0.0, 0.5));

    // Distance atmospheric blend
    float fogFactor = smoothstep(85.0, 170.0, length(vWorldPos.xz - cameraPosition.xz));
    waterCol = mix(waterCol, vec3(0.72, 0.81, 0.87), fogFactor * 0.45);

    gl_FragColor = vec4(waterCol, 0.96);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function IrregularShorelineTerrain() {
  const [grassDiff, grassNor, grassRough, mudDiff] = useTexture([
    '/assets/environment/grass/leafy_grass_diff_1k.jpg',
    '/assets/environment/grass/leafy_grass_nor_gl_1k.jpg',
    '/assets/environment/grass/leafy_grass_rough_1k.jpg',
    '/assets/environment/shoreline/brown_mud_02_diff_1k.jpg',
  ]);

  useMemo(() => {
    [grassDiff, grassNor, grassRough, mudDiff].forEach((tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(28, 28);
    });
    grassDiff.colorSpace = THREE.SRGBColorSpace;
    mudDiff.colorSpace = THREE.SRGBColorSpace;
  }, [grassDiff, grassNor, grassRough, mudDiff]);

  const terrainGeo = useMemo(() => {
    const radialSegs = 36;
    const angularSegs = 160;
    const g = new THREE.RingGeometry(0.15, 1.0, angularSegs, radialSegs);
    g.rotateX(-Math.PI / 2);

    const pos = g.attributes.position;
    const uvs = g.attributes.uv;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const tNorm = Math.min(1, Math.max(0, (Math.hypot(vx, vz) - 0.15) / 0.85));
      const angle = Math.atan2(vz, vx);
      const shoreR = getShoreRadius(angle);

      // Map tNorm in [0..1] -> radius from (shoreR - 22) to 165m
      const r = shoreR - 22 + tNorm * (165 - (shoreR - 22));
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;

      const distFromShore = r - shoreR;
      let y = 0;
      if (distFromShore < 0) {
        // Submerged lake bed sloping gently down
        y = Math.max(-2.6, distFromShore * 0.24);
      } else if (distFromShore < 3.5) {
        // Gentle embankment rise right out of water
        const k = distFromShore / 3.5;
        y = k * 0.95 + Math.sin(x * 0.14 + z * 0.11) * 0.14 * k;
      } else {
        // Rolling park hills behind the bank
        const h = (distFromShore - 3.5) / 100;
        y =
          0.95 +
          h * 7.8 +
          Math.sin(x * 0.045) * Math.cos(z * 0.045) * 2.2 * Math.min(1, h * 3) +
          Math.sin(x * 0.11 + z * 0.09) * 0.6;
      }

      pos.setXYZ(i, x, y, z);
      uvs.setXY(i, x * 0.025, z * 0.025);

      // Vertex color tint: damp dark earth near/under waterline -> natural grass on upper bank
      const grassBlend = THREE.MathUtils.smoothstep(distFromShore, -0.4, 2.6);
      const rCol = THREE.MathUtils.lerp(0.32, 0.88, grassBlend);
      const gCol = THREE.MathUtils.lerp(0.28, 0.94, grassBlend);
      const bCol = THREE.MathUtils.lerp(0.22, 0.78, grassBlend);
      colors[i * 3] = rCol;
      colors[i * 3 + 1] = gCol;
      colors[i * 3 + 2] = bCol;
    }

    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, []);

  return (
    <mesh geometry={terrainGeo} receiveShadow>
      <meshStandardMaterial
        map={grassDiff}
        normalMap={grassNor}
        roughnessMap={grassRough}
        vertexColors
        roughness={0.92}
        metalness={0.02}
      />
    </mesh>
  );
}

function ParkEmbankmentWall() {
  // Subtle wooden/stone lake embankment fence along the far eastern/northern shore
  const posts = useMemo(() => {
    const arr = [];
    for (let i = 0; i < 16; i++) {
      const ang = -0.35 + i * 0.075;
      const r = getShoreRadius(ang) + 2.8;
      arr.push({
        x: Math.cos(ang) * r,
        z: Math.sin(ang) * r,
        rotY: -ang + Math.PI / 2,
      });
    }
    return arr;
  }, []);

  return (
    <group>
      {posts.map((p, i) => (
        <group key={i} position={[p.x, 0.72, p.z]} rotation={[0, p.rotY, 0]}>
          <mesh position={[0, 0.4, 0]} castShadow>
            <boxGeometry args={[0.14, 0.9, 0.14]} />
            <meshStandardMaterial color="#6b5642" roughness={0.9} />
          </mesh>
          {i < posts.length - 1 && (
            <mesh position={[2.2, 0.65, 0]} castShadow>
              <boxGeometry args={[4.5, 0.09, 0.07]} />
              <meshStandardMaterial color="#7a634b" roughness={0.9} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

function ShorelineVegetation() {
  const tree1 = useGLTF('/assets/environment/trees/island_tree_01/island_tree_01_opt.glb');
  const tree2 = useGLTF('/assets/environment/trees/island_tree_02/island_tree_02_opt.glb');
  const jacaranda = useGLTF('/assets/environment/trees/jacaranda_tree/jacaranda_tree_opt.glb');
  const treeSmall = useGLTF('/assets/environment/trees/tree_small_02/tree_small_02_opt.glb');
  const shrub1 = useGLTF('/assets/environment/trees/shrub_01/shrub_01_opt.glb');
  const shrub2 = useGLTF('/assets/environment/trees/shrub_02/shrub_02_1k.gltf');
  const grassStrip = useGLTF('/assets/environment/grass/grass_medium_01/grass_medium_01_1k.gltf');
  const shoreRocks = useGLTF('/assets/obstacles/rocks/coast_rocks_02/coast_rocks_02_opt.glb');

  // Create a warm russet/autumn-tinted clone of treeSmall for natural park foliage variety
  const russetTreeScene = useMemo(() => {
    const cloned = treeSmall.scene.clone(true);
    cloned.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        const matName = (obj.material.name || '').toLowerCase();
        if (matName.includes('leaf') || matName.includes('leaves') || matName.includes('foliage') || obj.material.alphaTest > 0 || obj.material.transparent) {
          const mat = obj.material.clone();
          mat.color.set('#a85846');
          obj.material = mat;
        }
      }
    });
    return cloned;
  }, [treeSmall.scene]);

  const placements = useMemo(() => {
    const dockAngle = Math.atan2(DOCK_POSITION.z, DOCK_POSITION.x);
    const trees = [];
    const shrubs = [];
    const grasses = [];
    const bankRocks = [];

    // 26 natural non-uniform tree placements around the lake
    const treeDefs = [
      { ang: -0.95, offset: 4.5, type: 't1', s: 1.55 },
      { ang: -0.72, offset: 6.2, type: 'jac', s: 0.48 },
      { ang: -0.48, offset: 4.8, type: 'russet', s: 1.55 },
      { ang: -0.22, offset: 6.8, type: 't2', s: 1.75 },
      { ang: 0.05, offset: 5.2, type: 't1', s: 1.85 },
      { ang: 0.28, offset: 7.4, type: 'russet', s: 1.65 },
      { ang: 0.52, offset: 5.0, type: 'jac', s: 0.54 },
      { ang: 0.78, offset: 6.0, type: 'ts', s: 1.6 },
      { ang: 1.05, offset: 4.6, type: 't2', s: 1.8 },
      { ang: 1.32, offset: 8.5, type: 't1', s: 1.9 },
      { ang: 1.58, offset: 5.4, type: 'jac', s: 0.5 },
      { ang: 1.86, offset: 7.0, type: 't2', s: 1.65 },
      { ang: 2.15, offset: 4.8, type: 'russet', s: 1.5 },
      { ang: 2.42, offset: 6.5, type: 't1', s: 1.75 },
      { ang: 2.7, offset: 5.5, type: 'ts', s: 1.7 },
      { ang: 2.98, offset: 7.2, type: 'jac', s: 0.52 },
      { ang: -2.95, offset: 5.8, type: 't2', s: 1.85 },
      { ang: -2.68, offset: 8.0, type: 't1', s: 1.7 },
      { ang: -2.1, offset: 6.4, type: 'ts', s: 1.55 },
      { ang: -1.82, offset: 5.2, type: 't2', s: 1.75 },
      { ang: -1.55, offset: 7.5, type: 'jac', s: 0.46 },
      { ang: -1.28, offset: 4.9, type: 't1', s: 1.6 },
      // Second-row depth trees
      { ang: -0.35, offset: 12.0, type: 't1', s: 2.0 },
      { ang: 0.16, offset: 13.5, type: 'jac', s: 0.64 },
      { ang: 0.42, offset: 11.5, type: 'russet', s: 1.85 },
      { ang: 0.65, offset: 14.0, type: 't1', s: 2.15 },
      { ang: 0.92, offset: 12.5, type: 'jac', s: 0.56 },
      { ang: 1.18, offset: 11.0, type: 't2', s: 1.95 },
      { ang: 1.45, offset: 14.5, type: 't2', s: 2.05 },
      { ang: 1.72, offset: 12.0, type: 'russet', s: 1.8 },
      { ang: 2.55, offset: 14.5, type: 'jac', s: 0.58 },
    ];

    treeDefs.forEach((td, i) => {
      if (Math.abs(Math.atan2(Math.sin(td.ang - dockAngle), Math.cos(td.ang - dockAngle))) < 0.24) return;
      const r = getShoreRadius(td.ang) + td.offset;
      const y = 0.75 + td.offset * 0.07;
      trees.push({
        key: i,
        x: Math.cos(td.ang) * r,
        y,
        z: Math.sin(td.ang) * r,
        rotY: (i * 1.37) % (Math.PI * 2),
        scale: td.s,
        type: td.type,
      });
    });

    // Dense shoreline shrubs & bushes hugging the bank
    for (let i = 0; i < 36; i++) {
      const ang = (i / 36) * Math.PI * 2 + (i % 2) * 0.05;
      if (Math.abs(Math.atan2(Math.sin(ang - dockAngle), Math.cos(ang - dockAngle))) < 0.22) continue;
      const offset = 1.2 + (i % 3) * 0.95;
      const r = getShoreRadius(ang) + offset;
      shrubs.push({
        key: i,
        x: Math.cos(ang) * r,
        y: 0.28 + offset * 0.12,
        z: Math.sin(ang) * r,
        rotY: -ang + Math.PI / 2 + (i % 3) * 0.25,
        useBig: i % 3 !== 0,
        scale: i % 3 !== 0 ? 1.25 + (i % 3) * 0.25 : 1.4 + (i % 2) * 0.35,
      });
    }

    // Shoreline grass tufts
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2 + 0.15;
      if (Math.abs(Math.atan2(Math.sin(ang - dockAngle), Math.cos(ang - dockAngle))) < 0.2) continue;
      const r = getShoreRadius(ang) + 0.9;
      grasses.push({
        key: i,
        x: Math.cos(ang) * r,
        y: 0.2,
        z: Math.sin(ang) * r,
        rotY: -ang + Math.PI / 2,
        scale: 1.0,
      });
    }

    // Shoreline rock clusters in selected natural inlets
    [0.88, 1.95, -0.58, -1.45, 2.85].forEach((ang, i) => {
      const r = getShoreRadius(ang) - 0.5;
      bankRocks.push({
        key: i,
        x: Math.cos(ang) * r,
        y: -0.08,
        z: Math.sin(ang) * r,
        rotY: i * 1.2,
        scale: 0.14 + (i % 2) * 0.04,
      });
    });

    return { trees, shrubs, grasses, bankRocks };
  }, []);

  return (
    <group>
      {placements.trees.map((t) => {
        const sceneObj =
          t.type === 't1'
            ? tree1.scene
            : t.type === 't2'
            ? tree2.scene
            : t.type === 'jac'
            ? jacaranda.scene
            : t.type === 'russet'
            ? russetTreeScene
            : treeSmall.scene;
        return (
          <group
            key={t.key}
            position={[t.x, t.y, t.z]}
            rotation={[0, t.rotY, 0]}
            scale={t.scale}
          >
            <Clone object={sceneObj} castShadow receiveShadow />
          </group>
        );
      })}

      {placements.shrubs.map((s) => (
        <group
          key={s.key}
          position={[s.x, s.y, s.z]}
          rotation={[0, s.rotY, 0]}
          scale={s.scale}
        >
          <Clone object={s.useBig ? shrub2.scene : shrub1.scene} castShadow receiveShadow />
        </group>
      ))}

      {placements.grasses.map((g) => (
        <group
          key={g.key}
          position={[g.x, g.y, g.z]}
          rotation={[0, g.rotY, 0]}
          scale={g.scale}
        >
          <Clone object={grassStrip.scene} receiveShadow />
        </group>
      ))}

      {placements.bankRocks.map((rk) => (
        <group
          key={rk.key}
          position={[rk.x, rk.y, rk.z]}
          rotation={[0, rk.rotY, 0]}
          scale={rk.scale}
        >
          <Clone object={shoreRocks.scene} castShadow receiveShadow />
        </group>
      ))}
    </group>
  );
}

function DockStation() {
  const [plankDiff, plankNor, plankRough] = useTexture([
    '/assets/environment/dock/brown_planks_03_diff_1k.jpg',
    '/assets/environment/dock/brown_planks_03_nor_gl_1k.jpg',
    '/assets/environment/dock/brown_planks_03_rough_1k.jpg',
  ]);

  useMemo(() => {
    [plankDiff, plankNor, plankRough].forEach((t) => {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(2, 1);
    });
    plankDiff.colorSpace = THREE.SRGBColorSpace;
  }, [plankDiff, plankNor, plankRough]);

  const planks = useMemo(() => {
    const arr = [];
    for (let i = 0; i < 11; i++) arr.push(-1.4 + i * 0.28);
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

      {/* Weathered Wood PBR Deck Planks */}
      {planks.map((pz, idx) => (
        <mesh key={idx} position={[0, 0.27, pz]} castShadow receiveShadow>
          <boxGeometry args={[3.95, 0.045, 0.23]} />
          <meshStandardMaterial
            map={plankDiff}
            normalMap={plankNor}
            roughnessMap={plankRough}
            roughness={0.85}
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
        <meshStandardMaterial
          map={plankDiff}
          normalMap={plankNor}
          roughnessMap={plankRough}
          roughness={0.88}
        />
      </mesh>
    </group>
  );
}

function LakeObstacles() {
  const boulder = useGLTF('/assets/obstacles/rocks/boulder_01/boulder_01_opt.glb');
  const rockCluster = useGLTF('/assets/obstacles/rocks/coast_rocks_01/coast_rocks_01_opt.glb');
  const buoy = useGLTF('/assets/obstacles/buoys/ocean_buoy/ocean_buoy_1k.gltf');

  const boatRef = useRef();
  const buoyRefs = useRef([]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (boatRef.current) {
      boatRef.current.position.y = Math.sin(t * 1.35) * 0.045;
      boatRef.current.rotation.z = Math.sin(t * 1.05) * 0.03;
    }
    buoyRefs.current.forEach((b, idx) => {
      if (!b) return;
      b.position.y = Math.sin(t * 1.6 + idx * 1.3) * 0.045;
      b.rotation.z = Math.sin(t * 1.2 + idx) * 0.05;
      b.rotation.x = Math.cos(t * 1.1 + idx) * 0.04;
    });
  });

  let buoyIdx = 0;

  return (
    <group>
      {INITIAL_OBSTACLES.map((obs, i) => {
        if (obs.type === 'rock') {
          // Use boulder_01 & scaled coast_rocks_01 at exact simulation (obs.x, obs.z) & radius
          const useCluster = i % 2 === 1;
          return (
            <group
              key={obs.id}
              position={[obs.x, useCluster ? -0.25 : -0.35, obs.z]}
              rotation={[0, i * 1.4, 0]}
              scale={useCluster ? [0.068, 0.72, 0.075] : [obs.radius * 0.92, obs.height * 0.72, obs.radius * 0.78]}
            >
              <Clone
                object={useCluster ? rockCluster.scene : boulder.scene}
                castShadow
                receiveShadow
              />
            </group>
          );
        }
        if (obs.type === 'buoy') {
          const idx = buoyIdx++;
          return (
            <group
              key={obs.id}
              ref={(el) => (buoyRefs.current[idx] = el)}
              position={[obs.x, 0, obs.z]}
              scale={1.05}
            >
              <Clone object={buoy.scene} castShadow receiveShadow />
            </group>
          );
        }
        if (obs.type === 'boat') {
          return (
            <group key={obs.id} ref={boatRef} position={[obs.x, 0, obs.z]} rotation={[0, -0.6, 0]}>
              {/* Sculpted Wooden / Fiberglass Skiff Hull */}
              <mesh position={[0, 0.12, -0.3]} castShadow receiveShadow>
                <cylinderGeometry args={[0.95, 0.78, 0.62, 6]} />
                <meshStandardMaterial color="#d8dee4" roughness={0.55} metalness={0.08} />
              </mesh>
              <mesh position={[0, 0.16, 1.35]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <coneGeometry args={[0.92, 2.4, 6]} />
                <meshStandardMaterial color="#d8dee4" roughness={0.55} metalness={0.08} />
              </mesh>
              {/* Wooden Gunwale & Thwart Bench */}
              <mesh position={[0, 0.44, -0.2]} castShadow>
                <boxGeometry args={[1.55, 0.08, 1.8]} />
                <meshStandardMaterial color="#5b4634" roughness={0.85} />
              </mesh>
              {/* Small Outboard / Console */}
              <mesh position={[0, 0.72, -0.7]} castShadow>
                <boxGeometry args={[0.75, 0.5, 0.55]} />
                <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.35} />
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
  const waterMeshRef = useRef();
  const shaderRef = useRef();
  const { gl, scene, camera } = useThree();
  const frameCounter = useRef(0);

  const { reflectRT, virtualCam, textureMatrix, clipPlane, tmpVec, tmpTarget } = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(512, 512, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType,
    });
    return {
      reflectRT: rt,
      virtualCam: new THREE.PerspectiveCamera(),
      textureMatrix: new THREE.Matrix4(),
      clipPlane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.02),
      tmpVec: new THREE.Vector3(),
      tmpTarget: new THREE.Vector3(),
    };
  }, []);

  useEffect(() => {
    return () => {
      reflectRT.dispose();
    };
  }, [reflectRT]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uRobotPos: { value: new THREE.Vector2(0, 0) },
      uRobotHeading: { value: 0 },
      uRobotSpeed: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.55, 0.45).normalize() },
      uTextureMatrix: { value: new THREE.Matrix4() },
      uReflectMap: { value: reflectRT.texture },
    }),
    [reflectRT.texture]
  );

  useFrame(({ clock }) => {
    const r = simulationEngine.state.robot;
    if (shaderRef.current) {
      shaderRef.current.uniforms.uTime.value = clock.getElapsedTime();
      shaderRef.current.uniforms.uRobotPos.value.set(r.x, r.z);
      shaderRef.current.uniforms.uRobotHeading.value = r.heading;
      shaderRef.current.uniforms.uRobotSpeed.value = Math.abs(r.speed);
    }

    // Update real-time planar reflection pass every 2nd frame for smooth performance
    frameCounter.current += 1;
    if (waterMeshRef.current && shaderRef.current && frameCounter.current % 2 === 1) {
      // Mirror active camera across y = 0
      tmpVec.set(0, 0, -1).applyQuaternion(camera.quaternion);
      tmpTarget.copy(camera.position).addScaledVector(tmpVec, 10);

      virtualCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
      if (Math.abs(tmpVec.y) > 0.98) {
        virtualCam.up.set(camera.up.x, 0, camera.up.z).normalize();
      } else {
        virtualCam.up.set(0, 1, 0);
      }
      virtualCam.lookAt(tmpTarget.x, -tmpTarget.y, tmpTarget.z);
      virtualCam.fov = camera.fov;
      virtualCam.aspect = camera.aspect;
      virtualCam.near = camera.near;
      virtualCam.far = camera.far;
      virtualCam.updateProjectionMatrix();
      virtualCam.updateMatrixWorld();

      textureMatrix.set(
        0.5, 0.0, 0.0, 0.5,
        0.0, 0.5, 0.0, 0.5,
        0.0, 0.0, 0.5, 0.5,
        0.0, 0.0, 0.0, 1.0
      );
      textureMatrix.multiply(virtualCam.projectionMatrix);
      textureMatrix.multiply(virtualCam.matrixWorldInverse);
      shaderRef.current.uniforms.uTextureMatrix.value.copy(textureMatrix);

      const prevVisibility = waterMeshRef.current.visible;
      const prevRenderTarget = gl.getRenderTarget();
      const prevShadowAuto = gl.shadowMap.autoUpdate;
      const prevClipping = gl.clippingPlanes;

      waterMeshRef.current.visible = false;
      gl.shadowMap.autoUpdate = false;
      gl.clippingPlanes = [clipPlane];
      gl.setRenderTarget(reflectRT);
      gl.clear();
      gl.render(scene, virtualCam);

      gl.clippingPlanes = prevClipping;
      gl.setRenderTarget(prevRenderTarget);
      gl.shadowMap.autoUpdate = prevShadowAuto;
      waterMeshRef.current.visible = prevVisibility;
    }
  });

  return (
    <group>
      {/* Dynamic Freshwater Lake Surface with Real-Time Planar Reflections */}
      <mesh ref={waterMeshRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <circleGeometry args={[WATER_RADIUS, 144]} />
        <shaderMaterial
          ref={shaderRef}
          vertexShader={waterVertexShader}
          fragmentShader={waterFragmentShader}
          uniforms={uniforms}
          transparent
        />
      </mesh>

      <IrregularShorelineTerrain />
      <ParkEmbankmentWall />
      <ShorelineVegetation />
      <DockStation />
      <LakeObstacles />
    </group>
  );
}
