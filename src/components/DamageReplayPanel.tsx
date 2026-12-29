import React, { useEffect, useRef, useState } from 'react';
import type { ImpactReplayRecord, ReplayZoneSnapshot } from '../sim/damageSystem';
import type { Vec3 } from '../sim/mathTypes';

/**
 * Projects a ship-local 3D point (-Z nose, +X starboard, +Y dorsal) into crisp isometric
 * 2D side-elevation canvas coordinates suitable for War Thunder-style X-Ray cutaway replays.
 */
export function drawDamageReplayFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  replay: ImpactReplayRecord,
  progress01: number,
  yawOffsetRad = 0
): void {
  ctx.clearRect(0, 0, width, height);

  // Subtle dark tactical backdrop + blueprint reticle grid
  ctx.fillStyle = 'rgba(5, 11, 20, 0.96)';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  const grid = Math.max(16, Math.round(width / 16));
  ctx.beginPath();
  for (let x = grid; x < width; x += grid) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
  }
  for (let y = grid; y < height; y += grid) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
  }
  ctx.stroke();

  // Compute projection scale from ship zones
  let maxExtentZ = 10;
  let maxExtentY = 4;
  for (const z of replay.zoneSnapshots) {
    maxExtentZ = Math.max(maxExtentZ, Math.abs(z.centerLocal.z) + z.halfExtents.z);
    maxExtentY = Math.max(maxExtentY, Math.abs(z.centerLocal.y) + z.halfExtents.y);
  }
  const scaleX = (width * 0.36) / maxExtentZ;
  const scaleY = (height * 0.28) / Math.max(3.5, maxExtentY);
  const scale = Math.min(scaleX, scaleY * 1.45);
  const cx = width * 0.5;
  const cy = height * 0.52;

  const cosY = Math.cos(yawOffsetRad);
  const sinY = Math.sin(yawOffsetRad);
  const proj = (p: Vec3) => {
    // Rotate slightly around Y axis so user gets 3D depth in cutaway replay
    const rx = p.x * cosY - p.z * sinY;
    const rz = p.x * sinY + p.z * cosY;
    // Display nose (-Z) toward left side of replay frame
    return {
      x: cx + rz * scale + rx * scale * 0.38,
      y: cy - p.y * scale * 1.05 + rx * scale * 0.22,
      depth: rx,
    };
  };

  // Faint wireframe outer hull envelope
  const bow = proj({ x: 0, y: 0, z: -maxExtentZ * 1.04 });
  const sternTop = proj({ x: 0, y: maxExtentY * 0.92, z: maxExtentZ * 0.96 });
  const sternBot = proj({ x: 0, y: -maxExtentY * 0.85, z: maxExtentZ * 0.96 });
  const midTop = proj({ x: 0, y: maxExtentY * 0.98, z: -maxExtentZ * 0.22 });
  const midBot = proj({ x: 0, y: -maxExtentY * 0.85, z: -maxExtentZ * 0.22 });
  ctx.strokeStyle =
    replay.targetKind === 'player' ? 'rgba(56, 189, 248, 0.38)' : 'rgba(248, 113, 113, 0.38)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(bow.x, bow.y);
  ctx.lineTo(midTop.x, midTop.y);
  ctx.lineTo(sternTop.x, sternTop.y);
  ctx.lineTo(sternBot.x, sternBot.y);
  ctx.lineTo(midBot.x, midBot.y);
  ctx.closePath();
  ctx.fillStyle =
    replay.targetKind === 'player' ? 'rgba(14, 165, 233, 0.05)' : 'rgba(248, 113, 113, 0.05)';
  ctx.fill();
  ctx.stroke();

  const hitMap = new Map(replay.hitModules.map((h) => [h.moduleId, h]));

  // Sort zones back-to-front for clean layered X-ray drawing
  const sortedZones = [...replay.zoneSnapshots].sort((a, b) => proj(a.centerLocal).depth - proj(b.centerLocal).depth);

  const revealModules = progress01 > 0.36 ? Math.min(1, (progress01 - 0.36) / 0.32) : 0;

  const drawZoneBox = (z: ReplayZoneSnapshot) => {
    const p = proj(z.centerLocal);
    const w = Math.max(8, z.halfExtents.z * 2 * scale * 0.88);
    const h = Math.max(7, z.halfExtents.y * 2 * scale * 0.92);
    const hitInfo = hitMap.get(z.id);

    let fill = 'rgba(148, 163, 184, 0.12)';
    let stroke = 'rgba(148, 163, 184, 0.35)';
    let lineW = 1;

    if (hitInfo && revealModules > 0) {
      const ratio = hitInfo.prevHpRatio + (hitInfo.nextHpRatio - hitInfo.prevHpRatio) * revealModules;
      if (hitInfo.destroyed && revealModules > 0.5) {
        fill = 'rgba(220, 38, 38, 0.65)';
        stroke = '#fca5a5';
        lineW = 1.6;
      } else if (hitInfo.ignitedFire && revealModules > 0.4) {
        fill = 'rgba(249, 115, 22, 0.68)';
        stroke = '#fef08a';
        lineW = 1.5;
      } else if (ratio < 0.45) {
        fill = 'rgba(249, 115, 22, 0.56)';
        stroke = '#fdba74';
        lineW = 1.4;
      } else if (ratio < 0.82) {
        fill = 'rgba(250, 204, 21, 0.48)';
        stroke = '#fef08a';
        lineW = 1.3;
      } else {
        fill = 'rgba(254, 240, 138, 0.35)';
        stroke = '#ffffff';
        lineW = 1.2;
      }
    } else if (z.destroyed) {
      fill = 'rgba(127, 29, 29, 0.48)';
      stroke = 'rgba(239, 68, 68, 0.72)';
    } else if (z.onFire) {
      fill = 'rgba(194, 65, 12, 0.45)';
      stroke = 'rgba(251, 146, 60, 0.75)';
    } else if (z.kind === 'reactor' || z.kind === 'ammo') {
      fill = 'rgba(56, 189, 248, 0.14)';
      stroke = 'rgba(56, 189, 248, 0.42)';
    }

    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineW;
    ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);
    ctx.strokeRect(p.x - w / 2, p.y - h / 2, w, h);
  };

  for (const z of sortedZones) {
    drawZoneBox(z);
  }

  // Draw standoff nuclear / flak shockwave OR kinetic penetration trajectory + spalling cone
  if (replay.outcome === 'standoff_blast') {
    const detPt = proj(replay.entryLocal);
    const waveP = Math.max(0, (progress01 - 0.12) / 0.88);
    if (waveP > 0) {
      const maxR = Math.max(width, height) * 0.62;
      const r = maxR * Math.pow(waveP, 0.65);
      const isNuke = replay.warheadType === 'nuke_1mt';
      // Bright initial thermal flash
      if (waveP < 0.38) {
        const flashAlpha = (1 - waveP / 0.38) * 0.92;
        const grad = ctx.createRadialGradient(detPt.x, detPt.y, 1, detPt.x, detPt.y, 26 + waveP * 85);
        grad.addColorStop(0, `rgba(255,255,255,${flashAlpha})`);
        grad.addColorStop(0.5, isNuke ? `rgba(186,230,253,${flashAlpha * 0.65})` : `rgba(254,215,170,${flashAlpha * 0.55})`);
        grad.addColorStop(1, 'rgba(56,189,248,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(detPt.x, detPt.y, 26 + waveP * 85, 0, Math.PI * 2);
        ctx.fill();
      }
      // Expanding thin ionization shock shell
      ctx.strokeStyle = isNuke
        ? `rgba(125, 211, 252, ${Math.max(0, (1 - waveP) * 0.95)})`
        : `rgba(251, 146, 60, ${Math.max(0, (1 - waveP) * 0.9)})`;
      ctx.lineWidth = isNuke ? 2.6 : 1.8;
      ctx.beginPath();
      ctx.arc(detPt.x, detPt.y, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${Math.max(0, (1 - waveP) * 0.55)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(detPt.x, detPt.y, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    // Incoming projectile ray -> armor entry spark -> penetration shaft -> spall cone
    const startLocal: Vec3 = {
      x: replay.entryLocal.x - replay.dirLocal.x * 11,
      y: replay.entryLocal.y - replay.dirLocal.y * 11,
      z: replay.entryLocal.z - replay.dirLocal.z * 11,
    };
    const pStart = proj(startLocal);
    const pEntry = proj(replay.entryLocal);
    const pExit = proj(replay.exitLocal);

    // Phase 1: incoming projectile streak (0 -> 0.34)
    const entryT = Math.min(1, progress01 / 0.34);
    const curX = pStart.x + (pEntry.x - pStart.x) * entryT;
    const curY = pStart.y + (pEntry.y - pStart.y) * entryT;

    ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pStart.x, pStart.y);
    ctx.lineTo(curX, curY);
    ctx.stroke();

    // Glowing projectile head
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(curX, curY, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Phase 2: impact spark flash & penetration shaft (0.32+)
    if (progress01 >= 0.32) {
      const penT = Math.min(1, (progress01 - 0.32) / 0.28);
      const flashAlpha = Math.max(0, 1 - (progress01 - 0.32) / 0.24);
      if (flashAlpha > 0) {
        const grad = ctx.createRadialGradient(pEntry.x, pEntry.y, 1, pEntry.x, pEntry.y, 18 * (1 + (1 - flashAlpha)));
        grad.addColorStop(0, `rgba(255,255,255,${flashAlpha})`);
        grad.addColorStop(0.5, `rgba(251,146,60,${flashAlpha * 0.7})`);
        grad.addColorStop(1, 'rgba(251,146,60,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pEntry.x, pEntry.y, 24, 0, Math.PI * 2);
        ctx.fill();
      }

      // Main penetrating slug path
      ctx.strokeStyle =
        replay.outcome === 'ricochet'
          ? '#38bdf8'
          : replay.outcome === 'non_pen'
          ? '#94a3b8'
          : '#fb923c';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(pEntry.x, pEntry.y);
      ctx.lineTo(pEntry.x + (pExit.x - pEntry.x) * penT, pEntry.y + (pExit.y - pEntry.y) * penT);
      ctx.stroke();

      // Secondary spalling cone rays fanning inside hull
      const spallT = Math.min(1, (progress01 - 0.36) / 0.36);
      if (spallT > 0 && replay.spallRays.length > 0) {
        for (const sr of replay.spallRays) {
          const a = proj(sr.origin);
          const b = proj(sr.end);
          ctx.strokeStyle = sr.hitModuleId
            ? 'rgba(253, 186, 116, 0.85)'
            : 'rgba(254, 240, 138, 0.42)';
          ctx.lineWidth = sr.hitModuleId ? 1.2 : 0.8;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.x + (b.x - a.x) * spallT, a.y + (b.y - a.y) * spallT);
          ctx.stroke();
        }
      }
    }
  }

  // Subtle corner frame hairlines
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(4, 14);
  ctx.lineTo(4, 4);
  ctx.lineTo(14, 4);
  ctx.moveTo(width - 14, 4);
  ctx.lineTo(width - 4, 4);
  ctx.lineTo(width - 4, 14);
  ctx.moveTo(4, height - 14);
  ctx.lineTo(4, height - 4);
  ctx.lineTo(14, height - 4);
  ctx.moveTo(width - 14, height - 4);
  ctx.lineTo(width - 4, height - 4);
  ctx.lineTo(width - 4, height - 14);
  ctx.stroke();
}

interface DamageReplayPanelProps {
  replay: ImpactReplayRecord | null;
  onDismiss: () => void;
}

const OUTCOME_STYLE: Record<ImpactReplayRecord['outcome'], { text: string; color: string }> = {
  ricochet: { text: 'RICOCHET', color: 'text-sky-300' },
  non_pen: { text: 'NON-PEN', color: 'text-slate-300' },
  penetration: { text: 'PENETRATION', color: 'text-amber-300' },
  over_pen: { text: 'OVER-PEN', color: 'text-orange-300' },
  standoff_blast: { text: 'STANDOFF BLAST', color: 'text-cyan-200' },
};

/**
 * Compact War Thunder-style corner Damage Replay cutaway panel showing the latest hit
 * against an enemy ship (penetration ray, armor angle, internal spall cone, affected modules).
 */
export const DamageReplayPanel: React.FC<DamageReplayPanelProps> = ({ replay, onDismiss }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playNonce, setPlayNonce] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!replay) return;
    let rafId = 0;
    const startMs = performance.now();
    const durationMs = replay.outcome === 'standoff_blast' ? 2400 : 2100;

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
            0.22 + (p - 0.5) * 0.25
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

  if (!replay) return null;

  const meta = OUTCOME_STYLE[replay.outcome];
  const topMods = replay.hitModules.slice(0, 3);

  return (
    <div
      data-testid="damage-replay-box"
      className="pointer-events-auto hidden sm:flex w-[268px] flex-col rounded border border-amber-400/50 text-slate-100 shadow-2xl"
      style={{ backgroundColor: 'rgba(5, 11, 20, 0.90)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-700/80 px-2.5 py-1.5">
        <div className="flex flex-col leading-none">
          <span className="font-mono-tabular text-[8.5px] uppercase tracking-[0.16em] text-slate-400">
            Damage Replay · {replay.targetName.split('·')[0].trim()}
          </span>
          <span className={`mt-0.5 font-display text-[11px] font-bold tracking-[0.14em] uppercase ${meta.color}`}>
            {meta.text}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              setPlayNonce((n) => n + 1);
            }}
            className="rounded-sm border border-slate-600/80 bg-slate-900 px-1.5 py-0.5 font-mono-tabular text-[8px] uppercase tracking-wider text-sky-200 hover:border-sky-400 cursor-pointer"
          >
            Replay
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onDismiss();
            }}
            className="rounded-sm border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono-tabular text-[8px] uppercase text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            X
          </button>
        </div>
      </div>

      {/* Cutaway Animation Canvas */}
      <div className="relative">
        <canvas
          ref={canvasRef}
          width={266}
          height={132}
          className="block w-full h-[132px]"
        />
        <div className="absolute bottom-1 left-2 right-2 flex items-center justify-between font-mono-tabular text-[8px] uppercase text-slate-300 pointer-events-none">
          <span>{replay.weaponName}</span>
          <span>
            {replay.outcome === 'standoff_blast'
              ? `R ${Math.round(replay.blastRadiusM)}m`
              : `${replay.effectiveArmorMm}mm @ ${replay.impactAngleDeg}°`}
          </span>
        </div>
      </div>

      {/* Playback Progress Bar */}
      <div className="h-[2px] w-full bg-slate-800">
        <div
          className="h-full bg-amber-400"
          style={{ width: `${Math.round(progress * 100)}%` }}
        />
      </div>

      {/* Affected Modules Summary */}
      <div className="px-2.5 py-1.5 flex flex-col gap-0.5">
        {topMods.length === 0 ? (
          <div className="font-mono-tabular text-[9px] text-slate-400">Surface graze · No internal damage</div>
        ) : (
          topMods.map((m) => (
            <div key={m.moduleId} className="flex items-center justify-between font-mono-tabular text-[9px]">
              <span className="truncate pr-2 text-slate-200">{m.label}</span>
              <span
                className={
                  m.destroyed
                    ? 'font-bold text-red-400'
                    : m.ignitedFire
                    ? 'font-semibold text-orange-300'
                    : 'text-amber-300'
                }
              >
                {m.destroyed ? 'DESTROYED' : m.ignitedFire ? 'FIRE' : `-${m.damage}`}
              </span>
            </div>
          ))
        )}
        <div className="mt-0.5 pt-0.5 border-t border-slate-800/90 flex items-center justify-between font-mono-tabular text-[8.5px] uppercase text-slate-400">
          <span>Total Dmg</span>
          <span className={replay.fatal ? 'font-bold text-red-300' : 'text-sky-200'}>
            {replay.totalDamage} {replay.fatal ? '· KILL' : ''}
          </span>
        </div>
      </div>
    </div>
  );
};
