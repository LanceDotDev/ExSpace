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

const INITIAL_TELEMETRY: HudTelemetrySnapshot = {
  speedMps: 0,
  propellantKg: 18000,
  maxPropellantKg: 18000,
  totalMassKg: 63500,
  comZ: 1.65,
  truePosKm: { x: 0, y: 0, z: 0 },
  localPosDistM: 0,
  originShifts: 0,
  gMag: 0,
  gVec: { x: 0, y: 0, z: 0 },
  peakG: 0,
  gStrain: 0,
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
  const [telemetry, setTelemetry] = useState<HudTelemetrySnapshot>(INITIAL_TELEMETRY);
  const [completionSnapshot, setCompletionSnapshot] = useState<HudTelemetrySnapshot | null>(null);
  const [showUnitySpec, setShowUnitySpec] = useState(false);
  const [showBlueprint, setShowBlueprint] = useState(false);

  const actionsRef = useRef<FlightActionsHandle | null>(null);

  // Mirror game state to document.body.dataset.state for deterministic state tracking
  useEffect(() => {
    document.body.dataset.state = gameState;
  }, [gameState]);

  const startPlaying = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setShowUnitySpec(false);
    setShowBlueprint(false);
    setCompletionSnapshot(null);
    document.body.dataset.state = 'playing';
    setGameState('playing');
  }, []);

  const handleRestart = useCallback(() => {
    actionsRef.current?.resetFlight();
    startPlaying();
  }, [startPlaying]);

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
    if (gameState !== 'title' || showUnitySpec || showBlueprint) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        startPlaying();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, showUnitySpec, showBlueprint, startPlaying]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#05080f]">
      <FlightSceneCanvas
        gameState={gameState}
        onTelemetry={setTelemetry}
        onCourseComplete={handleCourseComplete}
        onPauseToggle={handlePauseToggle}
        actionsRef={actionsRef}
      />

      {gameState === 'title' && (
        <TitleScreen
          onStart={startPlaying}
          onOpenSpec={() => setShowUnitySpec(true)}
          onOpenBlueprint={() => setShowBlueprint(true)}
        />
      )}

      {gameState === 'playing' && (
        <FlightHUD
          telemetry={telemetry}
          actionsRef={actionsRef}
          onPause={() => setGameState('paused')}
          onOpenBlueprint={() => {
            setGameState('paused');
            setShowBlueprint(true);
          }}
        />
      )}

      {gameState === 'paused' && (
        <PauseModal
          onResume={() => {
            if (document.activeElement instanceof HTMLElement) {
              document.activeElement.blur();
            }
            setGameState('playing');
          }}
          onRestart={handleRestart}
          onReturnToTitle={() => {
            actionsRef.current?.resetFlight();
            setGameState('title');
          }}
          onOpenSpec={() => setShowUnitySpec(true)}
          onOpenBlueprint={() => setShowBlueprint(true)}
        />
      )}

      {gameState === 'gameover' && completionSnapshot && (
        <CourseCompleteModal
          snapshot={completionSnapshot}
          onPlayAgain={handleRestart}
          onContinueFreeFlight={() => setGameState('playing')}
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
