import * as THREE from 'three';
import type { ParticleQuality } from '../../types/jarvis';

export interface ParticleQualityPreset {
  shellParticles: number;
  ambientParticles: number;
  latticeNodes: number;
  maxLinksPerNode: number;
  linkDistance: number;
}

export const PARTICLE_PRESETS: Record<ParticleQuality, ParticleQualityPreset> = {
  low: {
    shellParticles: 1100,
    ambientParticles: 180,
    latticeNodes: 56,
    maxLinksPerNode: 3,
    linkDistance: 0.72,
  },
  balanced: {
    shellParticles: 2000,
    ambientParticles: 320,
    latticeNodes: 78,
    maxLinksPerNode: 3,
    linkDistance: 0.68,
  },
  high: {
    shellParticles: 3200,
    ambientParticles: 520,
    latticeNodes: 96,
    maxLinksPerNode: 4,
    linkDistance: 0.64,
  },
  ultra: {
    shellParticles: 4600,
    ambientParticles: 760,
    latticeNodes: 118,
    maxLinksPerNode: 4,
    linkDistance: 0.62,
  },
};

export interface ParticleSystemHandle {
  group: THREE.Group;
  update: (params: ParticleUpdateParams) => void;
  dispose: () => void;
}

export interface ParticleUpdateParams {
  time: number;
  primary: THREE.Color;
  secondary: THREE.Color;
  highlight: THREE.Color;
  expansion: number;
  inwardPull: number;
  turbulence: number;
  waveStrength: number;
  audioLevel: number;
  connectionOpacity: number;
  brightness: number;
  dimFactor: number;
  disintegrate: number;
  particleSpread?: number;
  pulseRate?: number;
  pulseAmplitude?: number;
  pixelRatio: number;
  pointScale: number;
  reducedMotion: boolean;
}

const PARTICLE_VERTEX_SHADER = /* glsl */ `
  attribute float aScale;
  attribute float aPhase;
  attribute float aLayer;
  attribute float aSeed;
  attribute vec3 aBurst;

  uniform float uTime;
  uniform float uExpansion;
  uniform float uInwardPull;
  uniform float uTurbulence;
  uniform float uWaveStrength;
  uniform float uAudioLevel;
  uniform float uDisintegrate;
  uniform float uParticleSpread;
  uniform float uPulseRate;
  uniform float uPulseAmplitude;
  uniform float uPixelRatio;
  uniform float uPointScale;
  uniform float uReducedMotion;

  varying float vLayer;
  varying float vHighlight;
  varying float vAlpha;
  varying float vDepth;

  void main() {
    float motion = mix(1.0, 0.14, uReducedMotion);
    vec3 basePos = position;
    float r = length(basePos);
    vec3 dir = basePos / max(r, 0.0001);

    // Organic intelligent swirl across spherical shells
    float t = uTime * (0.42 + aLayer * 0.14) * motion;
    float swirlAngle = (sin(t * 0.55 + aPhase) * 0.16 + cos(t * 0.31 + dir.y * 2.8) * 0.11) * (0.45 + uTurbulence);
    float cs = cos(swirlAngle);
    float sn = sin(swirlAngle);
    vec3 swirled = vec3(
      basePos.x * cs - basePos.z * sn,
      basePos.y,
      basePos.x * sn + basePos.z * cs
    );

    // Secondary harmonic undulation along latitude/longitude
    float harmonic =
      sin(swirled.x * 2.7 + t * 1.15 + aPhase) *
      cos(swirled.y * 2.9 - t * 0.92 + aSeed * 6.2831) +
      sin(swirled.z * 3.1 + t * 0.78);

    float breathe = sin(uTime * 1.05 * uPulseRate * motion + aLayer * 1.4) * uPulseAmplitude;
    float wave = sin(dir.y * 5.2 - uTime * 2.8 * motion + aPhase) * uWaveStrength * 0.065;
    float audioPulse = uAudioLevel * (0.095 + 0.04 * sin(aSeed * 18.0 + uTime * 8.0 * motion));

    // Inward gravitational convergence during Thinking/Focus/Sadness states
    float pull = uInwardPull * (0.16 + (1.0 - aLayer) * 0.18);
    // Controlled radial separation (e.g., Disgust aversion or Surprise burst)
    float spreadOffset = uParticleSpread * (0.35 + aSeed * 0.85) * (0.6 + aLayer * 0.45);

    float targetRadius = r * uExpansion * (1.0 + breathe - pull) + spreadOffset + harmonic * 0.055 * uTurbulence + wave + audioPulse;
    // Slight float drift for ambient halo motes (aLayer > 1.2)
    float isHalo = step(1.2, aLayer);
    float haloFloat = isHalo * sin(uTime * 0.65 * motion + aPhase * 2.0) * 0.11;

    vec3 finalPos = normalize(swirled) * max(targetRadius + haloFloat, 0.15);

    // Slight vertical wave lift for living organic silhouette
    finalPos.y += cos(swirled.x * 2.2 + uTime * 0.85 * motion + aPhase) * 0.025 * uTurbulence;

    // Dramatic staggered 3D atomic disintegration & swirling scatter
    float peel = smoothstep(aSeed * 0.42, 0.42 + aSeed * 0.58, uDisintegrate);
    float burstCurve = pow(peel, 1.25);
    float spinOut = peel * (1.2 + aSeed * 2.6) + uTime * peel * 0.35 * motion;
    float sCos = cos(spinOut);
    float sSin = sin(spinOut);
    vec3 scatterDir = vec3(
      aBurst.x * sCos - aBurst.z * sSin,
      aBurst.y + sin(uTime * 1.15 * motion + aPhase) * 0.35,
      aBurst.x * sSin + aBurst.z * sCos
    );
    float scatterDist = burstCurve * (2.6 + aSeed * 4.4 + aLayer * 1.4);
    finalPos += scatterDir * scatterDist;

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(-mvPosition.z, 0.5);
    float disintSize = mix(1.0, 0.52 + aSeed * 0.85, peel);
    gl_PointSize = aScale * disintSize * uPointScale * uPixelRatio * (18.5 / dist);
    gl_PointSize = clamp(gl_PointSize, 1.0, 28.0);

    // Highlight crest sweeps organically over the surface
    float crest = 0.5 + 0.5 * sin(dot(dir, normalize(vec3(0.45, 0.85, 0.35))) * 3.8 - uTime * 1.1 * motion + aPhase * 0.4);
    float scanBand = pow(max(0.0, sin(dir.y * 2.6 - uTime * 2.1 * motion)), 10.0) * uWaveStrength;
    float shatterGlow = sin(clamp(peel, 0.0, 1.0) * 3.14159) * 0.65;

    vLayer = clamp(aLayer / 1.4, 0.0, 1.0);
    vHighlight = clamp(crest * 0.55 + scanBand * 0.9 + uAudioLevel * 0.45 + shatterGlow, 0.0, 1.0);
    vDepth = smoothstep(9.0, 1.8, dist);
    float disintFade = mix(1.0, 0.28 + 0.45 * (1.0 - aSeed * 0.6), peel);
    vAlpha = mix(0.42, 0.96, vDepth) * mix(1.0, 0.52, isHalo) * disintFade * (0.72 + 0.28 * sin(uTime * 1.6 * motion + aPhase * 3.1));
  }
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uHighlight;
  uniform float uBrightness;
  uniform float uDimFactor;

  varying float vLayer;
  varying float vHighlight;
  varying float vAlpha;
  varying float vDepth;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    // Crisp luminous core + silky optical falloff
    float core = exp(-d * d * 24.0);
    float halo = smoothstep(0.5, 0.05, d) * 0.55;
    float intensity = core + halo;

    vec3 baseCol = mix(uSecondary, uPrimary, smoothstep(0.15, 0.85, vLayer));
    vec3 col = mix(baseCol, uHighlight, clamp(pow(vHighlight, 1.4) * 0.72 + core * 0.42, 0.0, 1.0));

    float alpha = intensity * vAlpha * uDimFactor * (0.72 + 0.16 * uBrightness);
    vec3 outCol = max(col * uBrightness * (0.72 + core * 0.42), vec3(0.0));
    gl_FragColor = vec4(outCol, clamp(alpha, 0.0, 1.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const LINK_VERTEX_SHADER = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  uniform float uExpansion;
  uniform float uInwardPull;
  uniform float uTurbulence;
  uniform float uWaveStrength;
  uniform float uReducedMotion;

  varying float vPulse;

  void main() {
    float motion = mix(1.0, 0.14, uReducedMotion);
    vec3 dir = normalize(position);
    float r = length(position);
    float breathe = sin(uTime * 1.05 * motion) * 0.025;
    float pull = uInwardPull * 0.22;
    vec3 pos = dir * r * uExpansion * (1.0 + breathe - pull);

    float wave = pow(max(0.0, sin(dir.y * 3.0 - uTime * 2.2 * motion + aSeed * 6.2831)), 5.0);
    float shimmer = 0.4 + 0.6 * sin(uTime * 1.5 * motion + aSeed * 12.56);
    vPulse = clamp(shimmer * 0.55 + wave * (0.45 + uWaveStrength * 0.8), 0.0, 1.0);

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const LINK_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uPrimary;
  uniform vec3 uHighlight;
  uniform float uOpacity;
  uniform float uDimFactor;

  varying float vPulse;

  void main() {
    vec3 col = mix(uPrimary, uHighlight, clamp(vPulse * 0.55, 0.0, 1.0));
    float alpha = uOpacity * (0.35 + vPulse * 0.75) * uDimFactor;
    gl_FragColor = vec4(max(col, vec3(0.0)), clamp(alpha, 0.0, 0.85));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Deterministic PRNG for consistent sculpted distribution
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createParticleSystem(quality: ParticleQuality): ParticleSystemHandle {
  const preset = PARTICLE_PRESETS[quality] ?? PARTICLE_PRESETS.high;
  const rng = createRng(42719);
  const group = new THREE.Group();
  group.name = 'jarvis-particle-system';

  // ---- 1. Multi-layer Fibonacci spherical atoms + floating halo motes ----
  const totalParticles = preset.shellParticles + preset.ambientParticles;
  const positions = new Float32Array(totalParticles * 3);
  const bursts = new Float32Array(totalParticles * 3);
  const scales = new Float32Array(totalParticles);
  const phases = new Float32Array(totalParticles);
  const layers = new Float32Array(totalParticles);
  const seeds = new Float32Array(totalParticles);

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  const assignBurst = (idx: number, px: number, py: number, pz: number) => {
    const len = Math.hypot(px, py, pz) || 1;
    const jx = (rng() - 0.5) * 0.95;
    const jy = (rng() - 0.5) * 0.95;
    const jz = (rng() - 0.5) * 0.95;
    const bx = px / len + jx;
    const by = py / len + jy;
    const bz = pz / len + jz;
    const bLen = Math.hypot(bx, by, bz) || 1;
    bursts[idx * 3] = bx / bLen;
    bursts[idx * 3 + 1] = by / bLen;
    bursts[idx * 3 + 2] = bz / bLen;
  };

  for (let i = 0; i < preset.shellParticles; i++) {
    // 3 structured spherical density bands: inner nucleus, main lattice shell, outer corona
    const bandRoll = rng();
    let radius: number;
    let layerValue: number;
    let baseScale: number;

    if (bandRoll < 0.24) {
      // Inner dense nucleus shell
      radius = 0.48 + rng() * 0.34;
      layerValue = 0.15 + rng() * 0.25;
      baseScale = 0.8 + rng() * 1.15;
    } else if (bandRoll < 0.76) {
      // Main sculpted Fibonacci atomic mantle
      const u = i / preset.shellParticles;
      const y = 1 - 2 * u;
      const radialAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      const jitter = (rng() - 0.5) * 0.085;
      radius = 1.14 + Math.sin(u * Math.PI * 5.0) * 0.055 + jitter;
      layerValue = 0.52 + rng() * 0.36;
      baseScale = 0.9 + rng() * 1.45;

      const px = Math.cos(theta) * radialAtY * radius;
      const py = y * radius;
      const pz = Math.sin(theta) * radialAtY * radius;
      positions[i * 3] = px;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = pz;
      assignBurst(i, px, py, pz);
      scales[i] = baseScale;
      phases[i] = rng() * Math.PI * 2;
      layers[i] = layerValue;
      seeds[i] = rng();
      continue;
    } else {
      // Outer gossamer shell
      radius = 1.32 + rng() * 0.26;
      layerValue = 0.85 + rng() * 0.28;
      baseScale = 0.65 + rng() * 1.1;
    }

    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const px = radius * Math.sin(phi) * Math.cos(theta);
    const py = radius * Math.cos(phi);
    const pz = radius * Math.sin(phi) * Math.sin(theta);
    positions[i * 3] = px;
    positions[i * 3 + 1] = py;
    positions[i * 3 + 2] = pz;
    assignBurst(i, px, py, pz);
    scales[i] = baseScale;
    phases[i] = rng() * Math.PI * 2;
    layers[i] = layerValue;
    seeds[i] = rng();
  }

  // Ambient floating particles drifting around the outer perimeter
  for (let j = 0; j < preset.ambientParticles; j++) {
    const idx = preset.shellParticles + j;
    const radius = 1.56 + Math.pow(rng(), 1.3) * 1.15;
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);

    const px = radius * Math.sin(phi) * Math.cos(theta);
    const py = radius * Math.cos(phi);
    const pz = radius * Math.sin(phi) * Math.sin(theta);
    positions[idx * 3] = px;
    positions[idx * 3 + 1] = py;
    positions[idx * 3 + 2] = pz;
    assignBurst(idx, px, py, pz);
    scales[idx] = 0.5 + rng() * 0.9;
    phases[idx] = rng() * Math.PI * 2;
    layers[idx] = 1.35; // marks as floating halo mote
    seeds[idx] = rng();
  }

  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  particleGeo.setAttribute('aBurst', new THREE.BufferAttribute(bursts, 3));
  particleGeo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  particleGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  particleGeo.setAttribute('aLayer', new THREE.BufferAttribute(layers, 1));
  particleGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const particleMat = new THREE.ShaderMaterial({
    vertexShader: PARTICLE_VERTEX_SHADER,
    fragmentShader: PARTICLE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uExpansion: { value: 1 },
      uInwardPull: { value: 0 },
      uTurbulence: { value: 0.28 },
      uWaveStrength: { value: 0.25 },
      uAudioLevel: { value: 0 },
      uDisintegrate: { value: 0 },
      uParticleSpread: { value: 0 },
      uPulseRate: { value: 1 },
      uPulseAmplitude: { value: 0.032 },
      uPixelRatio: { value: 1 },
      uPointScale: { value: 1 },
      uReducedMotion: { value: 0 },
      uPrimary: { value: new THREE.Color('#B91C1C') },
      uSecondary: { value: new THREE.Color('#7F1D1D') },
      uHighlight: { value: new THREE.Color('#FFE4E6') },
      uBrightness: { value: 1.05 },
      uDimFactor: { value: 1.0 },
    },
  });

  const particlePoints = new THREE.Points(particleGeo, particleMat);
  particlePoints.frustumCulled = false;
  particlePoints.renderOrder = 4;
  group.add(particlePoints);

  // ---- 2. Interconnected atomic filament lattice ----
  const nodeCoords: THREE.Vector3[] = [];
  for (let i = 0; i < preset.latticeNodes; i++) {
    const u = (i + 0.5) / preset.latticeNodes;
    const y = 1 - 2 * u;
    const radialAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i * 1.02;
    const shell = i % 3 === 0 ? 0.88 : 1.18 + (rng() - 0.5) * 0.1;
    nodeCoords.push(
      new THREE.Vector3(
        Math.cos(theta) * radialAtY * shell,
        y * shell,
        Math.sin(theta) * radialAtY * shell,
      ),
    );
  }

  const linkVerts: number[] = [];
  const linkSeeds: number[] = [];

  for (let i = 0; i < nodeCoords.length; i++) {
    let links = 0;
    for (let j = i + 1; j < nodeCoords.length; j++) {
      if (links >= preset.maxLinksPerNode) break;
      const dist = nodeCoords[i].distanceTo(nodeCoords[j]);
      if (dist <= preset.linkDistance) {
        const s = rng();
        linkVerts.push(
          nodeCoords[i].x,
          nodeCoords[i].y,
          nodeCoords[i].z,
          nodeCoords[j].x,
          nodeCoords[j].y,
          nodeCoords[j].z,
        );
        linkSeeds.push(s, s);
        links++;
      }
    }
  }

  const linkGeo = new THREE.BufferGeometry();
  linkGeo.setAttribute('position', new THREE.Float32BufferAttribute(linkVerts, 3));
  linkGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(linkSeeds, 1));

  const linkMat = new THREE.ShaderMaterial({
    vertexShader: LINK_VERTEX_SHADER,
    fragmentShader: LINK_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uExpansion: { value: 1 },
      uInwardPull: { value: 0 },
      uTurbulence: { value: 0.28 },
      uWaveStrength: { value: 0.25 },
      uReducedMotion: { value: 0 },
      uPrimary: { value: new THREE.Color('#7C3AED') },
      uHighlight: { value: new THREE.Color('#EDE9FE') },
      uOpacity: { value: 0.24 },
      uDimFactor: { value: 1.0 },
    },
  });

  const linkSegments = new THREE.LineSegments(linkGeo, linkMat);
  linkSegments.renderOrder = 3;
  group.add(linkSegments);

  // Node anchor highlights (larger subtle atoms at lattice intersections)
  const nodePositions = new Float32Array(nodeCoords.length * 3);
  const nodeBursts = new Float32Array(nodeCoords.length * 3);
  const nodeScales = new Float32Array(nodeCoords.length);
  const nodePhases = new Float32Array(nodeCoords.length);
  const nodeLayers = new Float32Array(nodeCoords.length);
  const nodeSeeds = new Float32Array(nodeCoords.length);

  for (let i = 0; i < nodeCoords.length; i++) {
    const px = nodeCoords[i].x;
    const py = nodeCoords[i].y;
    const pz = nodeCoords[i].z;
    nodePositions[i * 3] = px;
    nodePositions[i * 3 + 1] = py;
    nodePositions[i * 3 + 2] = pz;
    const len = Math.hypot(px, py, pz) || 1;
    nodeBursts[i * 3] = px / len + (rng() - 0.5) * 0.6;
    nodeBursts[i * 3 + 1] = py / len + (rng() - 0.5) * 0.6;
    nodeBursts[i * 3 + 2] = pz / len + (rng() - 0.5) * 0.6;
    nodeScales[i] = 2.0 + rng() * 1.1;
    nodePhases[i] = rng() * Math.PI * 2;
    nodeLayers[i] = 0.72;
    nodeSeeds[i] = rng();
  }

  const nodeGeo = new THREE.BufferGeometry();
  nodeGeo.setAttribute('position', new THREE.BufferAttribute(nodePositions, 3));
  nodeGeo.setAttribute('aBurst', new THREE.BufferAttribute(nodeBursts, 3));
  nodeGeo.setAttribute('aScale', new THREE.BufferAttribute(nodeScales, 1));
  nodeGeo.setAttribute('aPhase', new THREE.BufferAttribute(nodePhases, 1));
  nodeGeo.setAttribute('aLayer', new THREE.BufferAttribute(nodeLayers, 1));
  nodeGeo.setAttribute('aSeed', new THREE.BufferAttribute(nodeSeeds, 1));

  const nodePoints = new THREE.Points(nodeGeo, particleMat);
  nodePoints.frustumCulled = false;
  nodePoints.renderOrder = 5;
  group.add(nodePoints);

  return {
    group,
    update(params: ParticleUpdateParams) {
      const pu = particleMat.uniforms;
      pu.uTime.value = params.time;
      pu.uPrimary.value.copy(params.primary);
      pu.uSecondary.value.copy(params.secondary);
      pu.uHighlight.value.copy(params.highlight);
      pu.uExpansion.value = params.expansion;
      pu.uInwardPull.value = params.inwardPull;
      pu.uTurbulence.value = params.turbulence;
      pu.uWaveStrength.value = params.waveStrength;
      pu.uAudioLevel.value = params.audioLevel;
      pu.uDisintegrate.value = params.disintegrate;
      pu.uParticleSpread.value = params.particleSpread ?? 0;
      pu.uPulseRate.value = params.pulseRate ?? 1;
      pu.uPulseAmplitude.value = params.pulseAmplitude ?? 0.032;
      pu.uBrightness.value = params.brightness;
      pu.uDimFactor.value = params.dimFactor;
      pu.uPixelRatio.value = params.pixelRatio;
      pu.uPointScale.value = params.pointScale;
      pu.uReducedMotion.value = params.reducedMotion ? 1 : 0;

      // Links break and fade cleanly as atoms disintegrate
      const linkFade = Math.max(0, 1 - params.disintegrate * 2.1);
      const lu = linkMat.uniforms;
      lu.uTime.value = params.time;
      lu.uPrimary.value.copy(params.primary);
      lu.uHighlight.value.copy(params.highlight);
      lu.uExpansion.value = params.expansion * (1 + params.disintegrate * 0.65);
      lu.uInwardPull.value = params.inwardPull;
      lu.uTurbulence.value = params.turbulence;
      lu.uWaveStrength.value = params.waveStrength;
      lu.uOpacity.value = params.connectionOpacity * linkFade;
      lu.uDimFactor.value = params.dimFactor;
      lu.uReducedMotion.value = params.reducedMotion ? 1 : 0;
    },
    dispose() {
      particleGeo.dispose();
      particleMat.dispose();
      linkGeo.dispose();
      linkMat.dispose();
      nodeGeo.dispose();
    },
  };
}
