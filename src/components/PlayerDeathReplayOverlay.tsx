import React, { useEffect, useRef, useState } from 'react';
import type { ImpactReplayRecord } from '../sim/damageSystem';
import { drawDamageReplayFrame } from './DamageReplayPanel';

interface PlayerDeathReplayOverlayProps {
  replay: ImpactReplayRecord | null;
  deathCause: string;
  elapsedSeconds: number;
  enemiesDestroyed: number;
  missilesIntercepted: number;
  onRespawn: () => void;
  onOpenShipyard: () => void;
  onReturnTitle: () => void;
}

/**
 * Full-screen War Thunder-style instant replay kill-cam shown when the player's ship is destroyed.
 * Floats over the live 3D slow-motion X-ray camera orbiting the drifting wreck & severed debris.
 */
export const PlayerDeathReplayOverlay: React.FC<PlayerDeathReplayOverlayProps> = ({
  replay,
  deathCause,
  elapsedSeconds,
  enemiesDestroyed,
  missilesIntercepted,
  onRespawn,
  onOpenShipyard,
  onReturnTitle,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playNonce, setPlayNonce] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!replay) return;
    let rafId = 0;
    const startMs = performance.now();
    const durationMs = 3400; // Dramatic slow-mo instant replay

    const frame = (now: number) => {
      const p = Math.min(1, (now - startMs) / durationMs);
      setProgress(p);
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawDamageReplayFrame(
            ctx,
            canvas.width,
            canvas.height,
            replay,
            p,
            -0.25 + p * 0.65
          );
        }
      }
      if (p < 1) {
        rafId = requestAnimationFrame(frame);
      }
    };
    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [replay?.id, playNonce]);

  const mins = Math.floor(elapsedSeconds / 60);
  const secs = Math.floor(elapsedSeconds % 60);
  const timeLabel = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <div
      data-testid="death-killcam-overlay"
      className="pointer-events-none fixed inset-0 z-35 flex flex-col items-center justify-between py-6 px-4"
      style={{
        background:
          'radial-gradient(ellipse at center, transparent 36%, rgba(30, 6, 10, 0.72) 100%)',
      }}
    >
      {/* Top Lethal Verdict Banner */}
      <div className="flex flex-col items-center text-center">
        <div
          className="border border-red-500/80 px-6 py-2"
          style={{ backgroundColor: 'rgba(32, 6, 10, 0.88)' }}
        >
          <div className="font-mono-tabular text-[10px] uppercase tracking-[0.26em] text-red-300">
            Hull Lost · Kill-Cam Replay
          </div>
          <h2 className="mt-0.5 font-display text-2xl sm:text-3xl font-bold uppercase tracking-[0.18em] text-red-100">
            Ship Destroyed
          </h2>
          <div className="mt-1 font-mono-tabular text-xs text-amber-200">
            {deathCause || replay?.causeLabel || 'Catastrophic Structural Failure'}
          </div>
        </div>
      </div>

      {/* Bottom Cutaway Replay Console + Actions */}
      <div
        className="pointer-events-auto w-full max-w-[600px] border border-red-500/55 rounded-sm shadow-2xl overflow-hidden"
        style={{ backgroundColor: 'rgba(7, 10, 18, 0.92)' }}
      >
        {replay && (
          <>
            <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5">
              <div className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-slate-300">
                Lethal Hit · <span className="text-red-300 font-semibold">{replay.weaponName}</span> · {replay.attackerName}
              </div>
              <button
                type="button"
                onClick={() => setPlayNonce((n) => n + 1)}
                className="rounded-sm border border-sky-500/60 bg-sky-950/60 px-2.5 py-0.5 font-mono-tabular text-[9px] font-semibold uppercase tracking-wider text-sky-200 hover:bg-sky-500 hover:text-slate-950 cursor-pointer"
              >
                Replay Kill-Cam
              </button>
            </div>

            <div className="relative">
              <canvas
                ref={canvasRef}
                width={598}
                height={210}
                className="block w-full h-[185px] sm:h-[210px]"
              />
              <div className="absolute bottom-1.5 left-3 right-3 flex items-center justify-between font-mono-tabular text-[9px] uppercase text-slate-300 pointer-events-none">
                <span>
                  {replay.outcome === 'standoff_blast'
                    ? `Standoff Blast · R ${Math.round(replay.blastRadiusM)}m`
                    : `${replay.outcome.replace('_', '-').toUpperCase()} · ${replay.effectiveArmorMm}mm @ ${replay.impactAngleDeg}°`}
                </span>
                <span className="text-red-300 font-bold">-{replay.totalDamage} HP</span>
              </div>
            </div>

            {/* Scrubber Bar */}
            <div className="h-[3px] w-full bg-slate-900">
              <div
                className="h-full bg-red-500"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>

            {/* Damaged / Destroyed Internal Modules */}
            {replay.hitModules.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 border-b border-slate-800 px-3 py-2">
                {replay.hitModules.slice(0, 6).map((m) => (
                  <div
                    key={m.moduleId}
                    className="flex items-center justify-between font-mono-tabular text-[9.5px]"
                  >
                    <span className="truncate pr-1 text-slate-300">{m.label}</span>
                    <span className={m.destroyed ? 'text-red-400 font-bold' : 'text-amber-300'}>
                      {m.destroyed ? 'KO' : m.ignitedFire ? 'FIRE' : `-${m.damage}`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* Mission Stats + Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
          <div className="flex items-center gap-4 font-mono-tabular text-[10px] uppercase text-slate-300">
            <span>
              Time <strong className="text-slate-100">{timeLabel}</strong>
            </span>
            <span>
              Kills <strong className="text-emerald-300">{enemiesDestroyed}</strong>
            </span>
            <span>
              Intercepts <strong className="text-sky-300">{missilesIntercepted}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="death-respawn-btn"
              onClick={onRespawn}
              className="rounded-sm bg-sky-400 px-4 py-1.5 font-display text-xs font-bold uppercase tracking-[0.14em] text-slate-950 hover:bg-sky-300 cursor-pointer"
            >
              Respawn
            </button>
            <button
              type="button"
              onClick={onOpenShipyard}
              className="rounded-sm border border-sky-400/60 bg-slate-900 px-3 py-1.5 font-display text-xs font-semibold uppercase tracking-[0.12em] text-sky-200 hover:bg-sky-950 cursor-pointer"
            >
              Shipyard
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="rounded-sm border border-slate-600 bg-slate-900 px-3 py-1.5 font-display text-xs font-semibold uppercase tracking-[0.12em] text-slate-300 hover:text-white cursor-pointer"
            >
              Title
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
