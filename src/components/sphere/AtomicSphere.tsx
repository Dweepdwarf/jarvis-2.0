import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { getEmotionProfile } from '../../controllers/EmotionController';
import { getSphereStateProfile } from '../../controllers/SphereStateController';
import { normalizeCustomPalette } from '../../services/spherePalette';
import type {
  EmotionKey,
  ParticleQuality,
  SphereCustomPalette,
  SphereState,
} from '../../types/jarvis';
import { createOrbitalSystem } from './OrbitalSystem';
import { createParticleSystem } from './ParticleSystem';

export interface AtomicSphereProps {
  emotion: EmotionKey;
  state: SphereState;
  sizeMultiplier?: number;
  animationSpeed?: number;
  brightness?: number;
  sphereOpacity?: number;
  energyPulse?: number;
  colorMode?: 'emotion' | 'custom';
  customPalette?: SphereCustomPalette;
  particleQuality?: ParticleQuality;
  reducedMotion?: boolean;
  mouseSensitivity?: number;
  cursorFollow?: boolean;
  audioLevel?: number;
  /** 0 = cohesive sphere, 1 = fully disintegrated drifting atoms */
  disintegration?: number;
  /** Enable direct 3D drag orbit, shift-drag pan, scroll/pinch to disintegrate, and double-click reset */
  interactive?: boolean;
  onDisintegrationChange?: (next: number) => void;
  onResetView?: () => void;
  variant?: 'hero' | 'compact' | 'preview';
  className?: string;
}

// Module-scoped reusable Color instances to guarantee zero GC inside animation loop
const _targetPrimary = new THREE.Color();
const _targetSecondary = new THREE.Color();
const _targetHighlight = new THREE.Color();
const _targetCore = new THREE.Color();
const _targetOrbit = new THREE.Color();
const _alertRed = new THREE.Color('#DC2626');
const _alertDark = new THREE.Color('#7F1D1D');
const _alertCore = new THREE.Color('#EF4444');
const _alertOrbit = new THREE.Color('#FCA5A5');

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererString = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererString);
  } catch {
    return true;
  }
}

export const AtomicSphere: React.FC<AtomicSphereProps> = ({
  emotion,
  state,
  sizeMultiplier = 1,
  animationSpeed = 1,
  brightness = 1.05,
  sphereOpacity = 1,
  energyPulse = 1,
  colorMode = 'emotion',
  customPalette,
  particleQuality = 'high',
  reducedMotion = false,
  mouseSensitivity = 1,
  cursorFollow = true,
  audioLevel = 0,
  disintegration = 0,
  interactive = false,
  onDisintegrationChange,
  onResetView,
  variant = 'hero',
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [isGrabbing, setIsGrabbing] = useState(false);

  // Store reactive props in refs so React UI updates never rebuild the WebGL context
  const livePropsRef = useRef({
    emotion,
    state,
    sizeMultiplier,
    animationSpeed,
    brightness,
    sphereOpacity,
    energyPulse,
    colorMode,
    customPalette,
    reducedMotion,
    mouseSensitivity,
    cursorFollow,
    audioLevel,
    disintegration,
    interactive,
    onDisintegrationChange,
    onResetView,
    variant,
  });

  useEffect(() => {
    livePropsRef.current = {
      emotion,
      state,
      sizeMultiplier,
      animationSpeed,
      brightness,
      sphereOpacity,
      energyPulse,
      colorMode,
      customPalette,
      reducedMotion,
      mouseSensitivity,
      cursorFollow,
      audioLevel,
      disintegration,
      interactive,
      onDisintegrationChange,
      onResetView,
      variant,
    };
  }, [
    emotion,
    state,
    sizeMultiplier,
    animationSpeed,
    brightness,
    sphereOpacity,
    energyPulse,
    colorMode,
    customPalette,
    reducedMotion,
    mouseSensitivity,
    cursorFollow,
    audioLevel,
    disintegration,
    interactive,
    onDisintegrationChange,
    onResetView,
    variant,
  ]);

  const activeQuality = variant === 'compact' ? 'balanced' : particleQuality;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const pixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(pixelRatio);
    renderer.setClearColor(0x000000, 0);

    const width = Math.max(container.clientWidth, 120);
    const height = Math.max(container.clientHeight, 120);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const baseCameraZ = variant === 'compact' ? 4.35 : variant === 'hero' ? 5.45 : 4.85;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 50);
    camera.position.set(0, 0, baseCameraZ);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const particles = createParticleSystem(activeQuality);
    const orbitals = createOrbitalSystem();
    rootGroup.add(orbitals.group);
    rootGroup.add(particles.group);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const initialEmotion = getEmotionProfile(livePropsRef.current.emotion);
    const initialState = getSphereStateProfile(livePropsRef.current.state);
    const initialCustom =
      livePropsRef.current.colorMode === 'custom' && livePropsRef.current.customPalette
        ? normalizeCustomPalette(livePropsRef.current.customPalette, {
            primary: initialEmotion.primary,
            secondary: initialEmotion.secondary,
            highlight: initialEmotion.highlight,
            core: initialEmotion.core,
            orbit: initialEmotion.orbit,
          })
        : null;

    const currentPrimary = new THREE.Color(initialCustom ? initialCustom.primary : initialEmotion.primary);
    const currentSecondary = new THREE.Color(initialCustom ? initialCustom.secondary : initialEmotion.secondary);
    const currentHighlight = new THREE.Color(initialCustom ? initialCustom.highlight : initialEmotion.highlight);
    const currentCore = new THREE.Color(initialCustom ? initialCustom.core : initialEmotion.core);
    const currentOrbit = new THREE.Color(initialCustom ? initialCustom.orbit : initialEmotion.orbit);

    let currentExpansion = initialState.expansion * initialEmotion.physics.expansionModifier;
    let currentInwardPull = initialState.inwardPull + initialEmotion.physics.inwardBias;
    let currentTurbulence = initialEmotion.turbulence;
    let currentWave = initialState.waveStrength;
    let currentCoreBright = initialState.coreBrightness;
    let currentConnOpacity = initialState.connectionOpacity;
    let currentOrbitSpeed = initialState.orbitSpeed * initialEmotion.physics.orbitSpeedModifier;
    let currentDim = initialState.dimFactor * initialEmotion.physics.brightnessModifier;
    let currentSpread = initialEmotion.physics.particleSpread;
    let currentRegularity = initialEmotion.physics.orbitalRegularity;
    let currentPulseRate = initialEmotion.pulseRate;
    let currentPulseAmp = initialEmotion.physics.pulseAmplitude;
    let currentScale = livePropsRef.current.sizeMultiplier;
    let currentAudio = livePropsRef.current.audioLevel;
    let currentDisintegrate = livePropsRef.current.disintegration;

    // Expressive pointer parallax
    let pointerX = 0;
    let pointerY = 0;
    let dampedPointerX = 0;
    let dampedPointerY = 0;

    // Direct 3D drag rotation + inertia + Shift-drag pan + pinch zoom
    let userRotX = 0;
    let userRotY = 0;
    let velRotX = 0;
    let velRotY = 0;
    let panX = 0;
    let panY = 0;
    let targetPanX = 0;
    let targetPanY = 0;

    let dragging = false;
    let panMode = false;
    let lastClientX = 0;
    let lastClientY = 0;
    const activePointers = new Map<number, { x: number; y: number }>();
    let lastPinchDist = 0;

    const handleGlobalPointerMove = (e: PointerEvent) => {
      if (!livePropsRef.current.cursorFollow) return;
      pointerX = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      pointerY = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
    };

    const handleGlobalPointerLeave = () => {
      pointerX = 0;
      pointerY = 0;
    };

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (!livePropsRef.current.interactive) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      container.setPointerCapture(e.pointerId);

      if (activePointers.size === 1) {
        dragging = true;
        panMode = e.shiftKey || e.button === 2;
        lastClientX = e.clientX;
        lastClientY = e.clientY;
        velRotX = 0;
        velRotY = 0;
        setIsGrabbing(true);
      } else if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    };

    const onCanvasPointerMove = (e: PointerEvent) => {
      if (!livePropsRef.current.interactive || !activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (lastPinchDist > 0) {
          const delta = (dist - lastPinchDist) * 0.0042;
          const next = THREE.MathUtils.clamp(
            livePropsRef.current.disintegration + delta,
            0,
            1,
          );
          livePropsRef.current.onDisintegrationChange?.(next);
        }
        lastPinchDist = dist;
        return;
      }

      if (!dragging) return;
      const dx = e.clientX - lastClientX;
      const dy = e.clientY - lastClientY;
      lastClientX = e.clientX;
      lastClientY = e.clientY;

      const sens = Math.max(0.3, livePropsRef.current.mouseSensitivity);
      if (panMode || e.shiftKey) {
        const panScale = 0.0068 * sens;
        targetPanX = THREE.MathUtils.clamp(targetPanX + dx * panScale, -2.6, 2.6);
        targetPanY = THREE.MathUtils.clamp(targetPanY - dy * panScale, -1.9, 1.9);
      } else {
        const rotScale = 0.0085 * sens;
        velRotY = dx * rotScale;
        velRotX = dy * rotScale;
        userRotY += velRotY;
        userRotX = THREE.MathUtils.clamp(userRotX + velRotX, -Math.PI * 0.9, Math.PI * 0.9);
      }
    };

    const onCanvasPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      try {
        container.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      if (activePointers.size < 2) {
        lastPinchDist = 0;
      }
      if (activePointers.size === 0) {
        dragging = false;
        panMode = false;
        setIsGrabbing(false);
      }
    };

    // Scroll gesture directly disintegrates and reassembles the atoms
    const onWheel = (e: WheelEvent) => {
      if (!livePropsRef.current.interactive) return;
      e.preventDefault();
      const delta = e.deltaY * 0.0014;
      const next = THREE.MathUtils.clamp(
        livePropsRef.current.disintegration + delta,
        0,
        1,
      );
      livePropsRef.current.onDisintegrationChange?.(next);
    };

    const onDoubleClick = () => {
      if (!livePropsRef.current.interactive) return;
      userRotX = 0;
      userRotY = 0;
      velRotX = 0;
      velRotY = 0;
      targetPanX = 0;
      targetPanY = 0;
      livePropsRef.current.onResetView?.();
    };

    const onContextMenu = (e: MouseEvent) => {
      if (livePropsRef.current.interactive) {
        e.preventDefault();
      }
    };

    window.addEventListener('pointermove', handleGlobalPointerMove, { passive: true });
    window.addEventListener('pointerleave', handleGlobalPointerLeave);
    container.addEventListener('pointerdown', onCanvasPointerDown);
    container.addEventListener('pointermove', onCanvasPointerMove);
    container.addEventListener('pointerup', onCanvasPointerUp);
    container.addEventListener('pointercancel', onCanvasPointerUp);
    container.addEventListener('wheel', onWheel, { passive: false });
    container.addEventListener('dblclick', onDoubleClick);
    container.addEventListener('contextmenu', onContextMenu);

    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(Math.floor(entry.contentRect.width), 64);
      const h = Math.max(Math.floor(entry.contentRect.height), 64);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    let frameId = 0;
    let disposed = false;
    let lastNow = performance.now();
    let elapsedSimTime = 0;
    let autoSpinY = 0;
    let lastOpacity = -1;

    const prefersReducedQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 90);
      }
    }

    function tick() {
      if (disposed) return;

      const now = performance.now();
      const rawDelta = Math.min((now - lastNow) / 1000, 0.08);
      lastNow = now;

      const p = livePropsRef.current;
      const emo = getEmotionProfile(p.emotion);
      const st = getSphereStateProfile(p.state);
      const isReduced = p.reducedMotion || Boolean(prefersReducedQuery?.matches);

      const speedFactor =
        p.animationSpeed * emo.speedMultiplier * st.speedMultiplier * (isReduced ? 0.22 : 1);
      elapsedSimTime += rawDelta * speedFactor;

      const colorLambda = isReduced ? 12 : 9.0;
      const activeCustom =
        p.colorMode === 'custom' && p.customPalette
          ? normalizeCustomPalette(p.customPalette, {
              primary: emo.primary,
              secondary: emo.secondary,
              highlight: emo.highlight,
              core: emo.core,
              orbit: emo.orbit,
            })
          : null;
      _targetPrimary.set(activeCustom ? activeCustom.primary : emo.primary);
      _targetSecondary.set(activeCustom ? activeCustom.secondary : emo.secondary);
      _targetHighlight.set(activeCustom ? activeCustom.highlight : emo.highlight);
      _targetCore.set(activeCustom ? activeCustom.core : emo.core);
      _targetOrbit.set(activeCustom ? activeCustom.orbit : emo.orbit);

      if (p.state === 'error') {
        _targetPrimary.lerp(_alertRed, 0.72);
        _targetSecondary.lerp(_alertDark, 0.78);
        _targetCore.lerp(_alertCore, 0.82);
        _targetOrbit.lerp(_alertOrbit, 0.7);
      }

      const blend = 1 - Math.exp(-colorLambda * rawDelta);
      currentPrimary.lerp(_targetPrimary, blend);
      currentSecondary.lerp(_targetSecondary, blend);
      currentHighlight.lerp(_targetHighlight, blend);
      currentCore.lerp(_targetCore, blend);
      currentOrbit.lerp(_targetOrbit, blend);

      const targetExpansion = st.expansion * emo.physics.expansionModifier;
      const targetInwardPull = st.inwardPull + emo.physics.inwardBias;
      const targetOrbitSpeed = st.orbitSpeed * emo.physics.orbitSpeedModifier;
      const targetDim = st.dimFactor * emo.physics.brightnessModifier;

      currentExpansion = THREE.MathUtils.damp(currentExpansion, targetExpansion, 3.0, rawDelta);
      currentInwardPull = THREE.MathUtils.damp(currentInwardPull, targetInwardPull, 3.0, rawDelta);
      currentTurbulence = THREE.MathUtils.damp(currentTurbulence, emo.turbulence, 2.8, rawDelta);
      currentWave = THREE.MathUtils.damp(
        currentWave,
        Math.max(st.waveStrength, emo.waveIntensity * 0.58),
        3.2,
        rawDelta,
      );
      currentCoreBright = THREE.MathUtils.damp(currentCoreBright, st.coreBrightness, 3.2, rawDelta);
      currentConnOpacity = THREE.MathUtils.damp(
        currentConnOpacity,
        st.connectionOpacity,
        3.2,
        rawDelta,
      );
      currentOrbitSpeed = THREE.MathUtils.damp(currentOrbitSpeed, targetOrbitSpeed, 2.8, rawDelta);
      currentDim = THREE.MathUtils.damp(currentDim, targetDim, 2.6, rawDelta);
      currentSpread = THREE.MathUtils.damp(currentSpread, emo.physics.particleSpread, 2.8, rawDelta);
      currentRegularity = THREE.MathUtils.damp(
        currentRegularity,
        emo.physics.orbitalRegularity,
        2.8,
        rawDelta,
      );
      currentPulseRate = THREE.MathUtils.damp(currentPulseRate, emo.pulseRate, 2.8, rawDelta);
      const pulseMultiplier = THREE.MathUtils.clamp(p.energyPulse ?? 1, 0.3, 1.8);
      currentPulseAmp = THREE.MathUtils.damp(
        currentPulseAmp,
        emo.physics.pulseAmplitude * pulseMultiplier,
        2.8,
        rawDelta,
      );
      currentScale = THREE.MathUtils.damp(currentScale, p.sizeMultiplier, 4.5, rawDelta);
      currentAudio = THREE.MathUtils.damp(currentAudio, p.audioLevel, 10.0, rawDelta);
      currentDisintegrate = THREE.MathUtils.damp(
        currentDisintegrate,
        THREE.MathUtils.clamp(p.disintegration, 0, 1),
        4.2,
        rawDelta,
      );
      const nextOpacity = THREE.MathUtils.clamp(p.sphereOpacity ?? 1, 0.35, 1);
      if (Math.abs(nextOpacity - lastOpacity) > 0.001) {
        renderer.domElement.style.opacity = String(nextOpacity);
        lastOpacity = nextOpacity;
      }
      camera.position.z = baseCameraZ;

      // Apply angular momentum / friction after releasing drag
      if (!dragging) {
        const friction = Math.exp(-3.4 * rawDelta);
        velRotX *= friction;
        velRotY *= friction;
        userRotY += velRotY;
        userRotX = THREE.MathUtils.clamp(userRotX + velRotX, -Math.PI * 0.9, Math.PI * 0.9);
      }

      // Expressive cursor follow & movement
      const followRange = p.interactive ? 1.4 : 1.0;
      const targetPx = p.cursorFollow ? pointerX * p.mouseSensitivity * followRange : 0;
      const targetPy = p.cursorFollow ? pointerY * p.mouseSensitivity * followRange : 0;
      dampedPointerX = THREE.MathUtils.damp(dampedPointerX, targetPx, 4.6, rawDelta);
      dampedPointerY = THREE.MathUtils.damp(dampedPointerY, targetPy, 4.6, rawDelta);
      panX = THREE.MathUtils.damp(panX, targetPanX, 6.0, rawDelta);
      panY = THREE.MathUtils.damp(panY, targetPanY, 6.0, rawDelta);

      const motionMult = isReduced ? 0.14 : 1;
      if (!dragging) {
        autoSpinY += rawDelta * 0.18 * st.orbitSpeed * motionMult;
      }

      rootGroup.rotation.y = autoSpinY + userRotY + dampedPointerX * 0.14;
      rootGroup.rotation.x =
        userRotX + dampedPointerY * 0.34 + Math.sin(elapsedSimTime * 0.28) * 0.08 * motionMult;
      rootGroup.rotation.z = -dampedPointerX * 0.18;

      // Wider elastic floating movement across the viewport
      const heroLiftY = p.variant === 'hero' ? 0.34 : 0;
      rootGroup.position.x = panX + dampedPointerX * (p.interactive ? 0.38 : 0.16);
      rootGroup.position.y =
        heroLiftY +
        panY -
        dampedPointerY * (p.interactive ? 0.28 : 0.12) +
        Math.sin(elapsedSimTime * 0.65) * 0.055 * motionMult;
      rootGroup.scale.setScalar(currentScale * (p.variant === 'compact' ? 0.96 : 1.0));

      const pointScale = p.variant === 'compact' ? 1.5 : p.variant === 'preview' ? 1.2 : 1.12;

      particles.update({
        time: elapsedSimTime,
        primary: currentPrimary,
        secondary: currentSecondary,
        highlight: currentHighlight,
        expansion: currentExpansion,
        inwardPull: currentInwardPull,
        turbulence: currentTurbulence,
        waveStrength: currentWave,
        audioLevel: currentAudio,
        connectionOpacity: currentConnOpacity,
        brightness: p.brightness,
        dimFactor: currentDim,
        disintegrate: currentDisintegrate,
        particleSpread: currentSpread,
        pulseRate: currentPulseRate,
        pulseAmplitude: currentPulseAmp,
        pixelRatio,
        pointScale,
        reducedMotion: isReduced,
      });

      orbitals.update({
        time: elapsedSimTime,
        delta: rawDelta,
        primary: currentPrimary,
        secondary: currentSecondary,
        highlight: currentHighlight,
        core: currentCore,
        orbitColor: currentOrbit,
        orbitSpeed: currentOrbitSpeed,
        coreBrightness: currentCoreBright,
        waveStrength: currentWave,
        audioLevel: currentAudio,
        expansion: currentExpansion,
        dimFactor: currentDim,
        brightness: p.brightness,
        disintegrate: currentDisintegrate,
        orbitalRegularity: currentRegularity,
        pulseRate: currentPulseRate,
        pulseAmplitude: currentPulseAmp,
        pixelRatio,
        pointScale,
        reducedMotion: isReduced,
      });

      if (!contextLost) {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', handleGlobalPointerMove);
      window.removeEventListener('pointerleave', handleGlobalPointerLeave);
      container.removeEventListener('pointerdown', onCanvasPointerDown);
      container.removeEventListener('pointermove', onCanvasPointerMove);
      container.removeEventListener('pointerup', onCanvasPointerUp);
      container.removeEventListener('pointercancel', onCanvasPointerUp);
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('dblclick', onDoubleClick);
      container.removeEventListener('contextmenu', onContextMenu);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      particles.dispose();
      orbitals.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [activeQuality, variant]);

  if (webglUnavailable) {
    const emo = getEmotionProfile(emotion);
    const palette =
      colorMode === 'custom' && customPalette
        ? normalizeCustomPalette(customPalette, {
            primary: emo.primary,
            secondary: emo.secondary,
            highlight: emo.highlight,
            core: emo.core,
            orbit: emo.orbit,
          })
        : emo;
    return (
      <div
        className={`relative flex items-center justify-center ${className}`}
        aria-label={`Atomic sphere preview in ${emo.label} state`}
      >
        <div
          className="h-56 w-56 rounded-full"
          style={{
            background: `radial-gradient(circle at 42% 38%, ${palette.highlight} 0%, ${palette.core} 24%, ${palette.primary} 55%, ${palette.secondary} 78%, transparent 100%)`,
            boxShadow: `0 0 80px ${palette.primary}66`,
            opacity: Math.min(1, brightness * 0.9 * (sphereOpacity ?? 1)),
          }}
        />
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      style={{ touchAction: interactive ? 'none' : 'auto' }}
      className={`relative h-full w-full select-none ${
        interactive ? (isGrabbing ? 'cursor-grabbing' : 'cursor-grab') : ''
      } ${className}`}
      role="img"
      aria-label={`JARVIS 3D atomic sphere in ${state} state with ${emotion} expression`}
    />
  );
};
