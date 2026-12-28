import React, { useState } from 'react';
import { Code2, Crosshair, Layers, Orbit, Play, RotateCcw, Wrench, X } from 'lucide-react';
import { UNITY_BLUEPRINT_SCRIPTS } from '../data/unityBlueprint';
import type { HudTelemetrySnapshot } from '../scene/FlightSceneCanvas';
import type { LevelId } from '../sim/level2System';

interface TitleScreenProps {
  selectedLevel: LevelId;
  activeShipName: string;
  onSelectLevel: (level: LevelId) => void;
  onStart: () => void;
  onOpenShipyard: () => void;
  onOpenSpec: () => void;
  onOpenBlueprint: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  selectedLevel,
  activeShipName,
  onSelectLevel,
  onStart,
  onOpenShipyard,
  onOpenSpec,
  onOpenBlueprint,
}) => {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10">
      {/* Subtle left negative-space gradient scrim so typography reads crisply over stars */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(90deg, rgba(5,8,15,0.92) 0%, rgba(5,8,15,0.58) 46%, rgba(5,8,15,0.0) 80%)',
        }}
      />

      <div />

      {/* Primary Title Lockup & Level Selection anchored in left negative space */}
      <div className="pointer-events-auto max-w-2xl">
        {/* Custom Inline SVG Aerospace Crest */}
        <svg
          width="88"
          height="32"
          viewBox="0 0 88 32"
          fill="none"
          className="mb-3 text-amber-400"
          aria-hidden="true"
        >
          <path
            d="M4 16L22 7H58L82 16L58 25H22L4 16Z"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path d="M26 11L44 16L26 21" stroke="#38BDF8" strokeWidth="1.6" />
          <circle cx="62" cy="16" r="2.2" fill="#38BDF8" />
        </svg>

        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-50 text-balance">
          ExSpace
        </h1>
        <p className="mt-2 text-sm text-slate-300 max-w-md leading-relaxed">
          6-DOF Newtonian space combat with dynamic propellant mass, Expanse smart torpedoes,
          and deployable 40mm rotary PDC defense.
        </p>

        {/* Level Selection Cards */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="Mission select">
          <button
            type="button"
            role="radio"
            aria-checked={selectedLevel === 1}
            data-level-select="1"
            onClick={() => onSelectLevel(1)}
            className={`text-left rounded-md border p-3 transition-colors cursor-pointer ${
              selectedLevel === 1
                ? 'border-amber-400 bg-slate-950/85 ring-1 ring-amber-400/35'
                : 'border-slate-700/80 bg-slate-950/80 hover:border-slate-500'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-display font-semibold uppercase tracking-wider text-amber-300">
              <Orbit className="h-3.5 w-3.5" />
              <span>Level 01</span>
            </div>
            <div className="mt-1 text-sm font-semibold text-slate-100">
              Orbital Flight Sandbox
            </div>
            <div className="mt-0.5 text-[11px] text-slate-300 leading-snug">
              6 beacon gates, drone targets, fuel pods &amp; floating-origin test.
            </div>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={selectedLevel === 2}
            data-level-select="2"
            onClick={() => onSelectLevel(2)}
            className={`text-left rounded-md border p-3 transition-colors cursor-pointer ${
              selectedLevel === 2
                ? 'border-sky-400 bg-slate-950/85 ring-1 ring-sky-400/35'
                : 'border-slate-700/80 bg-slate-950/80 hover:border-slate-500'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-display font-semibold uppercase tracking-wider text-sky-300">
              <Crosshair className="h-3.5 w-3.5" />
              <span>Level 02</span>
            </div>
            <div className="mt-1 text-sm font-semibold text-slate-100">
              Debris &amp; Missile Ambush
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400 leading-snug">
              Moving cover rocks, smart torpedoes, 4 rotary PDCs &amp; Red Alert.
            </div>
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="inline-flex items-center gap-2 rounded-md bg-amber-400 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>{selectedLevel === 2 ? 'Launch Level 2' : 'Launch Level 1'}</span>
          </button>

          <button
            type="button"
            data-open-shipyard="true"
            onClick={onOpenShipyard}
            className="inline-flex items-center gap-2 rounded-md border border-sky-500/70 px-3.5 py-2.5 text-sm font-medium text-sky-200 hover:border-sky-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: 'rgba(10, 18, 34, 0.9)' }}
          >
            <Wrench className="h-4 w-4" />
            <span>Shipyard</span>
          </button>

          <button
            type="button"
            onClick={onOpenBlueprint}
            className="inline-flex items-center gap-2 rounded-md border border-slate-600 px-3.5 py-2.5 text-sm font-medium text-slate-200 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: 'rgba(10, 16, 29, 0.85)' }}
          >
            <Layers className="h-4 w-4" />
            <span>Blueprint Map</span>
          </button>

          <button
            type="button"
            onClick={onOpenSpec}
            className="inline-flex items-center gap-2 rounded-md border border-slate-600 px-3.5 py-2.5 text-sm font-medium text-slate-200 hover:border-sky-400 hover:text-sky-300 transition-colors cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: 'rgba(10, 16, 29, 0.85)' }}
          >
            <Code2 className="h-4 w-4" />
            <span>Unity 6 C# Spec</span>
          </button>
        </div>
        <div className="mt-2.5 text-xs text-slate-400">
          Active Hull: <span className="text-slate-200 font-medium">{activeShipName}</span>
        </div>
      </div>

      {/* Single Flat Borderless Control Hint Line */}
      <div className="text-xs text-slate-400 tracking-wide">
        Mouse Steer · 1 Activate PDC · Hold C Manual PDC Aim · LMB/F PDC · RMB/G Railguns · T
        Torpedo · Tab Cycle Lock · L Reload PDC · W/S Thrust · A/D Strafe · Shift Overburn · J
        Juice · Z Assist
      </div>
    </div>
  );
};

interface PauseModalProps {
  levelId: LevelId;
  onResume: () => void;
  onRestart: () => void;
  onReturnToTitle: () => void;
  onOpenShipyard: () => void;
  onOpenSpec: () => void;
  onOpenBlueprint: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  levelId,
  onResume,
  onRestart,
  onReturnToTitle,
  onOpenShipyard,
  onOpenSpec,
  onOpenBlueprint,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(4, 7, 14, 0.72)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-title"
        className="w-full max-w-sm rounded-lg border border-slate-700 p-6 shadow-2xl"
        style={{ backgroundColor: '#0b1220' }}
      >
        <h2 id="pause-title" className="font-display text-2xl font-bold text-slate-50">
          Simulation Paused
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          {levelId === 2
            ? 'Level 2 · Debris Field & Missile Ambush · Physics Suspended'
            : 'Level 1 · Orbital Flight Sandbox · Physics Suspended'}
        </p>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full rounded-md bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer"
          >
            Resume Flight
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 hover:border-slate-500 transition-colors cursor-pointer"
          >
            Restart Mission
          </button>
          <button
            type="button"
            onClick={onOpenShipyard}
            className="w-full rounded-md border border-sky-600/70 bg-slate-900 px-4 py-2.5 text-sm font-medium text-sky-300 hover:border-sky-400 transition-colors cursor-pointer"
          >
            Open Modular Shipyard
          </button>
          <button
            type="button"
            onClick={onOpenBlueprint}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-amber-300 hover:border-amber-500 transition-colors cursor-pointer"
          >
            View Corvette Blueprint &amp; Modules
          </button>
          <button
            type="button"
            onClick={onOpenSpec}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-sky-300 hover:border-sky-500 transition-colors cursor-pointer"
          >
            View Unity 6 C# Architecture
          </button>
          <button
            type="button"
            onClick={onReturnToTitle}
            className="w-full rounded-md border border-slate-800 px-4 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
          >
            Level Select / Title
          </button>
        </div>
      </div>
    </div>
  );
};

interface CourseCompleteModalProps {
  snapshot: HudTelemetrySnapshot;
  onPlayAgain: () => void;
  onContinueFreeFlight: () => void;
  onReturnToTitle: () => void;
}

export const CourseCompleteModal: React.FC<CourseCompleteModalProps> = ({
  snapshot,
  onPlayAgain,
  onContinueFreeFlight,
  onReturnToTitle,
}) => {
  const clearTime = snapshot.courseClearTimeSec ?? snapshot.elapsedSeconds;
  const isLevel2 = snapshot.levelId === 2;
  const failed = Boolean(snapshot.level2?.playerDestroyed);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(4, 7, 14, 0.72)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="complete-title"
        className="w-full max-w-md rounded-lg border border-slate-700 p-6 shadow-2xl"
        style={{ backgroundColor: '#0b1220' }}
      >
        <h2
          id="complete-title"
          className={`font-display text-2xl font-bold ${failed ? 'text-red-300' : 'text-slate-50'}`}
        >
          {failed
            ? 'Hull Breach — Corvette Lost'
            : isLevel2
            ? 'Debris Sector Cleared'
            : 'Orbital Course Cleared'}
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          {failed
            ? 'Your ship succumbed to enemy torpedoes or high-momentum asteroid impacts.'
            : isLevel2
            ? 'All hostile missile corvettes neutralized across the asteroid belt.'
            : 'All 6 beacon gates traversed across the 2,000 m floating-origin boundary.'}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3 border-y border-slate-800 py-4">
          <div>
            <div className="text-[11px] text-slate-400">{failed ? 'Survived' : 'Clear Time'}</div>
            <div className="font-mono-tabular text-xl font-semibold text-amber-300">
              {clearTime.toFixed(1)} s
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">
              {isLevel2 ? 'Hull Remaining' : 'Peak Seat Load'}
            </div>
            <div className="font-mono-tabular text-xl font-semibold text-slate-100">
              {isLevel2 && snapshot.level2
                ? `${Math.round(snapshot.level2.hullHp)} HP`
                : `${snapshot.peakG.toFixed(1)} G`}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">
              {isLevel2 ? 'Missiles Intercepted' : 'Propellant Left'}
            </div>
            <div className="font-mono-tabular text-lg font-medium text-sky-300">
              {isLevel2 && snapshot.level2
                ? snapshot.level2.missilesIntercepted
                : `${Math.round(snapshot.propellantKg)} kg`}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">
              {isLevel2 ? 'Enemies Destroyed' : 'Origin Shifts'}
            </div>
            <div className="font-mono-tabular text-lg font-medium text-emerald-300">
              {isLevel2 && snapshot.level2
                ? `${snapshot.level2.enemiesDestroyed}/${snapshot.totalTargets}`
                : snapshot.originShifts}
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>{failed ? 'Retry' : 'Play Again'}</span>
          </button>
          {!failed && (
            <button
              type="button"
              onClick={onContinueFreeFlight}
              className="flex-1 rounded-md border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 hover:border-slate-500 transition-colors cursor-pointer"
            >
              Free Flight
            </button>
          )}
          <button
            type="button"
            onClick={onReturnToTitle}
            className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-medium text-slate-300 hover:border-slate-500 cursor-pointer"
          >
            Levels
          </button>
        </div>
      </div>
    </div>
  );
};

interface UnitySpecModalProps {
  onClose: () => void;
}

export const UnitySpecModal: React.FC<UnitySpecModalProps> = ({ onClose }) => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const current = UNITY_BLUEPRINT_SCRIPTS[selectedIdx];

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: 'rgba(3, 6, 12, 0.84)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="unity-spec-title"
        className="flex max-h-[88vh] w-full max-w-4xl flex-col rounded-lg border border-slate-700 shadow-2xl overflow-hidden"
        style={{ backgroundColor: '#0b1220' }}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div>
            <h2 id="unity-spec-title" className="font-display text-lg font-bold text-slate-50">
              Unity 6 C# Architecture Reference
            </h2>
            <p className="text-xs text-slate-400">
              1:1 simulation mapping between this web prototype and Assets/Scripts/Physics/
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Unity specification"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded border border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 border-b border-slate-800 px-5 py-2.5 bg-slate-900/60">
          {UNITY_BLUEPRINT_SCRIPTS.map((script, idx) => {
            const fileName = script.path.split('/').pop() ?? script.path;
            return (
              <button
                key={script.path}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`rounded px-3 py-1.5 text-xs font-mono-tabular transition-colors cursor-pointer whitespace-nowrap ${
                  idx === selectedIdx
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/50'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {fileName}
              </button>
            );
          })}
        </div>

        <div className="overflow-y-auto p-5">
          <div className="text-xs text-slate-300 mb-3">
            <span className="font-mono-tabular text-amber-300">{current.path}</span> —{' '}
            {current.summary}
          </div>
          <pre className="overflow-x-auto rounded border border-slate-800 bg-[#060a12] p-4 text-xs leading-relaxed font-mono text-slate-200">
            <code>{current.code}</code>
          </pre>
        </div>
      </div>
    </div>
  );
};
