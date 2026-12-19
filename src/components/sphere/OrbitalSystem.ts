import * as THREE from 'three';

export interface OrbitalSystemHandle {
  group: THREE.Group;
  update: (params: OrbitalUpdateParams) => void;
  dispose: () => void;
}

export interface OrbitalUpdateParams {
  time: number;
  delta: number;
  primary: THREE.Color;
  secondary: THREE.Color;
  highlight: THREE.Color;
  core: THREE.Color;
  orbitColor: THREE.Color;
  orbitSpeed: number;
  coreBrightness: number;
  waveStrength: number;
  audioLevel: number;
  expansion: number;
  dimFactor: number;
  brightness: number;
  disintegrate: number;
  orbitalRegularity?: number;
  pulseRate?: number;
  pulseAmplitude?: number;
  pixelRatio: number;
  pointScale: number;
  reducedMotion: boolean;
}

const CORE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const CORE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCore;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uHighlight;
  uniform float uCoreBrightness;
  uniform float uAudioLevel;
  uniform float uDimFactor;
  uniform float uBrightness;
  uniform float uReducedMotion;

  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    float motion = mix(1.0, 0.14, uReducedMotion);
    vec3 viewDir = normalize(-vViewPos);
    float ndv = max(0.0, dot(viewDir, vNormal));

    // Flowing internal plasma turbulence (layered harmonic interference)
    float t = uTime * 0.65 * motion;
    float p1 = sin(vLocalPos.x * 4.5 + t) * cos(vLocalPos.y * 4.2 - t * 0.8);
    float p2 = sin(vLocalPos.z * 5.1 - t * 1.1) * cos((vLocalPos.x + vLocalPos.y) * 3.1 + t * 0.5);
    float internalLight = 0.5 + 0.5 * (p1 * 0.6 + p2 * 0.4);

    // Hot luminous center tapering cleanly into rich violet depth
    float centerGlow = pow(ndv, 1.65);
    float rimGlow = pow(1.0 - ndv, 3.2);

    vec3 col = mix(uSecondary, uPrimary, clamp(internalLight, 0.0, 1.0));
    col = mix(col, uCore, clamp(centerGlow * 0.78, 0.0, 1.0));
    col += uHighlight * (pow(ndv, 4.5) * (0.38 + uAudioLevel * 0.45) + rimGlow * 0.28);

    float pulse = 0.88 + 0.12 * sin(uTime * 1.8 * motion) + uAudioLevel * 0.35;
    float alpha = (centerGlow * 0.5 + rimGlow * 0.36) * uDimFactor;

    gl_FragColor = vec4(max(col * uCoreBrightness * pulse * uBrightness * 0.68, vec3(0.0)), clamp(alpha, 0.0, 0.9));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const VEIL_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const VEIL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uPrimary;
  uniform vec3 uHighlight;
  uniform float uWaveStrength;
  uniform float uDimFactor;
  uniform float uBrightness;
  uniform float uReducedMotion;

  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    float motion = mix(1.0, 0.14, uReducedMotion);
    vec3 viewDir = normalize(-vViewPos);
    float ndv = max(0.0, dot(viewDir, vNormal));

    // Delicate Fresnel glass reflection rim
    float fresnel = pow(1.0 - ndv, 3.4);
    // Subtle specular reflection sweep mimicking curved optical shell
    vec3 lightDir = normalize(vec3(0.45, 0.75, 0.5));
    float spec = pow(max(0.0, dot(reflect(-lightDir, vNormal), viewDir)), 28.0);
    // Traveling energy latitude wave
    float scan = pow(max(0.0, sin(vLocalPos.y * 3.8 - uTime * 2.2 * motion)), 8.0) * uWaveStrength;

    vec3 col = mix(uPrimary, uHighlight, clamp(fresnel * 0.55 + spec * 0.9 + scan * 0.4, 0.0, 1.0));
    float alpha = (fresnel * 0.24 + spec * 0.28 + scan * 0.1) * uDimFactor * uBrightness;

    gl_FragColor = vec4(max(col, vec3(0.0)), clamp(alpha, 0.0, 0.58));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const HALO_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPos;

  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const HALO_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCore;
  uniform vec3 uPrimary;
  uniform float uDimFactor;
  uniform float uBrightness;

  varying vec3 vNormal;
  varying vec3 vViewPos;

  void main() {
    vec3 viewDir = normalize(-vViewPos);
    float intensity = pow(max(0.0, 0.62 - dot(vNormal, viewDir)), 2.8);
    vec3 col = mix(uPrimary, uCore, clamp(intensity, 0.0, 1.0));
    gl_FragColor = vec4(max(col * 0.62 * uBrightness, vec3(0.0)), clamp(intensity * 0.36 * uDimFactor, 0.0, 0.85));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const ORBIT_BEAD_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  uniform float uPixelRatio;
  uniform float uPointScale;
  varying float vSize;

  void main() {
    vSize = aSize;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp(aSize * uPointScale * uPixelRatio * (18.0 / max(-mvPos.z, 0.5)), 1.5, 22.0);
  }
`;

const ORBIT_BEAD_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uOrbit;
  uniform vec3 uHighlight;
  uniform float uDimFactor;
  uniform float uBrightness;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float core = exp(-d * d * 26.0);
    float glow = smoothstep(0.5, 0.02, d) * 0.55;
    vec3 col = mix(uOrbit, uHighlight, clamp(core * 0.85, 0.0, 1.0));
    gl_FragColor = vec4(max(col * uBrightness, vec3(0.0)), clamp((core + glow) * uDimFactor * 0.9, 0.0, 1.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

interface OrbitTrack {
  pivot: THREE.Group;
  ring: THREE.LineLoop;
  ringMat: THREE.LineBasicMaterial;
  beads: THREE.Points;
  beadPositions: Float32Array;
  rx: number;
  rz: number;
  speed: number;
  direction: number;
  beadPhases: number[];
}

export function createOrbitalSystem(): OrbitalSystemHandle {
  const group = new THREE.Group();
  group.name = 'jarvis-orbital-system';

  // ---- 1. Deep Luminous Central Plasma Core ----
  const coreGeo = new THREE.SphereGeometry(0.58, 48, 48);
  const coreMat = new THREE.ShaderMaterial({
    vertexShader: CORE_VERTEX_SHADER,
    fragmentShader: CORE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uCore: { value: new THREE.Color('#DC2626') },
      uPrimary: { value: new THREE.Color('#B91C1C') },
      uSecondary: { value: new THREE.Color('#7F1D1D') },
      uHighlight: { value: new THREE.Color('#FFE4E6') },
      uCoreBrightness: { value: 1.0 },
      uAudioLevel: { value: 0 },
      uDimFactor: { value: 1.0 },
      uBrightness: { value: 1.05 },
      uReducedMotion: { value: 0 },
    },
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.renderOrder = 1;
  group.add(coreMesh);

  // Tight white-lavender inner pinpoint singularity
  const innerSingularityGeo = new THREE.SphereGeometry(0.18, 28, 28);
  const innerSingularityMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#F5F3FF'),
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const innerSingularity = new THREE.Mesh(innerSingularityGeo, innerSingularityMat);
  innerSingularity.renderOrder = 2;
  group.add(innerSingularity);

  // ---- 2. Translucent Fresnel Spherical Veils (Multi-layer optical depth) ----
  const innerVeilGeo = new THREE.SphereGeometry(1.06, 48, 48);
  const outerVeilGeo = new THREE.SphereGeometry(1.36, 48, 48);
  const veilMat = new THREE.ShaderMaterial({
    vertexShader: VEIL_VERTEX_SHADER,
    fragmentShader: VEIL_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPrimary: { value: new THREE.Color('#6D28D9') },
      uHighlight: { value: new THREE.Color('#EDE9FE') },
      uWaveStrength: { value: 0.25 },
      uDimFactor: { value: 1.0 },
      uBrightness: { value: 1.05 },
      uReducedMotion: { value: 0 },
    },
  });
  const innerVeil = new THREE.Mesh(innerVeilGeo, veilMat);
  innerVeil.renderOrder = 2;
  const outerVeil = new THREE.Mesh(outerVeilGeo, veilMat);
  outerVeil.renderOrder = 3;
  group.add(innerVeil, outerVeil);

  // Backface ambient aura halo
  const haloGeo = new THREE.SphereGeometry(1.92, 36, 36);
  const haloMat = new THREE.ShaderMaterial({
    vertexShader: HALO_VERTEX_SHADER,
    fragmentShader: HALO_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uCore: { value: new THREE.Color('#8B5CF6') },
      uPrimary: { value: new THREE.Color('#4C1D95') },
      uDimFactor: { value: 1.0 },
      uBrightness: { value: 1.05 },
    },
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.renderOrder = 0;
  group.add(haloMesh);

  // ---- 3. Subtle microscopic inner geodesic wireframe shell ----
  const icoGeo = new THREE.IcosahedronGeometry(0.96, 2);
  const wireGeo = new THREE.WireframeGeometry(icoGeo);
  const wireMat = new THREE.LineBasicMaterial({
    color: new THREE.Color('#7C3AED'),
    transparent: true,
    opacity: 0.085,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const wireMesh = new THREE.LineSegments(wireGeo, wireMat);
  wireMesh.renderOrder = 2;
  group.add(wireMesh);
  icoGeo.dispose();

  // ---- 4. Orbital Particle Paths & Travelling Energy Beads ----
  const orbitConfigs = [
    { rx: 1.56, rz: 1.48, tiltX: 0.52, tiltZ: 0.34, speed: 0.42, dir: 1, beads: 5 },
    { rx: 1.72, rz: 1.58, tiltX: -0.78, tiltZ: 0.62, speed: 0.31, dir: -1, beads: 4 },
    { rx: 1.42, rz: 1.62, tiltX: 1.18, tiltZ: -0.45, speed: 0.55, dir: 1, beads: 3 },
    { rx: 1.88, rz: 1.82, tiltX: 0.24, tiltZ: -1.04, speed: 0.22, dir: -1, beads: 4 },
  ];

  const beadMat = new THREE.ShaderMaterial({
    vertexShader: ORBIT_BEAD_VERTEX_SHADER,
    fragmentShader: ORBIT_BEAD_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOrbit: { value: new THREE.Color('#A78BFA') },
      uHighlight: { value: new THREE.Color('#FFFFFF') },
      uDimFactor: { value: 1.0 },
      uBrightness: { value: 1.05 },
      uPixelRatio: { value: 1 },
      uPointScale: { value: 1 },
    },
  });

  const tracks: OrbitTrack[] = [];
  const geometriesToDispose: THREE.BufferGeometry[] = [
    coreGeo,
    innerSingularityGeo,
    innerVeilGeo,
    outerVeilGeo,
    haloGeo,
    wireGeo,
  ];
  const materialsToDispose: THREE.Material[] = [
    coreMat,
    innerSingularityMat,
    veilMat,
    haloMat,
    wireMat,
    beadMat,
  ];

  const segments = 128;
  for (const cfg of orbitConfigs) {
    const pivot = new THREE.Group();
    pivot.rotation.set(cfg.tiltX, 0, cfg.tiltZ);

    const pts = new Float32Array(segments * 3);
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      pts[i * 3] = Math.cos(a) * cfg.rx;
      pts[i * 3 + 1] = 0;
      pts[i * 3 + 2] = Math.sin(a) * cfg.rz;
    }

    const ringGeo = new THREE.BufferGeometry();
    ringGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const ringMat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#A78BFA'),
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.LineLoop(ringGeo, ringMat);
    ring.renderOrder = 3;
    pivot.add(ring);

    const beadPositions = new Float32Array(cfg.beads * 3);
    const beadSizes = new Float32Array(cfg.beads);
    const beadPhases: number[] = [];
    for (let b = 0; b < cfg.beads; b++) {
      const phase = (b / cfg.beads) * Math.PI * 2;
      beadPhases.push(phase);
      beadSizes[b] = b === 0 ? 3.2 : 1.7 + (b % 2) * 0.65;
      beadPositions[b * 3] = Math.cos(phase) * cfg.rx;
      beadPositions[b * 3 + 1] = 0;
      beadPositions[b * 3 + 2] = Math.sin(phase) * cfg.rz;
    }

    const beadGeo = new THREE.BufferGeometry();
    beadGeo.setAttribute('position', new THREE.BufferAttribute(beadPositions, 3));
    beadGeo.setAttribute('aSize', new THREE.BufferAttribute(beadSizes, 1));
    const beads = new THREE.Points(beadGeo, beadMat);
    beads.frustumCulled = false;
    beads.renderOrder = 5;
    pivot.add(beads);

    group.add(pivot);
    geometriesToDispose.push(ringGeo, beadGeo);
    materialsToDispose.push(ringMat);

    tracks.push({
      pivot,
      ring,
      ringMat,
      beads,
      beadPositions,
      rx: cfg.rx,
      rz: cfg.rz,
      speed: cfg.speed,
      direction: cfg.dir,
      beadPhases,
    });
  }

  // ---- 5. Concentric Listening / Pulse Energy Wave Rings ----
  const waveRingCount = 3;
  const waveRings: Array<{ mesh: THREE.LineLoop; mat: THREE.LineBasicMaterial; offset: number }> = [];
  const waveSegs = 96;
  const wavePts = new Float32Array(waveSegs * 3);
  for (let i = 0; i < waveSegs; i++) {
    const a = (i / waveSegs) * Math.PI * 2;
    wavePts[i * 3] = Math.cos(a) * 1.38;
    wavePts[i * 3 + 1] = Math.sin(a) * 1.38;
    wavePts[i * 3 + 2] = 0;
  }
  const sharedWaveGeo = new THREE.BufferGeometry();
  sharedWaveGeo.setAttribute('position', new THREE.BufferAttribute(wavePts, 3));
  geometriesToDispose.push(sharedWaveGeo);

  for (let w = 0; w < waveRingCount; w++) {
    const wMat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#EDE9FE'),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const wRing = new THREE.LineLoop(sharedWaveGeo, wMat);
    wRing.renderOrder = 2;
    group.add(wRing);
    materialsToDispose.push(wMat);
    waveRings.push({ mesh: wRing, mat: wMat, offset: w / waveRingCount });
  }

  return {
    group,
    update(params: OrbitalUpdateParams) {
      const motion = params.reducedMotion ? 0.14 : 1.0;
      const d = THREE.MathUtils.clamp(params.disintegrate, 0, 1);
      const cohesiveFade = Math.max(0, 1 - d * 1.35);
      const coreFlare = 1 + Math.sin(d * Math.PI) * 0.45;
      const effectiveDim = params.dimFactor * cohesiveFade;

      // Update plasma core
      const cu = coreMat.uniforms;
      cu.uTime.value = params.time;
      cu.uCore.value.copy(params.core);
      cu.uPrimary.value.copy(params.primary);
      cu.uSecondary.value.copy(params.secondary);
      cu.uHighlight.value.copy(params.highlight);
      cu.uCoreBrightness.value = params.coreBrightness * coreFlare;
      cu.uAudioLevel.value = params.audioLevel;
      cu.uDimFactor.value = params.dimFactor * Math.max(0.08, 1 - d * 0.92);
      cu.uBrightness.value = params.brightness;
      cu.uReducedMotion.value = params.reducedMotion ? 1 : 0;

      const pRate = params.pulseRate ?? 1.0;
      const pAmp = params.pulseAmplitude ?? 0.035;
      const regularity = THREE.MathUtils.clamp(params.orbitalRegularity ?? 0.8, 0, 1);
      const irregularity = 1 - regularity;

      const coreScale =
        (0.94 +
          params.audioLevel * 0.22 +
          Math.sin(params.time * 1.2 * pRate * motion) * (0.025 + pAmp * 0.9)) *
        params.expansion *
        (1 - d * 0.42);
      coreMesh.scale.setScalar(Math.max(0.2, coreScale));
      innerSingularity.scale.setScalar(
        (0.85 + params.audioLevel * 0.65 + (params.coreBrightness - 1) * 0.35) * (1 - d * 0.6),
      );
      innerSingularityMat.color.copy(params.highlight);
      innerSingularityMat.opacity = THREE.MathUtils.clamp(
        (0.28 + params.coreBrightness * 0.18 + params.audioLevel * 0.28) * effectiveDim,
        0.02,
        0.85,
      );

      // Update translucent Fresnel veils
      const vu = veilMat.uniforms;
      vu.uTime.value = params.time;
      vu.uPrimary.value.copy(params.primary);
      vu.uHighlight.value.copy(params.highlight);
      vu.uWaveStrength.value = params.waveStrength;
      vu.uDimFactor.value = effectiveDim;
      vu.uBrightness.value = params.brightness;
      vu.uReducedMotion.value = params.reducedMotion ? 1 : 0;
      innerVeil.scale.setScalar(
        params.expansion * (0.98 + d * 0.9 + Math.sin(params.time * 0.9 * motion) * 0.015),
      );
      outerVeil.scale.setScalar(params.expansion * (1.0 + d * 1.35 + params.audioLevel * 0.06));

      // Update aura halo
      haloMat.uniforms.uCore.value.copy(params.core);
      haloMat.uniforms.uPrimary.value.copy(params.primary);
      haloMat.uniforms.uDimFactor.value = params.dimFactor * Math.max(0.18, 1 - d * 0.72);
      haloMat.uniforms.uBrightness.value = params.brightness;
      haloMesh.scale.setScalar(params.expansion * (0.98 + d * 0.65 + params.audioLevel * 0.08));

      // Update micro-geodesic inner lattice
      wireMat.color.copy(params.orbitColor);
      wireMat.opacity = THREE.MathUtils.clamp(
        (0.055 + params.waveStrength * 0.09) * effectiveDim,
        0,
        0.22,
      );
      wireMesh.rotation.y -= params.delta * 0.14 * params.orbitSpeed * motion;
      wireMesh.rotation.x += params.delta * 0.07 * params.orbitSpeed * motion;
      wireMesh.scale.setScalar(params.expansion * (0.96 + d * 1.2 + params.audioLevel * 0.04));

      // Update orbital paths & beads
      beadMat.uniforms.uOrbit.value.copy(params.orbitColor);
      beadMat.uniforms.uHighlight.value.copy(params.highlight);
      beadMat.uniforms.uDimFactor.value = params.dimFactor * Math.max(0.15, 1 - d * 0.85);
      beadMat.uniforms.uBrightness.value = params.brightness;
      beadMat.uniforms.uPixelRatio.value = params.pixelRatio;
      beadMat.uniforms.uPointScale.value = params.pointScale;

      const orbitSpread = 1 + d * 1.15;
      for (let i = 0; i < tracks.length; i++) {
        const track = tracks[i];
        const wobble =
          irregularity > 0.01
            ? Math.sin(params.time * (0.9 + i * 0.35) * motion + i * 1.7) * irregularity * 0.14
            : 0;
        track.pivot.rotation.y +=
          params.delta * 0.11 * track.direction * params.orbitSpeed * motion * (1 + d * 0.8);
        track.pivot.rotation.x +=
          params.delta * (0.03 * track.speed * params.orbitSpeed + wobble * 0.45) * motion;
        track.ringMat.color.copy(params.orbitColor);
        track.ringMat.opacity = THREE.MathUtils.clamp(
          (0.09 + params.waveStrength * 0.09 + params.audioLevel * 0.06) * effectiveDim,
          0,
          0.32,
        );
        track.ring.scale.setScalar(orbitSpread * (1 + wobble * 0.22));

        const posAttr = track.beads.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let b = 0; b < track.beadPhases.length; b++) {
          track.beadPhases[b] +=
            params.delta * track.speed * track.direction * params.orbitSpeed * motion * 1.4;
          const phase = track.beadPhases[b];
          const radialPerturb =
            1 + Math.sin(phase * 3.0 + params.time * 1.3 * motion) * irregularity * 0.08;
          track.beadPositions[b * 3] = Math.cos(phase) * track.rx * orbitSpread * radialPerturb;
          track.beadPositions[b * 3 + 1] =
            Math.sin(phase * 2.0) * (0.03 + irregularity * 0.18 + d * 0.55);
          track.beadPositions[b * 3 + 2] = Math.sin(phase) * track.rz * orbitSpread * radialPerturb;
        }
        posAttr.needsUpdate = true;
      }

      // Concentric listening / speaking energy waves
      for (let w = 0; w < waveRings.length; w++) {
        const wr = waveRings[w];
        const cycle = (params.time * 0.52 * motion + wr.offset) % 1;
        const scale = 0.96 + cycle * (0.48 + params.waveStrength * 0.35);
        wr.mesh.scale.setScalar(scale * params.expansion);
        const fade = Math.sin(cycle * Math.PI);
        wr.mat.color.copy(params.highlight);
        wr.mat.opacity =
          fade * Math.max(0, params.waveStrength - 0.18) * 0.28 * effectiveDim * (params.reducedMotion ? 0.2 : 1);
      }
    },
    dispose() {
      for (const g of geometriesToDispose) g.dispose();
      for (const m of materialsToDispose) m.dispose();
    },
  };
}
