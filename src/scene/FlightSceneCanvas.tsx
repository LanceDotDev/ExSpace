import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  FlightControlInput,
  FlightSimulationState,
  createInitialFlightState,
  getActiveGate,
  getGateDistanceMeters,
  getProgradeDirectionWorld,
  stepFlightSimulation,
} from '../sim/flightController';
import { getTrueOrbitalPosition } from '../sim/floatingOrigin';
import { lengthVec3 } from '../sim/mathTypes';
import { createProceduralTextures } from './proceduralTextures';
import { createCorvetteRig } from './corvetteMesh';
import { createSpaceEnvironment } from './spaceEnvironment';
import { createCombatVisuals } from './combatVisuals';
import { createLevel2Visuals } from './level2Visuals';
import { createStationVisuals } from './stationVisuals';
import { FlightAudioEngine } from './flightAudio';
import {
  TURRET_MUZZLE_SPEED_MPS,
  solveBallisticLeadPoint,
} from '../sim/combatSystem';
import type { LevelId } from '../sim/level2System';
import type { AlertHudSnapshot, PdcHudSnapshot } from '../components/RedAlertAndWeaponsUI';
import {
  RadarBlip,
  RadarInputEntity,
  computeRadarBlips,
  projectDirectionEdgeClamped,
} from '../sim/hudProjection';
import { rotateVec3ByQuat } from '../sim/mathTypes';

export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';
export type CameraMode = 'chase' | 'cockpit' | 'inspect';

export interface HudTelemetrySnapshot {
  speedMps: number;
  propellantKg: number;
  maxPropellantKg: number;
  totalMassKg: number;
  comZ: number;
  truePosKm: { x: number; y: number; z: number };
  localPosDistM: number;
  originShifts: number;
  gMag: number;
  gVec: { x: number; y: number; z: number };
  peakG: number;
  gStrain: number;
  consciousnessPct: number;
  pilotUnconscious: boolean;
  unconsciousTimerSec: number;
  juiceRemainingSec: number;
  juiceDosesLeft: number;
  gLocCount: number;
  hullHeatPct: number;
  thermalThrottled: boolean;
  flipRetroActive: boolean;
  gStatus: 'nominal' | 'strain' | 'critical' | 'gloc';
  flightAssist: boolean;
  xrayMode: boolean;
  overburnActive: boolean;
  brakeActive: boolean;
  cameraMode: CameraMode;
  muted: boolean;
  gatesCleared: number;
  totalGates: number;
  activeGateLabel: string;
  activeGateDistM: number;
  targetsRemaining: number;
  totalTargets: number;
  collectiblesCollected: number;
  totalCollectibles: number;
  lastPickupLabel: string;
  lastPickupActive: boolean;
  radarBlips: RadarBlip[];
  shotsFired: number;
  hitsScored: number;
  lastHitLabel: string;
  lastHitActive: boolean;
  fireActive: boolean;
  cannonActive: boolean;
  rocketActive: boolean;
  freeLookAimActive: boolean;
  turretMode: 'ai-track' | 'manual-cursor';
  elapsedSeconds: number;
  courseClearTimeSec: number | null;
  levelId: LevelId;
  level2: {
    hullHp: number;
    maxHullHp: number;
    playerDestroyed: boolean;
    torpedoMagRemaining: number;
    torpedoMaxMag: number;
    torpedoTubeReloadPct: number;
    lockProgress01: number;
    firingSolutionReady: boolean;
    unlinkedTorpedoes: number;
    pdcSystemActive: boolean;
    missilesIntercepted: number;
    hazardsDestroyed: number;
    enemiesDestroyed: number;
    lastEventLabel: string;
    lastEventActive: boolean;
    alert: AlertHudSnapshot;
    pdcs: PdcHudSnapshot[];
  } | null;
}

export interface FlightActionsHandle {
  resetFlight: (nextLevelId?: LevelId) => void;
  toggleFlightAssist: () => void;
  toggleXray: () => void;
  cycleCamera: () => void;
  toggleMute: () => void;
  triggerJuice: () => void;
  cycleTarget: () => void;
  reloadPdc: () => void;
  togglePdc: () => void;
  setFlipRetroHeld: (held: boolean) => void;
  setBrakeHeld: (held: boolean) => void;
  setOverburnHeld: (held: boolean) => void;
  setFireHeld: (held: boolean) => void;
  setCannonsHeld: (held: boolean) => void;
  setRocketsHeld: (held: boolean) => void;
  setFreeLookHeld: (held: boolean) => void;
}

interface FlightSceneCanvasProps {
  gameState: GameScreenState;
  levelId: LevelId;
  onTelemetry: (snapshot: HudTelemetrySnapshot) => void;
  onCourseComplete: (snapshot: HudTelemetrySnapshot) => void;
  onPauseToggle: () => void;
  actionsRef: React.MutableRefObject<FlightActionsHandle | null>;
}

const FIXED_DT = 1 / 60;

// Pre-allocated scratch math objects (zero GC inside frame loop)
const _camTargetPos = new THREE.Vector3();
const _camDesiredOffset = new THREE.Vector3();
const _camDesiredLook = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3();
const _shipWorldPos = new THREE.Vector3();
const _shipQuat = new THREE.Quaternion();
const _prevShipPos = new THREE.Vector3();
const _prevShipQuat = new THREE.Quaternion();
const _currShipPos = new THREE.Vector3();
const _currShipQuat = new THREE.Quaternion();
const _projVec = new THREE.Vector3();
const _aimRayDir = new THREE.Vector3();
const _freeLookDirLocal = new THREE.Vector3();
const _freeLookDirWorld = new THREE.Vector3();
const _shipUpWorld = new THREE.Vector3();
const _projScreenOut = { x: 0, y: 0 };
const _camQuatScratch = { x: 0, y: 0, z: 0, w: 1 };
const _turretWorldScratch = { x: 0, y: 0, z: 0 };
const _localForwardVec = { x: 0, y: 0, z: -1 };

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const FlightSceneCanvas: React.FC<FlightSceneCanvasProps> = ({
  gameState,
  levelId,
  onTelemetry,
  onCourseComplete,
  onPauseToggle,
  actionsRef,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const gateMarkerRef = useRef<HTMLDivElement | null>(null);
  const gateDistSpanRef = useRef<HTMLSpanElement | null>(null);
  const progradeMarkerRef = useRef<HTMLDivElement | null>(null);
  const progradeArrowRef = useRef<HTMLDivElement | null>(null);
  const progradeSpeedSpanRef = useRef<HTMLSpanElement | null>(null);
  const mouseAimCursorRef = useRef<HTMLDivElement | null>(null);
  const mouseAimRingRef = useRef<SVGCircleElement | null>(null);
  const mouseAimDotRef = useRef<SVGCircleElement | null>(null);
  const mouseAimLabelRef = useRef<HTMLSpanElement | null>(null);
  const shipBoreRef = useRef<HTMLDivElement | null>(null);
  const targetMarkerRef = useRef<HTMLDivElement | null>(null);
  const targetInfoSpanRef = useRef<HTMLSpanElement | null>(null);
  const leadPipRef = useRef<HTMLDivElement | null>(null);
  const pdcReticleRefs = useRef<Array<HTMLDivElement | null>>([null, null, null, null]);
  const pdcReticleRingRefs = useRef<Array<SVGCircleElement | null>>([null, null, null, null]);
  const vignetteRef = useRef<HTMLDivElement | null>(null);

  const gameStateRef = useRef<GameScreenState>(gameState);
  gameStateRef.current = gameState;
  const levelIdRef = useRef<LevelId>(levelId);
  levelIdRef.current = levelId;

  const callbacksRef = useRef({ onTelemetry, onCourseComplete, onPauseToggle });
  callbacksRef.current = { onTelemetry, onCourseComplete, onPauseToggle };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05080f);
    scene.fog = new THREE.FogExp2(0x05080f, 0.00024);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.2, 6500);

    // 3-Point Orbital Lighting Rig (warm solar key + cool fill + sharp rim)
    const sunKey = new THREE.DirectionalLight(0xfff1d6, 2.4);
    sunKey.position.set(140, 95, 110);
    if (!isSoftwareGl) {
      sunKey.castShadow = true;
      sunKey.shadow.mapSize.set(1024, 1024);
      sunKey.shadow.camera.near = 20;
      sunKey.shadow.camera.far = 360;
      const d = 24;
      sunKey.shadow.camera.left = -d;
      sunKey.shadow.camera.right = d;
      sunKey.shadow.camera.top = d;
      sunKey.shadow.camera.bottom = -d;
      sunKey.shadow.bias = -0.0005;
      sunKey.shadow.normalBias = 0.02;
    }
    scene.add(sunKey);

    const hemiFill = new THREE.HemisphereLight(0x38bdf8, 0x0f172a, 0.72);
    scene.add(hemiFill);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 1.15);
    rimLight.position.set(-90, -45, -140);
    scene.add(rimLight);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const textures = createProceduralTextures(maxAnisotropy);
    const corvette = createCorvetteRig(textures);
    scene.add(corvette.root);

    const spaceEnv = createSpaceEnvironment(scene);
    const combatVisuals = createCombatVisuals(scene);
    const level2Visuals = createLevel2Visuals(scene);
    const stationVisuals = createStationVisuals(scene, maxAnisotropy);
    const audio = new FlightAudioEngine();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Simulation state
    let sim: FlightSimulationState = createInitialFlightState(undefined, levelIdRef.current);
    level2Visuals.setVisible(true);
    let cameraMode: CameraMode = 'chase';
    let inspectYaw = 0.65;
    let inspectPitch = 0.28;
    let isDraggingInspect = false;
    let lastDragX = 0;
    let lastDragY = 0;
    let uiBrakeHeld = false;
    let uiOverburnHeld = false;
    let uiFireHeld = false;
    let uiCannonsHeld = false;
    let uiRocketsHeld = false;
    let uiFreeLookHeld = false;
    let uiFlipRetroHeld = false;
    let flipRetroLatched = false;
    let pendingJuiceRequest = false;
    let pendingCycleTarget = false;
    let pendingReloadPdc = false;
    let pendingTorpedoLaunch = false;
    let pendingTogglePdc = false;
    let lastAlertBeepTime = 0;
    let mouseFireDown = false;
    let mouseCannonDown = false;
    let mouseRocketDown = false;
    let completedEmitted = false;
    let lastClearedCount = 0;
    let freeLookAzimuth = 0;
    let freeLookPitch = 0.14;
    let wasFreeLookHeld = false;
    let lockedShipForwardWorld: { x: number; y: number; z: number } | null = null;

    // Viewport dimensions backed by ResizeObserver
    let viewWidth = container.clientWidth || window.innerWidth;
    let viewHeight = container.clientHeight || window.innerHeight;
    const syncSize = () => {
      viewWidth = container.clientWidth || window.innerWidth;
      viewHeight = container.clientHeight || window.innerHeight;
      camera.aspect = Math.max(0.1, viewWidth / Math.max(1, viewHeight));
      camera.updateProjectionMatrix();
      renderer.setSize(viewWidth, viewHeight, false);
    };
    syncSize();
    const resizeObs = new ResizeObserver(syncSize);
    resizeObs.observe(container);

    // Input tracking (War Thunder Mouse Aim cursor + C Free-Track Gun override)
    const keysDown = new Set<string>();
    const mouseAim = {
      xPx: viewWidth * 0.5,
      yPx: viewHeight * 0.5,
      nx: 0,
      ny: 0,
      active: false,
    };

    const buildSnapshot = (): HudTelemetrySnapshot => {
      const truePos = getTrueOrbitalPosition(sim.floatingOrigin);
      const l2 = sim.level2;
      const isLevel2 = sim.levelId === 2;
      const activeGate = isLevel2 ? null : getActiveGate(sim);
      const clearedCount = isLevel2 ? 0 : sim.gates.filter((g) => g.cleared).length;
      const targetsAlive = l2.enemies.filter((e) => !e.destroyed).length;

      const radarEntities: RadarInputEntity[] = [];
      for (const e of l2.enemies) {
        if (e.destroyed) continue;
        radarEntities.push({
          id: `enemy-${e.id}`,
          kind: 'enemy',
          worldPosition: e.worldPosition,
          locked: l2.selectedEnemyId === e.id,
        });
      }
      for (const torp of l2.torpedoes) {
        if (!torp.active || torp.owner !== 'enemy') continue;
        radarEntities.push({
          id: `torp-${torp.id}`,
          kind: 'missile',
          worldPosition: torp.worldPosition,
        });
      }
      for (const obs of l2.obstacles) {
        if (obs.destroyed || obs.kind === 'hazard') continue;
        radarEntities.push({
          id: `obs-${obs.id}`,
          kind: 'obstacle',
          worldPosition: obs.worldPosition,
        });
      }
      if (sim.station) {
        radarEntities.push({
          id: `station-${sim.station.id}`,
          kind: 'obstacle',
          worldPosition: sim.station.worldPosition,
        });
      }
      if (!isLevel2) {
        for (const pod of sim.collectibles) {
          if (pod.collected) continue;
          radarEntities.push({
            id: `pod-${pod.id}`,
            kind: 'collectible',
            worldPosition: pod.worldPosition,
          });
        }
        if (activeGate) {
          radarEntities.push({
            id: `gate-${activeGate.id}`,
            kind: 'gate',
            worldPosition: activeGate.worldPosition,
          });
        }
      }

      const l2Snapshot = {
        hullHp: l2.hullHp,
        maxHullHp: l2.maxHullHp,
        playerDestroyed: l2.playerDestroyed,
        torpedoMagRemaining: l2.torpedoMagRemaining,
        torpedoMaxMag: l2.torpedoMaxMag,
        torpedoTubeReloadPct:
          l2.torpedoTubeReloadSec > 0
            ? Math.round(
                (1 - l2.torpedoTubeReloadSec / Math.max(0.1, l2.torpedoTubeReloadDurationSec)) *
                  100
              )
            : 100,
        lockProgress01: l2.lockProgress01,
        firingSolutionReady: l2.firingSolutionReady,
        unlinkedTorpedoes: l2.unlinkedPlayerTorpedoes,
        pdcSystemActive: l2.pdcSystemActive,
        missilesIntercepted: l2.missilesIntercepted,
        hazardsDestroyed: l2.hazardsDestroyed,
        enemiesDestroyed: l2.enemiesDestroyed,
        lastEventLabel: l2.lastEventLabel,
        lastEventActive: l2.lastEventTimerSec > 0,
        alert: {
          level: l2.alert.level,
          lockingEnemyCount: l2.alert.lockingEnemyCount,
          solvingEnemyCount: l2.alert.solvingEnemyCount,
          incomingMissileCount: l2.alert.incomingMissileCount,
          closestMissileDistM: l2.alert.closestMissileDistM,
          closestMissileEtaSec: l2.alert.closestMissileEtaSec,
          maxLockProgress01: l2.alert.maxLockProgress01,
          maxSolutionProgress01: l2.alert.maxSolutionProgress01,
        },
        pdcs: l2.pdcs.map((p) => ({
          id: p.id,
          code: p.code,
          status: p.status,
          ammo: p.ammo,
          maxAmmo: p.maxAmmo,
          reloadPct:
            p.reloadTimerSec > 0
              ? Math.round((1 - p.reloadTimerSec / Math.max(0.1, p.reloadDurationSec)) * 100)
              : 100,
          deployProgress01: p.deployProgress01,
          gSlewPct: Math.round(p.gSlewFactor01 * 100),
        })),
      };

      return {
        speedMps: lengthVec3(sim.velocityWorld),
        propellantKg: sim.propellantKg,
        maxPropellantKg: sim.config.propellantTank.maxPropellantKg,
        totalMassKg: sim.massProps.totalMassKg,
        comZ: sim.massProps.centerOfMassLocal.z,
        truePosKm: {
          x: truePos.x / 1000,
          y: truePos.y / 1000,
          z: truePos.z / 1000,
        },
        localPosDistM: lengthVec3(sim.floatingOrigin.localPosition),
        originShifts: sim.floatingOrigin.shiftCount,
        gMag: sim.pilotG.gMagnitude,
        gVec: { ...sim.pilotG.gVector },
        peakG: sim.pilotG.peakG,
        gStrain: sim.pilotG.gStrain,
        consciousnessPct: Math.round(sim.pilotG.consciousness * 100),
        pilotUnconscious: sim.pilotG.unconscious,
        unconsciousTimerSec: sim.pilotG.unconsciousTimerSec,
        juiceRemainingSec: sim.pilotG.juiceRemainingSec,
        juiceDosesLeft: sim.pilotG.juiceDosesLeft,
        gLocCount: sim.pilotG.gLocCount,
        hullHeatPct: Math.round(sim.hullHeat01 * 100),
        thermalThrottled: sim.thermalThrottled,
        flipRetroActive: flipRetroLatched || uiFlipRetroHeld || keysDown.has('KeyN'),
        gStatus: sim.pilotG.status,
        flightAssist: sim.flightAssist,
        xrayMode: sim.xrayMode,
        overburnActive:
          uiOverburnHeld || keysDown.has('ShiftLeft') || keysDown.has('ShiftRight'),
        brakeActive: uiBrakeHeld || keysDown.has('KeyB'),
        cameraMode,
        muted: audio.isMuted(),
        gatesCleared: clearedCount,
        totalGates: isLevel2 ? 0 : sim.gates.length,
        activeGateLabel: isLevel2
          ? l2.lastEventTimerSec > 0
            ? l2.lastEventLabel
            : 'Debris Field · Hostile Ambush'
          : activeGate
          ? activeGate.label
          : 'All Gates Cleared',
        activeGateDistM: activeGate ? getGateDistanceMeters(sim, activeGate) : 0,
        targetsRemaining: targetsAlive,
        totalTargets: l2.enemies.length,
        collectiblesCollected: sim.collectiblesCollected,
        totalCollectibles: isLevel2 ? 0 : sim.collectibles.length,
        lastPickupLabel: sim.lastPickupLabel,
        lastPickupActive: sim.lastPickupTimerSec > 0,
        radarBlips: computeRadarBlips(truePos, sim.orientation, radarEntities, 2500),
        shotsFired: l2.pdcs.reduce((acc, p) => acc + p.shotsFired, 0),
        hitsScored: l2.enemiesDestroyed + l2.missilesIntercepted,
        lastHitLabel: l2.lastEventLabel,
        lastHitActive: l2.lastEventTimerSec > 0,
        fireActive: uiFireHeld || mouseFireDown || keysDown.has('KeyF'),
        cannonActive: uiCannonsHeld || mouseCannonDown || keysDown.has('KeyG'),
        rocketActive: uiRocketsHeld || mouseRocketDown || keysDown.has('KeyT'),
        freeLookAimActive: uiFreeLookHeld || keysDown.has('KeyC'),
        turretMode: uiFreeLookHeld || keysDown.has('KeyC') ? 'manual-cursor' : 'ai-track',
        elapsedSeconds: sim.elapsedSeconds,
        courseClearTimeSec: sim.courseClearTimeSec,
        levelId: sim.levelId,
        level2: l2Snapshot,
      };
    };

    const resetFlight = (nextLevelId?: LevelId) => {
      const targetLevel = nextLevelId ?? levelIdRef.current;
      const prevXray = sim.xrayMode;
      sim = createInitialFlightState(undefined, targetLevel);
      level2Visuals.setVisible(true);
      sim.xrayMode = prevXray;
      corvette.setXrayMode(prevXray);
      completedEmitted = false;
      lastClearedCount = 0;
      uiBrakeHeld = false;
      uiOverburnHeld = false;
      uiFireHeld = false;
      uiCannonsHeld = false;
      uiRocketsHeld = false;
      uiFreeLookHeld = false;
      uiFlipRetroHeld = false;
      flipRetroLatched = false;
      pendingJuiceRequest = false;
      pendingCycleTarget = false;
      pendingReloadPdc = false;
      pendingTorpedoLaunch = false;
      pendingTogglePdc = false;
      _prevShipPos.set(0, 0, 0);
      _prevShipQuat.identity();
      lastAlertBeepTime = 0;
      mouseFireDown = false;
      mouseCannonDown = false;
      mouseRocketDown = false;
      freeLookAzimuth = 0;
      freeLookPitch = 0.14;
      wasFreeLookHeld = false;
      lockedShipForwardWorld = null;
      keysDown.clear();
      mouseAim.active = false;
      mouseAim.nx = 0;
      mouseAim.ny = 0;
      mouseAim.xPx = viewWidth * 0.5;
      mouseAim.yPx = viewHeight * 0.5;
      _camCurrentLook.set(0, 0, -25);
      camera.position.set(0, 5.2, 18.5);
      callbacksRef.current.onTelemetry(buildSnapshot());
    };

    const requestJuiceInjection = () => {
      if (
        !sim.pilotG.unconscious &&
        sim.pilotG.juiceDosesLeft > 0 &&
        sim.pilotG.juiceRemainingSec < 1.5
      ) {
        pendingJuiceRequest = true;
        audio.playJuiceInject();
      }
    };

    actionsRef.current = {
      resetFlight,
      toggleFlightAssist: () => {
        if (sim.pilotG.unconscious) return;
        sim.flightAssist = !sim.flightAssist;
        audio.playChime('toggle');
        callbacksRef.current.onTelemetry(buildSnapshot());
      },
      toggleXray: () => {
        sim.xrayMode = !sim.xrayMode;
        corvette.setXrayMode(sim.xrayMode);
        audio.playChime('toggle');
        callbacksRef.current.onTelemetry(buildSnapshot());
      },
      cycleCamera: () => {
        cameraMode =
          cameraMode === 'chase'
            ? 'cockpit'
            : cameraMode === 'cockpit'
            ? 'inspect'
            : 'chase';
        audio.playChime('toggle');
        callbacksRef.current.onTelemetry(buildSnapshot());
      },
      toggleMute: () => {
        audio.setMuted(!audio.isMuted());
        callbacksRef.current.onTelemetry(buildSnapshot());
      },
      triggerJuice: requestJuiceInjection,
      cycleTarget: () => {
        pendingCycleTarget = true;
      },
      reloadPdc: () => {
        pendingReloadPdc = true;
      },
      togglePdc: () => {
        pendingTogglePdc = true;
      },
      setFlipRetroHeld: (held: boolean) => {
        uiFlipRetroHeld = held;
      },
      setBrakeHeld: (held: boolean) => {
        uiBrakeHeld = held;
      },
      setOverburnHeld: (held: boolean) => {
        uiOverburnHeld = held;
      },
      setFireHeld: (held: boolean) => {
        uiFireHeld = held;
      },
      setCannonsHeld: (held: boolean) => {
        uiCannonsHeld = held;
      },
      setRocketsHeld: (held: boolean) => {
        uiRocketsHeld = held;
      },
      setFreeLookHeld: (held: boolean) => {
        uiFreeLookHeld = held;
      },
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (gameStateRef.current === 'playing' || gameStateRef.current === 'paused') {
          e.preventDefault();
          callbacksRef.current.onPauseToggle();
          return;
        }
      }

      if (gameStateRef.current !== 'playing') return;

      if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
      keysDown.add(e.code);

      if (!e.repeat) {
        if (e.code === 'KeyZ') actionsRef.current?.toggleFlightAssist();
        else if (e.code === 'KeyX') actionsRef.current?.toggleXray();
        else if (e.code === 'KeyV') actionsRef.current?.cycleCamera();
        else if (e.code === 'KeyM') actionsRef.current?.toggleMute();
        else if (e.code === 'KeyR') resetFlight();
        else if (e.code === 'KeyJ') requestJuiceInjection();
        else if (e.code === 'Tab') pendingCycleTarget = true;
        else if (e.code === 'KeyL') pendingReloadPdc = true;
        else if (e.code === 'KeyT') pendingTorpedoLaunch = true;
        else if (e.code === 'Digit1') pendingTogglePdc = true;
        else if (e.code === 'KeyN') {
          flipRetroLatched = !flipRetroLatched;
          audio.playChime('toggle');
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysDown.delete(e.code);
    };

    const clearInputs = () => {
      keysDown.clear();
      uiBrakeHeld = false;
      uiOverburnHeld = false;
      uiFireHeld = false;
      uiCannonsHeld = false;
      uiRocketsHeld = false;
      uiFreeLookHeld = false;
      uiFlipRetroHeld = false;
      flipRetroLatched = false;
      pendingJuiceRequest = false;
      mouseFireDown = false;
      mouseCannonDown = false;
      mouseRocketDown = false;
      isDraggingInspect = false;
      wasFreeLookHeld = false;
      lockedShipForwardWorld = null;
      mouseAim.active = false;
      mouseAim.nx = 0;
      mouseAim.ny = 0;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (gameStateRef.current !== 'playing') return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      if (cameraMode === 'inspect' && isDraggingInspect) {
        const dx = e.clientX - lastDragX;
        const dy = e.clientY - lastDragY;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
        inspectYaw -= dx * 0.008;
        inspectPitch = THREE.MathUtils.clamp(inspectPitch + dy * 0.008, -1.1, 1.1);
        return;
      }

      // War Thunder Mouse Aim cursor tracks viewport coordinates directly
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      mouseAim.xPx = px;
      mouseAim.yPx = py;
      mouseAim.nx = (px / rect.width) * 2 - 1;
      mouseAim.ny = -(py / rect.height) * 2 + 1;
      mouseAim.active = true;
    };

    const onPointerDown = (e: PointerEvent) => {
      audio.unlock();
      if (gameStateRef.current !== 'playing') return;
      if (e.button === 0) {
        if (cameraMode === 'inspect') {
          isDraggingInspect = true;
          lastDragX = e.clientX;
          lastDragY = e.clientY;
        } else {
          mouseFireDown = true;
        }
      } else if (e.button === 1) {
        e.preventDefault();
        mouseRocketDown = true;
      } else if (e.button === 2) {
        if (cameraMode === 'inspect') {
          isDraggingInspect = true;
          lastDragX = e.clientX;
          lastDragY = e.clientY;
        } else {
          mouseCannonDown = true;
        }
      }
    };

    const onPointerUp = () => {
      isDraggingInspect = false;
      mouseFireDown = false;
      mouseCannonDown = false;
      mouseRocketDown = false;
    };

    const onPointerLeave = () => {
      mouseAim.active = false;
      isDraggingInspect = false;
    };

    const onContextMenu = (e: MouseEvent) => {
      if (gameStateRef.current === 'playing') {
        e.preventDefault();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', clearInputs);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    // Initial camera placement
    camera.position.set(0, 5.2, 18.5);
    _camCurrentLook.set(0, 0, -25);

    let frameId = 0;
    let lastTimeMs = performance.now();
    let elapsedTotal = 0;
    let accumulator = 0;
    let lastTelemetryPush = 0;
    let trauma = 0;
    let wasPausedOrTitle = gameStateRef.current !== 'playing';

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const readFlightInput = (freeLookHeld: boolean): FlightControlInput => {
      const throttleForward =
        (keysDown.has('KeyW') ? 1 : 0) - (keysDown.has('KeyS') ? 1 : 0);
      const strafeRight =
        (keysDown.has('KeyD') ? 1 : 0) - (keysDown.has('KeyA') ? 1 : 0);
      const strafeDownHeld =
        keysDown.has('ControlLeft') || keysDown.has('ControlRight');
      const strafeUp =
        (keysDown.has('Space') ? 1 : 0) - (strafeDownHeld ? 1 : 0);
      const roll =
        (keysDown.has('KeyQ') ? 1 : 0) - (keysDown.has('KeyE') ? 1 : 0);

      const keyPitch =
        (keysDown.has('ArrowUp') ? 1 : 0) - (keysDown.has('ArrowDown') ? 1 : 0);
      const keyYaw =
        (keysDown.has('ArrowLeft') ? 1 : 0) - (keysDown.has('ArrowRight') ? 1 : 0);

      if (Math.abs(keyPitch) >= 0.05 || Math.abs(keyYaw) >= 0.05 || sim.pilotG.unconscious) {
        flipRetroLatched = false;
      }
      if (flipRetroLatched) {
        const spd = lengthVec3(sim.velocityWorld);
        if (spd < 2.0) {
          flipRetroLatched = false;
        } else {
          const fwd = rotateVec3ByQuat({ x: 0, y: 0, z: -1 }, sim.orientation);
          const retroDot =
            -(
              fwd.x * sim.velocityWorld.x +
              fwd.y * sim.velocityWorld.y +
              fwd.z * sim.velocityWorld.z
            ) / spd;
          if (retroDot > 0.996 && lengthVec3(sim.angularVelocityLocal) < 0.06) {
            flipRetroLatched = false;
          }
        }
      }

      let desiredForwardWorld: { x: number; y: number; z: number } | null = null;
      let manualAimWorldPoint: { x: number; y: number; z: number } | null = null;

      if (cameraMode !== 'inspect') {
        camera.updateMatrixWorld();
        if (mouseAim.active) {
          _aimRayDir
            .set(mouseAim.nx, mouseAim.ny, 0.5)
            .unproject(camera)
            .sub(camera.position)
            .normalize();
        } else {
          camera.getWorldDirection(_aimRayDir);
        }

        if (freeLookHeld) {
          // Holding C: freeze/shift mouse control off ship body (hold pre-C heading unless arrow keys override)
          // and route the mouse cursor ray directly to the dorsal turret for manual gun aiming!
          if (!wasFreeLookHeld) {
            lockedShipForwardWorld = rotateVec3ByQuat({ x: 0, y: 0, z: -1 }, sim.orientation);
          }
          if (Math.abs(keyPitch) >= 0.05 || Math.abs(keyYaw) >= 0.05) {
            lockedShipForwardWorld = null;
          }
          desiredForwardWorld = lockedShipForwardWorld;

          const trueShipPos = getTrueOrbitalPosition(sim.floatingOrigin);
          let convDist = 420;
          const sel = sim.level2.enemies.find(
            (e) => !e.destroyed && e.id === sim.level2.selectedEnemyId
          );
          if (sel) {
            convDist = THREE.MathUtils.clamp(
              Math.hypot(
                sel.worldPosition.x - trueShipPos.x,
                sel.worldPosition.y - trueShipPos.y,
                sel.worldPosition.z - trueShipPos.z
              ),
              60,
              2400
            );
          }
          const orig = sim.floatingOrigin.originOffset;
          manualAimWorldPoint = {
            x: camera.position.x + _aimRayDir.x * convDist + orig.x,
            y: camera.position.y + _aimRayDir.y * convDist + orig.y,
            z: camera.position.z + _aimRayDir.z * convDist + orig.z,
          };
        } else {
          // Default Mode: Mouse steers ONLY the ship body; turret uses automated AI lead tracking
          lockedShipForwardWorld = null;
          if (mouseAim.active) {
            desiredForwardWorld = { x: _aimRayDir.x, y: _aimRayDir.y, z: _aimRayDir.z };
          }
        }
      } else {
        lockedShipForwardWorld = null;
      }
      wasFreeLookHeld = freeLookHeld;

      const injectJuiceNow = pendingJuiceRequest;
      pendingJuiceRequest = false;
      const cycleTargetNow = pendingCycleTarget;
      pendingCycleTarget = false;
      const reloadPdcNow = pendingReloadPdc;
      pendingReloadPdc = false;
      const launchTorpedoNow = pendingTorpedoLaunch;
      pendingTorpedoLaunch = false;
      const togglePdcNow = pendingTogglePdc;
      pendingTogglePdc = false;

      return {
        throttleForward,
        overburn:
          uiOverburnHeld || keysDown.has('ShiftLeft') || keysDown.has('ShiftRight'),
        strafeRight,
        strafeUp,
        pitch: keyPitch,
        yaw: keyYaw,
        roll,
        brake: uiBrakeHeld || keysDown.has('KeyB'),
        flipRetrograde: flipRetroLatched || uiFlipRetroHeld,
        injectJuice: injectJuiceNow,
        fireTurret: uiFireHeld || mouseFireDown || keysDown.has('KeyF'),
        fireCannons: uiCannonsHeld || mouseCannonDown || keysDown.has('KeyG'),
        fireRockets: launchTorpedoNow || uiRocketsHeld || mouseRocketDown || keysDown.has('KeyT'),
        launchTorpedo: launchTorpedoNow || uiRocketsHeld || mouseRocketDown || keysDown.has('KeyT'),
        cycleTarget: cycleTargetNow,
        reloadPdc: reloadPdcNow,
        togglePdc: togglePdcNow,
        desiredForwardWorld,
        manualAimWorldPoint,
      };
    };

    const projectToScreen = (worldX: number, worldY: number, worldZ: number) => {
      _projVec.set(worldX, worldY, worldZ).project(camera);
      // Guard against behind-camera inverted projections
      if (_projVec.z < -1 || _projVec.z > 1) return null;
      _projScreenOut.x = (_projVec.x * 0.5 + 0.5) * viewWidth;
      _projScreenOut.y = (-_projVec.y * 0.5 + 0.5) * viewHeight;
      return _projScreenOut;
    };

    const tick = () => {
      const nowMs = performance.now();
      const rawDt = Math.max(0, (nowMs - lastTimeMs) / 1000);
      lastTimeMs = nowMs;
      const dt = Math.min(rawDt, 0.25);
      elapsedTotal += dt;

      const mode = gameStateRef.current;
      const freeLookHeld =
        mode === 'playing' && (uiFreeLookHeld || keysDown.has('KeyC'));

      if (mode === 'playing') {
        if (wasPausedOrTitle) {
          audio.unlock();
          wasPausedOrTitle = false;
        }
        const input = readFlightInput(freeLookHeld);
        accumulator += dt;
        const prevOriginX = sim.floatingOrigin.originOffset.x;
        const prevOriginY = sim.floatingOrigin.originOffset.y;
        const prevOriginZ = sim.floatingOrigin.originOffset.z;
        while (accumulator >= FIXED_DT) {
          _prevShipPos.set(
            sim.floatingOrigin.localPosition.x,
            sim.floatingOrigin.localPosition.y,
            sim.floatingOrigin.localPosition.z
          );
          _prevShipQuat.set(
            sim.orientation.x,
            sim.orientation.y,
            sim.orientation.z,
            sim.orientation.w
          );
          stepFlightSimulation(sim, input, FIXED_DT);
          input.injectJuice = false;
          input.cycleTarget = false;
          input.reloadPdc = false;
          input.launchTorpedo = false;
          input.fireRockets = false;
          input.togglePdc = false;
          if (sim.justBlackedOut) {
            audio.playGlocAlert(true);
            callbacksRef.current.onTelemetry(buildSnapshot());
          } else if (sim.justRecovered) {
            audio.playGlocAlert(false);
            callbacksRef.current.onTelemetry(buildSnapshot());
          }

          const ev = sim.level2.lastEvent;
          if (ev.pdcShotsCount > 0) audio.playPdcRotaryBurst(ev.pdcShotsCount);
          if (ev.torpedoLaunched) audio.playTorpedoLaunch();
          if (ev.enemyTorpedoLaunched) audio.playRedAlert('missile');
          if (ev.alertEscalatedTo && ev.alertEscalatedTo !== 'clear') {
            audio.playRedAlert(ev.alertEscalatedTo);
          }
          if (ev.playerCollision) {
            audio.playHullCollision(Math.min(1, ev.collisionDamageHp / 180));
            trauma = Math.max(trauma, 0.55);
          }
          if (ev.playerHitByMissile) {
            audio.playHullCollision(1);
            trauma = Math.max(trauma, 0.72);
          }
          if (ev.enemyDestroyed || ev.hazardDestroyed || ev.missileIntercepted) {
            audio.playTargetHit(ev.enemyDestroyed);
          }
          if (sim.lastCombatEvent.firedCannon) {
            audio.playTurretShot();
          }
          if (sim.lastCombatEvent.collectedPodName) {
            audio.playCollectiblePickup();
          }
          accumulator -= FIXED_DT;
        }

        // Repeating urgent warning beep while enemy missile is inbound
        if (sim.level2.alert.level !== 'clear') {
          const interval =
            sim.level2.alert.level === 'critical'
              ? 0.6
              : sim.level2.alert.level === 'missile'
              ? 1.4
              : 2.3;
          if (elapsedTotal - lastAlertBeepTime >= interval) {
            lastAlertBeepTime = elapsedTotal;
            audio.playRedAlert(sim.level2.alert.level);
          }
        }

        // Shift camera & look target by the exact FloatingOrigin recenter delta so transitions are seamless
        const shiftDx = sim.floatingOrigin.originOffset.x - prevOriginX;
        const shiftDy = sim.floatingOrigin.originOffset.y - prevOriginY;
        const shiftDz = sim.floatingOrigin.originOffset.z - prevOriginZ;
        if (shiftDx !== 0 || shiftDy !== 0 || shiftDz !== 0) {
          camera.position.x -= shiftDx;
          camera.position.y -= shiftDy;
          camera.position.z -= shiftDz;
          _camCurrentLook.x -= shiftDx;
          _camCurrentLook.y -= shiftDy;
          _camCurrentLook.z -= shiftDz;
          _prevShipPos.x -= shiftDx;
          _prevShipPos.y -= shiftDy;
          _prevShipPos.z -= shiftDz;
        }

        if (sim.levelId === 1) {
          const clearedNow = sim.gates.filter((g) => g.cleared).length;
          if (clearedNow > lastClearedCount) {
            lastClearedCount = clearedNow;
            audio.playChime(sim.courseComplete ? 'complete' : 'gate');
          }
        }

        const shouldEndLevel = sim.courseComplete || sim.level2.playerDestroyed;
        if (shouldEndLevel && !completedEmitted) {
          completedEmitted = true;
          callbacksRef.current.onCourseComplete(buildSnapshot());
        }

        const audioScale = sim.pilotG.unconscious ? 0.2 : 1;
        audio.updateThrust(
          sim.thrusterVisuals.mainDriveIntensity * audioScale,
          (sim.thrusterVisuals.rcsAngularIntensity +
            sim.thrusterVisuals.rcsLeft +
            sim.thrusterVisuals.rcsRight +
            sim.thrusterVisuals.rcsUp +
            sim.thrusterVisuals.rcsDown) *
            audioScale,
          true
        );
      } else {
        wasPausedOrTitle = true;
        audio.updateThrust(0, 0, false);
      }

      // Fixed-timestep render interpolation eliminates ship & camera micro-stutter
      const lp = sim.floatingOrigin.localPosition;
      _currShipPos.set(lp.x, lp.y, lp.z);
      _currShipQuat.set(
        sim.orientation.x,
        sim.orientation.y,
        sim.orientation.z,
        sim.orientation.w
      );
      const interpAlpha =
        mode === 'playing' ? THREE.MathUtils.clamp(accumulator / FIXED_DT, 0, 1) : 1;
      if (mode === 'playing' && _prevShipPos.distanceToSquared(_currShipPos) < 40000) {
        _shipWorldPos.lerpVectors(_prevShipPos, _currShipPos, interpAlpha);
        _shipQuat.slerpQuaternions(_prevShipQuat, _currShipQuat, interpAlpha);
      } else {
        _shipWorldPos.copy(_currShipPos);
        _shipQuat.copy(_currShipQuat);
        _prevShipPos.copy(_currShipPos);
        _prevShipQuat.copy(_currShipQuat);
      }
      corvette.root.position.copy(_shipWorldPos);
      corvette.updateVisuals(sim, elapsedTotal);
      // Re-apply interpolated quaternion after updateVisuals so ship hull never snaps on non-divisible frames
      corvette.root.quaternion.copy(_shipQuat);
      const camDt = Math.min(dt, 0.05);

      // Update Free-Track camera azimuth/pitch (active while holding C, smoothly re-centers when released)
      const targetFreeAz = freeLookHeld && mouseAim.active ? mouseAim.nx * 2.35 : 0;
      const targetFreePitch =
        freeLookHeld && mouseAim.active
          ? THREE.MathUtils.clamp(0.14 + mouseAim.ny * 0.88, -0.72, 1.02)
          : 0.14;
      freeLookAzimuth = THREE.MathUtils.damp(freeLookAzimuth, targetFreeAz, 9, dt);
      freeLookPitch = THREE.MathUtils.damp(freeLookPitch, targetFreePitch, 9, dt);

      // Camera Choreography
      if (mode === 'title') {
        // Live World Camera Tour orbiting the Corvette
        const orbitAngle = elapsedTotal * 0.18 + 0.55;
        const orbitR = 23;
        _camTargetPos.set(
          _shipWorldPos.x + Math.sin(orbitAngle) * orbitR,
          _shipWorldPos.y + 6.5 + Math.sin(elapsedTotal * 0.3) * 1.4,
          _shipWorldPos.z + Math.cos(orbitAngle) * orbitR
        );
        camera.position.lerp(_camTargetPos, 1 - Math.exp(-3.5 * dt));
        _camCurrentLook.set(_shipWorldPos.x - 3.2, _shipWorldPos.y, _shipWorldPos.z);
        camera.lookAt(_camCurrentLook);
      } else if (cameraMode === 'cockpit') {
        // Nose Pilot Seat First-Person Camera (supports C free-look tracking)
        _camDesiredOffset.set(0, 0.72, -7.2).applyQuaternion(_shipQuat).add(_shipWorldPos);
        _freeLookDirLocal.set(
          Math.sin(freeLookAzimuth) * Math.cos(freeLookPitch),
          Math.sin(freeLookPitch),
          -Math.cos(freeLookAzimuth) * Math.cos(freeLookPitch)
        );
        _camDesiredLook
          .copy(_freeLookDirLocal)
          .multiplyScalar(55)
          .applyQuaternion(_shipQuat)
          .add(_camDesiredOffset);
        _shipUpWorld.set(0, 1, 0).applyQuaternion(_shipQuat);
        camera.position.copy(_camDesiredOffset);
        camera.up.lerp(_shipUpWorld, 1 - Math.exp(-8 * dt)).normalize();
        camera.lookAt(_camDesiredLook);

        const targetFov = 68 + sim.thrusterVisuals.mainDriveIntensity * 7.5;
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 7, dt);
        camera.updateProjectionMatrix();
      } else if (cameraMode === 'inspect') {
        // 3/4 Inspection Orbit Cam (great for viewing X-Ray modules & RCS jets)
        const dist = 21;
        _camDesiredOffset.set(
          Math.sin(inspectYaw) * Math.cos(inspectPitch) * dist,
          Math.sin(inspectPitch) * dist,
          Math.cos(inspectYaw) * Math.cos(inspectPitch) * dist
        );
        _camTargetPos.copy(_shipWorldPos).add(_camDesiredOffset);
        camera.position.lerp(_camTargetPos, 1 - Math.exp(-8 * dt));
        _camCurrentLook.lerp(_shipWorldPos, 1 - Math.exp(-10 * dt));
        camera.lookAt(_camCurrentLook);
      } else {
        // Chase Cam + Free-Look Orbit when holding C
        _shipUpWorld.set(0, 1, 0).applyQuaternion(_shipQuat);
        const freeActiveBlend =
          Math.abs(freeLookAzimuth) > 0.015 || Math.abs(freeLookPitch - 0.14) > 0.015 || freeLookHeld;

        if (freeActiveBlend) {
          const cosP = Math.cos(freeLookPitch);
          _freeLookDirLocal.set(
            Math.sin(freeLookAzimuth) * cosP,
            Math.sin(freeLookPitch),
            -Math.cos(freeLookAzimuth) * cosP
          );
          _freeLookDirWorld.copy(_freeLookDirLocal).applyQuaternion(_shipQuat).normalize();
          _camDesiredOffset
            .copy(_shipWorldPos)
            .addScaledVector(_freeLookDirWorld, -21.5)
            .addScaledVector(_shipUpWorld, 4.4);
          _camDesiredLook.copy(_shipWorldPos).addScaledVector(_freeLookDirWorld, 45);
        } else {
          _camDesiredOffset.set(0, 5.4, 20.5).applyQuaternion(_shipQuat).add(_shipWorldPos);
          _camDesiredLook.set(0, 0.9, -28).applyQuaternion(_shipQuat).add(_shipWorldPos);
        }

        const dampAlpha = 1 - Math.exp(-8.5 * camDt);
        camera.position.lerp(_camDesiredOffset, dampAlpha);
        _camCurrentLook.lerp(_camDesiredLook, 1 - Math.exp(-11.5 * camDt));

        camera.up.lerp(_shipUpWorld, 1 - Math.exp(-6.5 * camDt)).normalize();
        camera.lookAt(_camCurrentLook);

        const targetFov = 62 + sim.thrusterVisuals.mainDriveIntensity * 6;
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 6, camDt);
        camera.updateProjectionMatrix();

        // Subtle high-G cockpit shake (zeroed cleanly below threshold so ship rests rock-steady)
        if (sim.pilotG.gMagnitude > 6.0 && mode === 'playing') {
          trauma = Math.min(0.32, (sim.pilotG.gMagnitude - 6.0) * 0.036);
        } else {
          trauma = Math.max(0, trauma - 2.2 * camDt);
        }
        if (trauma > 0.015) {
          const shake = trauma * trauma * 0.032;
          camera.rotation.z += Math.sin(elapsedTotal * 53) * shake;
          camera.rotation.x += Math.cos(elapsedTotal * 47) * shake * 0.6;
        }
      }

      // Sync sunlight & environment with FloatingOrigin
      sunKey.position.set(
        _shipWorldPos.x + 140,
        _shipWorldPos.y + 95,
        _shipWorldPos.z + 110
      );
      sunKey.target.position.copy(_shipWorldPos);
      sunKey.target.updateMatrixWorld();

      spaceEnv.update(sim, camera.position, elapsedTotal);
      stationVisuals.update(
        sim.station,
        sim.floatingOrigin.originOffset,
        sim.elapsedSeconds
      );
      // Always render unified torpedoes, 40mm AP tracers & sparks via level2Visuals;
      // show hostile corvette meshes only in Level 2 (Level 1 renders its target drones via combatVisuals)
      level2Visuals.setVisible(true);
      level2Visuals.update(
        sim.level2,
        sim.floatingOrigin.originOffset,
        elapsedTotal,
        dt,
        sim.levelId === 2
      );
      if (sim.levelId === 2) {
        combatVisuals.update([], [], sim.projectiles, sim.floatingOrigin.originOffset, {
          fired: false,
          firedCannon: false,
          firedRocket: false,
          hitPositionWorld: null,
          targetDestroyed: false,
          collectedPodName: null,
        }, elapsedTotal, dt);
      } else {
        combatVisuals.update(
          sim.targets,
          sim.collectibles,
          sim.projectiles,
          sim.floatingOrigin.originOffset,
          sim.lastCombatEvent,
          elapsedTotal,
          dt
        );
      }
      renderer.render(scene, camera);

      // Update DOM-projected HUD markers directly (zero React re-render overhead)
      if (mode === 'playing') {
        const activeGate = sim.levelId === 1 ? getActiveGate(sim) : null;
        if (gateMarkerRef.current && activeGate) {
          const gx = activeGate.worldPosition.x - sim.floatingOrigin.originOffset.x;
          const gy = activeGate.worldPosition.y - sim.floatingOrigin.originOffset.y;
          const gz = activeGate.worldPosition.z - sim.floatingOrigin.originOffset.z;
          const pt = projectToScreen(gx, gy, gz);
          if (pt && pt.x >= 24 && pt.x <= viewWidth - 24 && pt.y >= 24 && pt.y <= viewHeight - 24) {
            gateMarkerRef.current.style.opacity = '1';
            gateMarkerRef.current.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0)`;
            if (gateDistSpanRef.current) {
              gateDistSpanRef.current.textContent = `${Math.round(
                getGateDistanceMeters(sim, activeGate)
              )} m`;
            }
          } else {
            gateMarkerRef.current.style.opacity = '0';
          }
        } else if (gateMarkerRef.current) {
          gateMarkerRef.current.style.opacity = '0';
        }

        // EVE-Online-style Edge-Clamped Prograde Momentum / Inertia Indicator
        const proDir = getProgradeDirectionWorld(sim);
        const speedNow = lengthVec3(sim.velocityWorld);
        if (progradeMarkerRef.current && proDir) {
          _camQuatScratch.x = camera.quaternion.x;
          _camQuatScratch.y = camera.quaternion.y;
          _camQuatScratch.z = camera.quaternion.z;
          _camQuatScratch.w = camera.quaternion.w;
          const edgePt = projectDirectionEdgeClamped(
            proDir,
            _camQuatScratch,
            camera.fov,
            viewWidth,
            viewHeight,
            34
          );
          progradeMarkerRef.current.style.opacity = '0.95';
          progradeMarkerRef.current.style.transform = `translate3d(${edgePt.x.toFixed(1)}px, ${edgePt.y.toFixed(1)}px, 0)`;
          if (progradeArrowRef.current) {
            if (edgePt.edgeClamped) {
              progradeArrowRef.current.style.opacity = '1';
              const deg = (edgePt.edgeAngleRad * 180) / Math.PI + 90;
              progradeArrowRef.current.style.transform = `rotate(${deg.toFixed(1)}deg)`;
              progradeArrowRef.current.style.color = edgePt.behindCamera ? '#fbbf24' : '#38bdf8';
            } else {
              progradeArrowRef.current.style.opacity = '0';
            }
          }
          if (progradeSpeedSpanRef.current) {
            progradeSpeedSpanRef.current.textContent = `${Math.round(speedNow)} m/s`;
            progradeSpeedSpanRef.current.style.color = edgePt.behindCamera ? '#fcd34d' : '#7dd3fc';
          }
        } else if (progradeMarkerRef.current) {
          progradeMarkerRef.current.style.opacity = '0';
        }

        // War Thunder Ship-Steer Cursor (default) OR Manual Gun Cursor (holding C)
        if (mouseAimCursorRef.current) {
          if (cameraMode !== 'inspect') {
            const cx = mouseAim.active ? mouseAim.xPx : viewWidth * 0.5;
            const cy = mouseAim.active ? mouseAim.yPx : viewHeight * 0.5;
            mouseAimCursorRef.current.style.opacity = '0.94';
            mouseAimCursorRef.current.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)`;

            if (mouseAimRingRef.current) {
              mouseAimRingRef.current.setAttribute(
                'stroke',
                freeLookHeld ? '#f87171' : '#e2e8f0'
              );
              mouseAimRingRef.current.setAttribute(
                'stroke-dasharray',
                freeLookHeld ? 'none' : '5 4'
              );
            }
            if (mouseAimDotRef.current) {
              mouseAimDotRef.current.setAttribute(
                'fill',
                freeLookHeld ? '#f87171' : '#fbbf24'
              );
            }
            if (mouseAimLabelRef.current) {
              mouseAimLabelRef.current.textContent = freeLookHeld ? 'GUN AIM' : '';
            }
          } else {
            mouseAimCursorRef.current.style.opacity = '0';
          }
        }

        if (shipBoreRef.current) {
          const forwardWorld = rotateVec3ByQuat(_localForwardVec, sim.orientation);
          const borePt = projectToScreen(
            _shipWorldPos.x + forwardWorld.x * 320,
            _shipWorldPos.y + forwardWorld.y * 320,
            _shipWorldPos.z + forwardWorld.z * 320
          );
          if (borePt && cameraMode !== 'inspect') {
            shipBoreRef.current.style.opacity = '0.78';
            shipBoreRef.current.style.transform = `translate3d(${borePt.x.toFixed(1)}px, ${borePt.y.toFixed(1)}px, 0)`;
          } else {
            shipBoreRef.current.style.opacity = '0';
          }
        }

        // Unified Target Lock Box + Ballistic Lead Pip projection (all levels use selectedEnemyId)
        const trueShipPos = getTrueOrbitalPosition(sim.floatingOrigin);
        const selEnemy =
          sim.level2.enemies.find((e) => !e.destroyed && e.id === sim.level2.selectedEnemyId) ??
          null;
        const activeProjTarget = selEnemy
          ? {
              worldPosition: selEnemy.worldPosition,
              velocityWorld: selEnemy.velocityWorld,
              label: `${selEnemy.name.split('·')[0].trim()} · ${Math.round(
                Math.hypot(
                  selEnemy.worldPosition.x - trueShipPos.x,
                  selEnemy.worldPosition.y - trueShipPos.y,
                  selEnemy.worldPosition.z - trueShipPos.z
                )
              )}m · ${Math.round(selEnemy.hp)}HP`,
            }
          : null;

        if (targetMarkerRef.current && leadPipRef.current && activeProjTarget) {
          const tx = activeProjTarget.worldPosition.x - sim.floatingOrigin.originOffset.x;
          const ty = activeProjTarget.worldPosition.y - sim.floatingOrigin.originOffset.y;
          const tz = activeProjTarget.worldPosition.z - sim.floatingOrigin.originOffset.z;
          const tPt = projectToScreen(tx, ty, tz);
          if (tPt && tPt.x >= 24 && tPt.x <= viewWidth - 24 && tPt.y >= 24 && tPt.y <= viewHeight - 24) {
            targetMarkerRef.current.style.opacity = '1';
            targetMarkerRef.current.style.transform = `translate3d(${tPt.x.toFixed(1)}px, ${tPt.y.toFixed(1)}px, 0)`;
            if (targetInfoSpanRef.current) {
              targetInfoSpanRef.current.textContent = activeProjTarget.label;
            }

            const turretOffsetWorld = rotateVec3ByQuat(sim.turret.localOffset, sim.orientation);
            _turretWorldScratch.x = trueShipPos.x + turretOffsetWorld.x;
            _turretWorldScratch.y = trueShipPos.y + turretOffsetWorld.y;
            _turretWorldScratch.z = trueShipPos.z + turretOffsetWorld.z;
            const leadWorld = solveBallisticLeadPoint(
              _turretWorldScratch,
              sim.velocityWorld,
              activeProjTarget.worldPosition,
              activeProjTarget.velocityWorld,
              TURRET_MUZZLE_SPEED_MPS
            );
            const lPt = projectToScreen(
              leadWorld.x - sim.floatingOrigin.originOffset.x,
              leadWorld.y - sim.floatingOrigin.originOffset.y,
              leadWorld.z - sim.floatingOrigin.originOffset.z
            );
            if (lPt && lPt.x >= 20 && lPt.x <= viewWidth - 20 && lPt.y >= 20 && lPt.y <= viewHeight - 20) {
              leadPipRef.current.style.opacity = '0.96';
              leadPipRef.current.style.transform = `translate3d(${lPt.x.toFixed(1)}px, ${lPt.y.toFixed(1)}px, 0)`;
            } else {
              leadPipRef.current.style.opacity = '0';
            }
          } else {
            targetMarkerRef.current.style.opacity = '0';
            leadPipRef.current.style.opacity = '0';
          }
        } else {
          if (targetMarkerRef.current) targetMarkerRef.current.style.opacity = '0';
          if (leadPipRef.current) leadPipRef.current.style.opacity = '0';
        }

        // 4 Faint War Thunder Naval-Style PDC Targeting Reticles (unified across all levels)
        for (let i = 0; i < 4; i++) {
          const el = pdcReticleRefs.current[i];
          const ring = pdcReticleRingRefs.current[i];
          const pdc = sim.level2.pdcs[i];
          if (!el || !pdc || pdc.deployProgress01 < 0.2) {
            if (el) el.style.opacity = '0';
            continue;
          }
          const pt = projectToScreen(
            pdc.aimPointWorld.x - sim.floatingOrigin.originOffset.x,
            pdc.aimPointWorld.y - sim.floatingOrigin.originOffset.y,
            pdc.aimPointWorld.z - sim.floatingOrigin.originOffset.z
          );
          if (pt && pt.x >= 16 && pt.x <= viewWidth - 16 && pt.y >= 16 && pt.y <= viewHeight - 16) {
            el.style.opacity = pdc.status === 'firing' ? '0.88' : pdc.targetKind === 'none' ? '0.32' : '0.62';
            el.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0)`;
            if (ring) {
              ring.setAttribute(
                'stroke',
                pdc.status === 'reloading'
                  ? '#fb923c'
                  : pdc.status === 'firing'
                  ? '#fde047'
                  : pdc.targetKind === 'manual'
                  ? '#f87171'
                  : '#7dd3fc'
              );
            }
          } else {
            el.style.opacity = '0';
          }
        }

        // G-Strain tunnel vision & G-LOC full blackout vignette
        if (vignetteRef.current) {
          if (sim.pilotG.unconscious) {
            vignetteRef.current.style.opacity = '0.97';
            vignetteRef.current.style.background =
              'radial-gradient(circle at center, rgba(2,4,9,0.92) 0%, rgba(2,3,8,0.97) 65%, rgba(0,0,0,0.99) 100%)';
          } else {
            const strainAlpha = Math.min(0.86, sim.pilotG.gStrain * 0.88);
            vignetteRef.current.style.opacity = strainAlpha.toFixed(3);
            vignetteRef.current.style.background =
              'radial-gradient(circle at center, rgba(5,8,15,0) 36%, rgba(12,5,8,0.88) 85%, rgba(0,0,0,0.98) 100%)';
          }
        }
      } else {
        if (gateMarkerRef.current) gateMarkerRef.current.style.opacity = '0';
        if (progradeMarkerRef.current) progradeMarkerRef.current.style.opacity = '0';
        if (mouseAimCursorRef.current) mouseAimCursorRef.current.style.opacity = '0';
        if (shipBoreRef.current) shipBoreRef.current.style.opacity = '0';
        if (targetMarkerRef.current) targetMarkerRef.current.style.opacity = '0';
        if (leadPipRef.current) leadPipRef.current.style.opacity = '0';
        for (let i = 0; i < 4; i++) {
          const el = pdcReticleRefs.current[i];
          if (el) el.style.opacity = '0';
        }
        if (vignetteRef.current) vignetteRef.current.style.opacity = '0';
      }

      // Throttled HUD React state push (~15 Hz normally, ~30 Hz during G-LOC for crisp medical countdown)
      const telemetryIntervalMs = sim.pilotG.unconscious ? 32 : 65;
      if (nowMs - lastTelemetryPush >= telemetryIntervalMs) {
        lastTelemetryPush = nowMs;
        callbacksRef.current.onTelemetry(buildSnapshot());
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    // Initial HUD snapshot
    callbacksRef.current.onTelemetry(buildSnapshot());
    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObs.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', clearInputs);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      audio.dispose();
      corvette.dispose();
      spaceEnv.dispose();
      combatVisuals.dispose();
      level2Visuals.dispose();
      stationVisuals.dispose();
      textures.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [actionsRef]);

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Isolated WebGL canvas mount */}
      <div
        ref={mountRef}
        data-testid="flight-canvas-mount"
        className="w-full h-full"
      />

      {/* G-LOC / High-G Strain Peripheral Vignette */}
      <div
        ref={vignetteRef}
        className="pointer-events-none fixed inset-0 transition-opacity duration-150"
        style={{
          opacity: 0,
          background:
            'radial-gradient(circle at center, rgba(5,8,15,0) 36%, rgba(12,5,8,0.88) 85%, rgba(0,0,0,0.98) 100%)',
        }}
      />

      {/* EVE-Online-Style Edge-Clamped Prograde Momentum / Inertia Indicator */}
      <div
        ref={progradeMarkerRef}
        aria-hidden="true"
        className={`pointer-events-none fixed left-0 top-0 -ml-4 -mt-4 opacity-0 flex flex-col items-center ${
          gameState !== 'playing' ? 'hidden' : ''
        }`}
      >
        <div className="relative h-8 w-8 flex items-center justify-center">
          <div
            ref={progradeArrowRef}
            className="absolute inset-0 flex items-start justify-center opacity-0"
          >
            <svg width="14" height="10" viewBox="0 0 14 10" className="-mt-2">
              <polygon points="7,0 13,9 7,6.5 1,9" fill="currentColor" />
            </svg>
          </div>
          <svg width="24" height="24" viewBox="0 0 24 24" className="text-sky-300">
            <circle cx="12" cy="12" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <line x1="12" y1="2" x2="12" y2="6" stroke="currentColor" strokeWidth="1.6" />
            <line x1="2" y1="12" x2="6" y2="12" stroke="currentColor" strokeWidth="1.6" />
            <line x1="18" y1="12" x2="22" y2="12" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </div>
        <span
          ref={progradeSpeedSpanRef}
          className="text-[10px] font-mono-tabular text-sky-300 hud-text-stroke whitespace-nowrap"
        >
          0 m/s
        </span>
      </div>

      {/* War Thunder Ship Nose Boresight Marker */}
      <div
        ref={shipBoreRef}
        aria-hidden="true"
        className={`pointer-events-none fixed left-0 top-0 -ml-2.5 -mt-2.5 opacity-0 ${
          gameState !== 'playing' ? 'hidden' : ''
        }`}
      >
        <svg width="20" height="20" viewBox="0 0 20 20" className="text-slate-200/80">
          <line x1="10" y1="2" x2="10" y2="7" stroke="currentColor" strokeWidth="1.4" />
          <line x1="10" y1="13" x2="10" y2="18" stroke="currentColor" strokeWidth="1.4" />
          <line x1="2" y1="10" x2="7" y2="10" stroke="currentColor" strokeWidth="1.4" />
          <line x1="13" y1="10" x2="18" y2="10" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </div>

      {/* War Thunder Ship-Body Steering Cursor / C-Held Manual Gun Cursor */}
      <div
        ref={mouseAimCursorRef}
        aria-hidden="true"
        className={`pointer-events-none fixed left-0 top-0 -ml-5 -mt-5 opacity-0 flex flex-col items-center ${
          gameState !== 'playing' ? 'hidden' : ''
        }`}
      >
        <svg width="40" height="40" viewBox="0 0 40 40">
          <circle
            ref={mouseAimRingRef}
            cx="20"
            cy="20"
            r="14"
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="1.3"
            strokeDasharray="5 4"
          />
          <circle ref={mouseAimDotRef} cx="20" cy="20" r="2.2" fill="#fbbf24" />
        </svg>
        <span
          ref={mouseAimLabelRef}
          className="text-[9px] font-mono-tabular tracking-wider text-red-300 hud-text-stroke whitespace-nowrap"
        />
      </div>

      {/* Projected Active Orbital Gate Reticle */}
      <div
        ref={gateMarkerRef}
        aria-hidden="true"
        className={`pointer-events-none fixed left-0 top-0 -ml-4 -mt-4 opacity-0 flex flex-col items-center ${
          gameState !== 'playing' ? 'hidden' : ''
        }`}
      >
        <svg width="32" height="32" viewBox="0 0 32 32" className="text-amber-400">
          <polygon
            points="16,2 30,16 16,30 2,16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <circle cx="16" cy="16" r="2.2" fill="currentColor" />
        </svg>
        <span
          ref={gateDistSpanRef}
          className="mt-0.5 text-[11px] font-mono-tabular text-amber-300 hud-text-stroke whitespace-nowrap"
        >
          0 m
        </span>
      </div>

      {/* Projected Target Lock Box */}
      <div
        ref={targetMarkerRef}
        aria-hidden="true"
        className={`pointer-events-none fixed left-0 top-0 -ml-5 -mt-5 opacity-0 flex flex-col items-center ${
          gameState !== 'playing' ? 'hidden' : ''
        }`}
        style={{ filter: 'drop-shadow(0 0 3px rgba(0, 0, 0, 0.92))' }}
      >
        <svg width="40" height="40" viewBox="0 0 40 40" className="text-red-400">
          <path d="M4 12V4H12M28 4H36V12M36 28V36H28M12 36H4V28" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
        <span
          ref={targetInfoSpanRef}
          className="mt-0.5 rounded-sm bg-slate-950/65 px-1.5 py-0.5 text-[10px] font-mono-tabular text-red-200 hud-text-stroke whitespace-nowrap"
        >
          Target
        </span>
      </div>

      {/* Projected Ballistic Lead Pip */}
      <div
        ref={leadPipRef}
        aria-hidden="true"
        className={`pointer-events-none fixed left-0 top-0 -ml-2.5 -mt-2.5 opacity-0 ${
          gameState !== 'playing' ? 'hidden' : ''
        }`}
      >
        <svg width="20" height="20" viewBox="0 0 20 20" className="text-red-300">
          <circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 2" />
          <circle cx="10" cy="10" r="1.5" fill="currentColor" />
        </svg>
      </div>

      {/* 4 Faint War Thunder Naval-Style PDC Targeting Reticles (01 TOP, 02 BOT, 03 PORT, 04 STBD) */}
      {(['01', '02', '03', '04'] as const).map((code, idx) => (
        <div
          key={code}
          ref={(el) => {
            pdcReticleRefs.current[idx] = el;
          }}
          aria-hidden="true"
          className={`pointer-events-none fixed left-0 top-0 -ml-3 -mt-3 opacity-0 flex flex-col items-center ${
            gameState !== 'playing' ? 'hidden' : ''
          }`}
          style={{ filter: 'drop-shadow(0 0 2px rgba(0, 0, 0, 0.9))' }}
        >
          <svg width="24" height="24" viewBox="0 0 24 24">
            <circle
              ref={(el) => {
                pdcReticleRingRefs.current[idx] = el;
              }}
              cx="12"
              cy="12"
              r="8.5"
              fill="none"
              stroke="#7dd3fc"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />
            <circle cx="12" cy="12" r="1.4" fill="#e0f2fe" />
          </svg>
          <span className="font-mono-tabular text-[8px] text-sky-100/90 hud-text-stroke leading-none mt-0.5">
            {code}
          </span>
        </div>
      ))}
    </div>
  );
};
