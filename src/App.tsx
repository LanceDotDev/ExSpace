import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlightActionsHandle,
  FlightSceneCanvas,
  GameScreenState,
  HudTelemetrySnapshot,
} from './scene/FlightSceneCanvas';
import { FlightHUD } from './components/FlightHUD';
import {
  CourseCompleteModal,
  PauseModal,
  TitleScreen,
  UnitySpecModal,
} from './components/GameModals';
import { BlueprintModal } from './components/BlueprintModal';
import { ShipBuilderView } from './components/ShipBuilderView';
import { PlayerDeathReplayOverlay } from './components/PlayerDeathReplayOverlay';
import { STARTER_SHIP_PRESETS, type ShipBlueprint } from './sim/shipBuilder';
import {
  DEFAULT_CORVETTE_CONFIG,
  EPSTEIN_DRIVE_SPEC,
  RCS_THRUSTER_NEWTONS_PER_NOZZLE,
  calculateShipMassProperties,
} from './sim/shipModules';
import type { LevelId } from './sim/level2System';

const INITIAL_MASS_PROPS = calculateShipMassProperties(
  DEFAULT_CORVETTE_CONFIG,
  DEFAULT_CORVETTE_CONFIG.propellantTank.maxPropellantKg
);

function getInitialLevelId(): LevelId {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('level') === '2') return 2;
  }
  return 1;
}

const INITIAL_TELEMETRY: HudTelemetrySnapshot = {
  speedMps: 0,
  propellantKg: DEFAULT_CORVETTE_CONFIG.propellantTank.maxPropellantKg,
  maxPropellantKg: DEFAULT_CORVETTE_CONFIG.propellantTank.maxPropellantKg,
  totalMassKg: INITIAL_MASS_PROPS.totalMassKg,
  comZ: INITIAL_MASS_PROPS.centerOfMassLocal.z,
  truePosKm: { x: 0, y: 0, z: 0 },
  localPosDistM: 0,
  originShifts: 0,
  gMag: 0,
  gVec: { x: 0, y: 0, z: 0 },
  peakG: 0,
  gStrain: 0,
  consciousnessPct: 100,
  pilotUnconscious: false,
  unconsciousTimerSec: 0,
  juiceRemainingSec: 0,
  juiceDosesLeft: 3,
  gLocCount: 0,
  hullHeatPct: 8,
  thermalThrottled: false,
  flipRetroActive: false,
  gStatus: 'nominal',
  flightAssist: false,
  xrayMode: false,
  overburnActive: false,
  brakeActive: false,
  cameraMode: 'chase',
  muted: false,
  gatesCleared: 0,
  totalGates: 6,
  activeGateLabel: 'Gate 01 · Approach',
  activeGateDistM: 280,
  targetsRemaining: 6,
  totalTargets: 6,
  collectiblesCollected: 0,
  totalCollectibles: 6,
  lastPickupLabel: '',
  lastPickupActive: false,
  radarBlips: [],
  shotsFired: 0,
  hitsScored: 0,
  lastHitLabel: '',
  lastHitActive: false,
  fireActive: false,
  cannonActive: false,
  rocketActive: false,
  freeLookAimActive: false,
  turretMode: 'ai-track',
  elapsedSeconds: 0,
  courseClearTimeSec: null,
  levelId: 1,
  epstein: {
    ratedThrustN: EPSTEIN_DRIVE_SPEC.ratedThrustN,
    specificImpulseSec: EPSTEIN_DRIVE_SPEC.specificImpulseSec,
    exhaustVelocityMps: EPSTEIN_DRIVE_SPEC.exhaustVelocityMps,
    exhaustVelocityPctC: EPSTEIN_DRIVE_SPEC.exhaustVelocityPctC,
    fusionType: EPSTEIN_DRIVE_SPEC.fusionType,
    pulseRateHz: 0,
    massFlowKgPerSec: 0,
    ratedMassFlowKgPerSec: EPSTEIN_DRIVE_SPEC.massFlowRateKgPerSec,
    thrustPowerTw: 0,
    ratedThrustPowerTw: EPSTEIN_DRIVE_SPEC.thrustPowerTw,
    totalPowerOutputTw: EPSTEIN_DRIVE_SPEC.totalPowerOutputTw,
    dryTwr:
      EPSTEIN_DRIVE_SPEC.ratedThrustN /
      (Math.max(1, INITIAL_MASS_PROPS.dryMassKg) * 9.80665),
    rcsPerNozzleN: RCS_THRUSTER_NEWTONS_PER_NOZZLE,
    rcsAxisThrustN: DEFAULT_CORVETTE_CONFIG.rcs.translationThrustN,
  },
  level2: null,
};

function getInitialGameState(): GameScreenState {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      return 'playing';
    }
  }
  return 'title';
}

export default function App() {
  const [gameState, setGameState] = useState<GameScreenState>(getInitialGameState);
  const [selectedLevel, setSelectedLevel] = useState<LevelId>(getInitialLevelId);
  const [telemetry, setTelemetry] = useState<HudTelemetrySnapshot>(INITIAL_TELEMETRY);
  const [completionSnapshot, setCompletionSnapshot] = useState<HudTelemetrySnapshot | null>(null);
  const [showUnitySpec, setShowUnitySpec] = useState(false);
  const [showBlueprint, setShowBlueprint] = useState(false);
  const [showShipyard, setShowShipyard] = useState(false);
  const [activeShipBlueprint, setActiveShipBlueprint] = useState<ShipBlueprint>(
    () => STARTER_SHIP_PRESETS[0]
  );

  const actionsRef = useRef<FlightActionsHandle | null>(null);

  // Mirror game state to document.body.dataset.state for deterministic state tracking
  useEffect(() => {
    document.body.dataset.state = showShipyard ? 'shipyard' : gameState;
  }, [gameState, showShipyard]);

  const handleSelectLevel = useCallback((level: LevelId) => {
    setSelectedLevel(level);
    actionsRef.current?.resetFlight(level, activeShipBlueprint);
  }, [activeShipBlueprint]);

  const startPlaying = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    actionsRef.current?.resetFlight(selectedLevel, activeShipBlueprint);
    setShowUnitySpec(false);
    setShowBlueprint(false);
    setShowShipyard(false);
    setCompletionSnapshot(null);
    document.body.dataset.state = 'playing';
    setGameState('playing');
  }, [selectedLevel, activeShipBlueprint]);

  const handleRestart = useCallback(() => {
    actionsRef.current?.resetFlight(selectedLevel, activeShipBlueprint);
    setShowUnitySpec(false);
    setShowBlueprint(false);
    setShowShipyard(false);
    setCompletionSnapshot(null);
    document.body.dataset.state = 'playing';
    setGameState('playing');
  }, [selectedLevel, activeShipBlueprint]);

  const handleDeployShip = useCallback(
    (blueprint: ShipBlueprint) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setActiveShipBlueprint(blueprint);
      setShowShipyard(false);
      setShowUnitySpec(false);
      setShowBlueprint(false);
      setCompletionSnapshot(null);
      actionsRef.current?.resetFlight(selectedLevel, blueprint);
      document.body.dataset.state = 'playing';
      setGameState('playing');
    },
    [selectedLevel]
  );

  const handlePauseToggle = useCallback(() => {
    setGameState((prev) => {
      if (prev === 'playing') return 'paused';
      if (prev === 'paused') {
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        return 'playing';
      }
      return prev;
    });
  }, []);

  const handleCourseComplete = useCallback((snap: HudTelemetrySnapshot) => {
    setCompletionSnapshot(snap);
    setGameState('gameover');
  }, []);

  // Bind Enter / Space on Title Screen to launch flight
  useEffect(() => {
    if (gameState !== 'title' || showUnitySpec || showBlueprint || showShipyard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        startPlaying();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, showUnitySpec, showBlueprint, showShipyard, startPlaying]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#05080f]">
      <FlightSceneCanvas
        gameState={showShipyard ? 'paused' : gameState}
        levelId={selectedLevel}
        activeShipBlueprint={activeShipBlueprint}
        onTelemetry={setTelemetry}
        onCourseComplete={handleCourseComplete}
        onPauseToggle={handlePauseToggle}
        actionsRef={actionsRef}
      />

      {gameState === 'title' && !showShipyard && (
        <TitleScreen
          selectedLevel={selectedLevel}
          activeShipName={activeShipBlueprint.name}
          onSelectLevel={handleSelectLevel}
          onStart={startPlaying}
          onOpenShipyard={() => setShowShipyard(true)}
        />
      )}

      {gameState === 'playing' && !showShipyard && !telemetry.level2?.playerDestroyed && (
        <FlightHUD
          telemetry={telemetry}
          actionsRef={actionsRef}
          onPause={() => setGameState('paused')}
          onOpenShipyard={() => {
            setGameState('paused');
            setShowShipyard(true);
          }}
          onOpenBlueprint={() => {
            setGameState('paused');
            setShowBlueprint(true);
          }}
        />
      )}

      {gameState === 'playing' && !showShipyard && telemetry.level2?.playerDestroyed && (
        <PlayerDeathReplayOverlay
          replay={telemetry.level2.playerDeathReplay}
          deathCause={telemetry.level2.playerDeathCause}
          elapsedSeconds={telemetry.elapsedSeconds}
          enemiesDestroyed={telemetry.level2.enemiesDestroyed}
          missilesIntercepted={telemetry.level2.missilesIntercepted}
          onRespawn={handleRestart}
          onOpenShipyard={() => {
            setShowShipyard(true);
          }}
          onReturnTitle={() => {
            actionsRef.current?.resetFlight(selectedLevel, activeShipBlueprint);
            setGameState('title');
          }}
        />
      )}

      {gameState === 'paused' && !showShipyard && (
        <PauseModal
          levelId={selectedLevel}
          onResume={() => {
            if (document.activeElement instanceof HTMLElement) {
              document.activeElement.blur();
            }
            setGameState('playing');
          }}
          onRestart={handleRestart}
          onReturnToTitle={() => {
            actionsRef.current?.resetFlight(selectedLevel, activeShipBlueprint);
            setGameState('title');
          }}
          onOpenShipyard={() => setShowShipyard(true)}
          onOpenSpec={() => setShowUnitySpec(true)}
          onOpenBlueprint={() => setShowBlueprint(true)}
        />
      )}

      {gameState === 'gameover' && completionSnapshot && !showShipyard && (
        <CourseCompleteModal
          snapshot={completionSnapshot}
          onPlayAgain={handleRestart}
          onContinueFreeFlight={() => setGameState('playing')}
          onReturnToTitle={() => {
            actionsRef.current?.resetFlight(selectedLevel, activeShipBlueprint);
            setGameState('title');
          }}
        />
      )}

      {showShipyard && (
        <ShipBuilderView
          initialBlueprint={activeShipBlueprint}
          onDeployShip={handleDeployShip}
          onClose={() => setShowShipyard(false)}
        />
      )}

      {showUnitySpec && (
        <UnitySpecModal onClose={() => setShowUnitySpec(false)} />
      )}

      {showBlueprint && (
        <BlueprintModal onClose={() => setShowBlueprint(false)} />
      )}
    </main>
  );
}
