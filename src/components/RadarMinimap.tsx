import React from 'react';
import type { RadarBlip } from '../sim/hudProjection';

interface RadarMinimapProps {
  blips: RadarBlip[];
  rangeKm?: number;
}

/**
 * Ship-relative 3D radar minimap tracking enemies, collectible pods, and active waypoint gate.
 * Ship nose points UP (12 o'clock); elevation stems show relative dorsal (+) or ventral (-) offset.
 */
export const RadarMinimap: React.FC<RadarMinimapProps> = ({ blips, rangeKm = 2.5 }) => {
  const center = 64;
  const maxRadius = 54;

  return (
    <div
      aria-label="Tactical radar minimap"
      className="pointer-events-auto flex flex-col items-center rounded-md border border-slate-700/75 p-2"
      style={{ backgroundColor: 'rgba(8, 13, 24, 0.82)' }}
    >
      <div className="flex w-full items-center justify-between px-0.5 pb-1 text-[9px] font-mono-tabular uppercase tracking-wider text-slate-400">
        <span>Radar</span>
        <span className="text-sky-300">{rangeKm.toFixed(1)} km</span>
      </div>

      <svg
        viewBox="0 0 128 128"
        className="h-24 w-24 sm:h-32 sm:w-32 select-none"
      >
        {/* Scope rings & axes */}
        <circle cx={center} cy={center} r={maxRadius} fill="rgba(4, 8, 16, 0.85)" stroke="#334155" strokeWidth="1.1" />
        <circle cx={center} cy={center} r={maxRadius * 0.5} fill="none" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" />
        <line x1={center} y1={center - maxRadius} x2={center} y2={center + maxRadius} stroke="#1e293b" strokeWidth="0.9" />
        <line x1={center - maxRadius} y1={center} x2={center + maxRadius} y2={center} stroke="#1e293b" strokeWidth="0.9" />

        {/* Forward camera/sensor FOV wedge */}
        <path
          d={`M ${center} ${center} L ${center - 28} ${center - 46} A ${maxRadius} ${maxRadius} 0 0 1 ${center + 28} ${center - 46} Z`}
          fill="rgba(56, 189, 248, 0.08)"
          stroke="rgba(56, 189, 248, 0.22)"
          strokeWidth="0.7"
        />

        {/* Blips */}
        {blips.map((b) => {
          const sx = center + b.nx * maxRadius;
          const sy = center - b.ny * maxRadius; // +ny (forward) is UP (smaller Y)
          const stemLen = Math.round(b.elevation * 8);

          if (b.kind === 'gate') {
            return (
              <g key={b.id} transform={`translate(${sx.toFixed(1)}, ${sy.toFixed(1)})`}>
                <rect
                  x="-3"
                  y="-3"
                  width="6"
                  height="6"
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="1.2"
                  transform="rotate(45)"
                />
              </g>
            );
          }

          if (b.kind === 'collectible') {
            return (
              <g key={b.id} transform={`translate(${sx.toFixed(1)}, ${sy.toFixed(1)})`}>
                {Math.abs(stemLen) >= 2 && (
                  <line x1="0" y1="0" x2="0" y2={-stemLen} stroke="#34d399" strokeWidth="0.9" opacity="0.65" />
                )}
                <circle
                  cx="0"
                  cy="0"
                  r={b.outOfRange ? 2.4 : 3.0}
                  fill="#34d399"
                  opacity={b.outOfRange ? 0.72 : 0.95}
                />
              </g>
            );
          }

          if (b.kind === 'obstacle') {
            return (
              <g key={b.id} transform={`translate(${sx.toFixed(1)}, ${sy.toFixed(1)})`}>
                <circle
                  cx="0"
                  cy="0"
                  r={b.outOfRange ? 2.0 : 3.2}
                  fill="#64748b"
                  opacity={b.outOfRange ? 0.35 : 0.6}
                />
              </g>
            );
          }

          if (b.kind === 'missile') {
            return (
              <g key={b.id} transform={`translate(${sx.toFixed(1)}, ${sy.toFixed(1)})`}>
                <circle cx="0" cy="0" r="4.6" fill="none" stroke="#fb7185" strokeWidth="1" opacity="0.85" />
                <polygon points="0,-2.8 2.8,0 0,2.8 -2.8,0" fill="#fef08a" />
              </g>
            );
          }

          // Enemy target blip
          return (
            <g key={b.id} transform={`translate(${sx.toFixed(1)}, ${sy.toFixed(1)})`}>
              {Math.abs(stemLen) >= 2 && (
                <line x1="0" y1="0" x2="0" y2={-stemLen} stroke="#f87171" strokeWidth="0.9" opacity="0.65" />
              )}
              {b.locked && (
                <circle cx="0" cy="0" r="6" fill="none" stroke="#fca5a5" strokeWidth="1" strokeDasharray="2 1.5" />
              )}
              <polygon
                points="0,-3.6 3.4,2.8 -3.4,2.8"
                fill="#f87171"
                opacity={b.outOfRange ? 0.75 : 1}
              />
            </g>
          );
        })}

        {/* Player Ship Center Chevron */}
        <polygon points={`${center},${center - 5} ${center + 3.8},${center + 4} ${center},${center + 1.8} ${center - 3.8},${center + 4}`} fill="#f8fafc" />
      </svg>

      <div className="mt-1 flex items-center gap-2 text-[9px] font-mono-tabular text-slate-400">
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rotate-45 bg-red-400" />
          Enemy
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-300" />
          Torp
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
          Pod
        </span>
      </div>
    </div>
  );
};
