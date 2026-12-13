import React, { useState } from 'react';
import { Code2, Layers, Play, RotateCcw, X } from 'lucide-react';
import { UNITY_BLUEPRINT_SCRIPTS } from '../data/unityBlueprint';
import type { HudTelemetrySnapshot } from '../scene/FlightSceneCanvas';

interface TitleScreenProps {
  onStart: () => void;
  onOpenSpec: () => void;
  onOpenBlueprint: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  onStart,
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
            'linear-gradient(90deg, rgba(5,8,15,0.88) 0%, rgba(5,8,15,0.48) 42%, rgba(5,8,15,0.0) 75%)',
        }}
      />

      <div />

      {/* Primary Title Lockup anchored in left negative space */}
      <div className="pointer-events-auto max-w-lg">
        {/* Custom Inline SVG Aerospace Crest */}
        <svg
          width="88"
          height="32"
          viewBox="0 0 88 32"
          fill="none"
          className="mb-4 text-amber-400"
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
          Aegis Orbital
        </h1>
        <p className="mt-2.5 text-sm sm:text-base text-slate-300 max-w-md leading-relaxed">
          6-DOF Newtonian flight sandbox with dynamic propellant mass, floating-origin precision,
          and nose-seat G-force telemetry.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="inline-flex items-center gap-2 rounded-md bg-amber-400 px-6 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Launch Flight</span>
          </button>

          <button
            type="button"
            onClick={onOpenBlueprint}
            className="inline-flex items-center gap-2 rounded-md border border-slate-600 px-4 py-3 text-sm font-medium text-slate-200 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: 'rgba(10, 16, 29, 0.85)' }}
          >
            <Layers className="h-4 w-4" />
            <span>Blueprint Map</span>
          </button>

          <button
            type="button"
            onClick={onOpenSpec}
            className="inline-flex items-center gap-2 rounded-md border border-slate-600 px-4 py-3 text-sm font-medium text-slate-200 hover:border-sky-400 hover:text-sky-300 transition-colors cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: 'rgba(10, 16, 29, 0.85)' }}
          >
            <Code2 className="h-4 w-4" />
            <span>Unity 6 C# Spec</span>
          </button>
        </div>
      </div>

      {/* Single Flat Borderless Control Hint Line */}
      <div className="text-xs text-slate-400 tracking-wide">
        Mouse Steer Ship · Hold C Free-Track Cam + Manual Guns · LMB/F PDS (AI Auto-Lead) · RMB/G
        Bow Cannons · T Rockets · W/S Thrust · A/D Strafe · Space/Ctrl Vertical · Q/E Roll · Shift
        Overburn · B Brake · Z Assist
      </div>
    </div>
  );
};

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onReturnToTitle: () => void;
  onOpenSpec: () => void;
  onOpenBlueprint: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  onResume,
  onRestart,
  onReturnToTitle,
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
          Corvette Level 1 Flight Sandbox · Fixed-Step Physics Suspended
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
            Restart Course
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
            Return to Title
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
}

export const CourseCompleteModal: React.FC<CourseCompleteModalProps> = ({
  snapshot,
  onPlayAgain,
  onContinueFreeFlight,
}) => {
  const clearTime = snapshot.courseClearTimeSec ?? snapshot.elapsedSeconds;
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
        <h2 id="complete-title" className="font-display text-2xl font-bold text-slate-50">
          Orbital Course Cleared
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          All 6 beacon gates traversed across the 2,000 m floating-origin boundary.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3 border-y border-slate-800 py-4">
          <div>
            <div className="text-[11px] text-slate-400">Clear Time</div>
            <div className="font-mono-tabular text-xl font-semibold text-amber-300">
              {clearTime.toFixed(1)} s
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Peak Seat Load</div>
            <div className="font-mono-tabular text-xl font-semibold text-slate-100">
              {snapshot.peakG.toFixed(1)} G
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Propellant Left</div>
            <div className="font-mono-tabular text-lg font-medium text-sky-300">
              {Math.round(snapshot.propellantKg)} kg
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Origin Shifts</div>
            <div className="font-mono-tabular text-lg font-medium text-emerald-300">
              {snapshot.originShifts}
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Fly Again</span>
          </button>
          <button
            type="button"
            onClick={onContinueFreeFlight}
            className="flex-1 rounded-md border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 hover:border-slate-500 transition-colors cursor-pointer"
          >
            Free Flight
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
