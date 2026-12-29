import React from 'react';
import {
  WARHEAD_ORDER,
  WARHEAD_SPECS,
  type AlertLevel,
  type PdcFireMode,
  type PdcHardpointId,
  type PdcStatus,
  type WarheadType,
} from '../sim/level2System';

export interface PdcHudSnapshot {
  id: PdcHardpointId;
  code: string;
  status: PdcStatus;
  ammo: number;
  maxAmmo: number;
  reloadPct: number;
  deployProgress01: number;
  gSlewPct: number;
}

export interface AlertHudSnapshot {
  level: AlertLevel;
  lockingEnemyCount: number;
  solvingEnemyCount: number;
  incomingMissileCount: number;
  closestMissileDistM: number;
  closestMissileEtaSec: number;
  maxLockProgress01: number;
  maxSolutionProgress01: number;
}

interface RedAlertOverlayProps {
  alert: AlertHudSnapshot;
  pdcSystemActive: boolean;
  onTogglePdc: () => void;
}

/**
 * Staged futuristic Red Alert overlay with techy red corner brackets and
 * Chakra Petch "ALERT" banner escalating across lock, missile, and critical impact stages.
 */
export const RedAlertOverlay: React.FC<RedAlertOverlayProps> = ({
  alert,
  pdcSystemActive,
  onTogglePdc,
}) => {
  if (alert.level === 'clear') return null;

  const needsPdcPrompt = !pdcSystemActive && alert.incomingMissileCount > 0;

  const isCritical = alert.level === 'critical';
  const isMissile = alert.level === 'missile' || isCritical;
  const accentColor = isCritical
    ? '#ef4444'
    : isMissile
    ? '#f43f5e'
    : '#f59e0b';
  const borderClass = isCritical
    ? 'border-red-500/80'
    : isMissile
    ? 'border-rose-500/65'
    : 'border-amber-400/60';
  const textClass = isCritical
    ? 'text-red-300'
    : isMissile
    ? 'text-rose-200'
    : 'text-amber-200';
  const bgStyle = isCritical
    ? 'rgba(58, 8, 12, 0.88)'
    : isMissile
    ? 'rgba(46, 10, 20, 0.82)'
    : 'rgba(48, 30, 5, 0.78)';

  const etaLabel =
    Number.isFinite(alert.closestMissileEtaSec) && alert.closestMissileEtaSec < 99
      ? `${alert.closestMissileEtaSec.toFixed(1)}s`
      : '--';
  const distLabel =
    Number.isFinite(alert.closestMissileDistM) && alert.closestMissileDistM < 99999
      ? `${Math.round(alert.closestMissileDistM)} m`
      : '--';

  return (
    <div
      data-alert-level={alert.level}
      role="status"
      aria-live="assertive"
      className="pointer-events-none fixed inset-0 z-15 overflow-hidden"
    >
      {/* Subtle pulsing corner tint scrim (radial gradient opacity only — zero full-screen box-shadow repaint) */}
      {isMissile && (
        <div
          className={`fixed inset-0 ${isCritical ? 'animate-pulse' : ''}`}
          style={{
            background: isCritical
              ? 'radial-gradient(ellipse at center, transparent 42%, rgba(239, 68, 68, 0.34) 100%)'
              : 'radial-gradient(ellipse at center, transparent 52%, rgba(244, 63, 94, 0.22) 100%)',
          }}
        />
      )}

      {/* Futuristic Techy Red Corner Bracket Lines */}
      <svg
        className={`fixed left-2 top-2 h-24 w-24 sm:h-32 sm:w-32 ${isCritical ? 'animate-pulse' : ''}`}
        viewBox="0 0 120 120"
        fill="none"
        aria-hidden="true"
      >
        <path d="M4 88V18L18 4H88" stroke={accentColor} strokeWidth="2.4" />
        <path d="M12 72V24L24 12H72" stroke={accentColor} strokeWidth="1" strokeDasharray="6 4" opacity="0.7" />
        <line x1="20" y1="20" x2="36" y2="20" stroke={accentColor} strokeWidth="2" />
        <rect x="4" y="4" width="6" height="6" fill={accentColor} />
      </svg>

      <svg
        className={`fixed right-2 top-2 h-24 w-24 sm:h-32 sm:w-32 ${isCritical ? 'animate-pulse' : ''}`}
        viewBox="0 0 120 120"
        fill="none"
        aria-hidden="true"
      >
        <path d="M32 4H102L116 18V88" stroke={accentColor} strokeWidth="2.4" />
        <path d="M48 12H96L108 24V72" stroke={accentColor} strokeWidth="1" strokeDasharray="6 4" opacity="0.7" />
        <line x1="84" y1="20" x2="100" y2="20" stroke={accentColor} strokeWidth="2" />
        <rect x="110" y="4" width="6" height="6" fill={accentColor} />
      </svg>

      <svg
        className={`fixed bottom-2 left-2 h-24 w-24 sm:h-32 sm:w-32 ${isCritical ? 'animate-pulse' : ''}`}
        viewBox="0 0 120 120"
        fill="none"
        aria-hidden="true"
      >
        <path d="M4 32V102L18 116H88" stroke={accentColor} strokeWidth="2.4" />
        <path d="M12 48V96L24 108H72" stroke={accentColor} strokeWidth="1" strokeDasharray="6 4" opacity="0.7" />
        <line x1="20" y1="100" x2="36" y2="100" stroke={accentColor} strokeWidth="2" />
        <rect x="4" y="110" width="6" height="6" fill={accentColor} />
      </svg>

      <svg
        className={`fixed bottom-2 right-2 h-24 w-24 sm:h-32 sm:w-32 ${isCritical ? 'animate-pulse' : ''}`}
        viewBox="0 0 120 120"
        fill="none"
        aria-hidden="true"
      >
        <path d="M32 116H102L116 102V32" stroke={accentColor} strokeWidth="2.4" />
        <path d="M48 108H96L108 96V48" stroke={accentColor} strokeWidth="1" strokeDasharray="6 4" opacity="0.7" />
        <line x1="84" y1="100" x2="100" y2="100" stroke={accentColor} strokeWidth="2" />
        <rect x="110" y="110" width="6" height="6" fill={accentColor} />
      </svg>

      {/* Top-Center Futuristic "ALERT" Readout Banner */}
      <div className="fixed left-1/2 top-16 sm:top-20 -translate-x-1/2 flex flex-col items-center">
        <div
          className={`flex items-center gap-3 rounded-sm border px-5 py-1.5 ${borderClass} ${
            isCritical ? 'animate-pulse' : ''
          }`}
          style={{ backgroundColor: bgStyle }}
        >
          <span
            className="h-2.5 w-2.5 rotate-45"
            style={{ backgroundColor: accentColor }}
          />
          <div className="flex flex-col items-center leading-none">
            <span
              className={`font-display text-lg sm:text-2xl font-bold tracking-[0.28em] uppercase ${textClass} hud-text-stroke`}
            >
              {isMissile ? 'ALERT' : 'LOCK'}
            </span>
            <span className="mt-1 font-mono-tabular text-[10px] font-medium tracking-[0.14em] uppercase text-slate-100 whitespace-nowrap hud-text-stroke">
              {isCritical
                ? `${alert.incomingMissileCount} TORP IMPACT IMMINENT · ${distLabel} · ETA ${etaLabel}`
                : isMissile
                ? `${alert.incomingMissileCount} INCOMING TORPEDO · ${distLabel} · ETA ${etaLabel}`
                : alert.solvingEnemyCount > 0
                ? `${alert.solvingEnemyCount} ENEMY FIRING SOLUTION · ${Math.round(alert.maxSolutionProgress01 * 100)}%`
                : `${alert.lockingEnemyCount} ENEMY RADAR LOCK · ${Math.round(alert.maxLockProgress01 * 100)}%`}
            </span>
          </div>
          <span
            className="h-2.5 w-2.5 rotate-45"
            style={{ backgroundColor: accentColor }}
          />
        </div>

        {/* High-Visibility Manual PDC Activation Prompt when a missile is inbound */}
        {needsPdcPrompt && (
          <button
            type="button"
            tabIndex={-1}
            data-testid="pdc-activate-prompt"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePdc();
            }}
            className="pointer-events-auto mt-2 flex items-center gap-2 rounded-sm border-2 border-amber-300 bg-slate-950/90 px-4 py-1.5 font-display text-xs sm:text-sm font-bold tracking-[0.14em] uppercase text-amber-200 shadow-lg shadow-amber-500/25 animate-pulse hover:bg-amber-400 hover:text-slate-950 transition-colors cursor-pointer"
          >
            <span>Missile Inbound · Press</span>
            <kbd className="rounded border border-amber-200 bg-amber-400 px-1.5 py-0.5 font-mono-tabular text-xs font-extrabold text-slate-950">
              1
            </kbd>
            <span>to Activate PDCs</span>
          </button>
        )}
      </div>
    </div>
  );
};

interface TacticalWeaponsDisplayProps {
  pdcs: PdcHudSnapshot[];
  pdcSystemActive: boolean;
  pdcFireMode: PdcFireMode;
  warheadType: WarheadType;
  torpedoMagRemaining: number;
  torpedoMaxMag: number;
  torpedoTubeReloadPct: number;
  lockProgress01: number;
  firingSolutionReady: boolean;
  unlinkedTorpedoes: number;
  onTogglePdc: () => void;
  onTogglePdcMode: () => void;
  onSelectWarhead: (w: WarheadType) => void;
  onReloadPdc: () => void;
  onLaunchTorpedo: () => void;
}

const PDC_STATUS_META: Record<PdcStatus, { label: string; colorClass: string; stroke: string }> = {
  stowed: { label: 'STOWED', colorClass: 'text-slate-400', stroke: '#64748b' },
  deploying: { label: 'DEPLOY', colorClass: 'text-sky-300', stroke: '#38bdf8' },
  ready: { label: 'READY', colorClass: 'text-cyan-300', stroke: '#38bdf8' },
  'auto-track': { label: 'AUTO TRACK', colorClass: 'text-sky-300', stroke: '#38bdf8' },
  manual: { label: 'MANUAL', colorClass: 'text-amber-300', stroke: '#fbbf24' },
  firing: { label: 'FIRING', colorClass: 'text-amber-200', stroke: '#fde68a' },
  reloading: { label: 'RELOAD', colorClass: 'text-orange-300', stroke: '#fb923c' },
  offline: { label: 'OFFLINE', colorClass: 'text-red-400', stroke: '#ef4444' },
};

/**
 * Rocinante-inspired Tactical Weapons Display showing 4 deployable 40mm rotary PDCs,
 * diagonal-hatched 40mm caseless AP ammunition bars (2,000 rnds each), and the
 * numbered forward submarine torpedo magazine (01..10).
 */
export const TacticalWeaponsDisplay: React.FC<TacticalWeaponsDisplayProps> = ({
  pdcs,
  pdcSystemActive,
  pdcFireMode,
  warheadType,
  torpedoMagRemaining,
  torpedoMaxMag,
  torpedoTubeReloadPct,
  lockProgress01,
  firingSolutionReady,
  unlinkedTorpedoes,
  onTogglePdc,
  onTogglePdcMode,
  onSelectWarhead,
  onReloadPdc,
  onLaunchTorpedo,
}) => {
  const spentCount = torpedoMaxMag - torpedoMagRemaining;
  const activeWarhead = WARHEAD_SPECS[warheadType];

  return (
    <div
      data-testid="tactical-weapons-display"
      className="pointer-events-auto hidden md:flex w-[320px] flex-col rounded border border-sky-500/40 p-2.5 text-sky-100 shadow-xl"
      style={{ backgroundColor: 'rgba(4, 11, 22, 0.86)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-1.5 border-b border-sky-500/35 pb-1">
        <span className="font-display text-[11px] font-semibold tracking-[0.18em] uppercase text-sky-300">
          Tactical Sys
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            tabIndex={-1}
            data-testid="toggle-pdc-mode-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePdcMode();
            }}
            className={`rounded-sm border px-1.5 py-0.5 font-mono-tabular text-[8.5px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
              pdcFireMode === 'shotgun'
                ? 'border-orange-400 bg-orange-500/25 text-orange-200 hover:bg-orange-500/40'
                : 'border-sky-500/50 bg-sky-950/60 text-sky-200 hover:border-sky-300'
            }`}
          >
            [3] {pdcFireMode === 'shotgun' ? 'SHOTGUN' : 'ROTARY'}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePdc();
            }}
            className={`rounded-sm border px-1.5 py-0.5 font-mono-tabular text-[8.5px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
              pdcSystemActive
                ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200 hover:bg-emerald-500/40'
                : 'border-amber-400/70 bg-amber-500/15 text-amber-200 hover:bg-amber-400 hover:text-slate-950'
            }`}
          >
            [1] {pdcSystemActive ? 'ONLINE' : 'STOWED'}
          </button>
        </div>
      </div>

      {/* 4 Deployable Rotary PDC Mini-Cards */}
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        {pdcs.map((pdc) => {
          const meta = PDC_STATUS_META[pdc.status];
          const ammoPct = Math.round((pdc.ammo / Math.max(1, pdc.maxAmmo)) * 100);
          return (
            <div
              key={pdc.id}
              className="rounded-sm border border-sky-500/30 bg-slate-950/65 px-2 py-1.5"
            >
              <div className="flex items-center justify-between gap-1">
                <svg width="34" height="22" viewBox="0 0 38 24" className="shrink-0" aria-hidden="true">
                  <rect x="4" y="18" width="16" height="3" fill={meta.stroke} opacity="0.65" />
                  <path d="M8 18L10 9H16L18 18" fill="none" stroke={meta.stroke} strokeWidth="1.4" />
                  <rect x="9" y="5" width="9" height="6" fill={meta.stroke} opacity="0.35" stroke={meta.stroke} strokeWidth="1" />
                  <line x1="18" y1="7" x2="35" y2="7" stroke={meta.stroke} strokeWidth="1.2" />
                  <line x1="18" y1="9" x2="35" y2="9" stroke={meta.stroke} strokeWidth="1.2" />
                  <rect x="31" y="6" width="4" height="4" fill="#d97706" />
                </svg>
                <div className="text-right leading-tight">
                  <div className="font-display text-[10px] font-bold tracking-wider text-slate-100">
                    {pdc.code}
                  </div>
                  <div className={`font-mono-tabular text-[8.5px] font-semibold ${meta.colorClass}`}>
                    {meta.label}
                  </div>
                </div>
              </div>

              {/* Diagonal-hatched 40mm caseless AP ammo bar */}
              <div className="mt-1">
                <div className="flex items-center justify-between font-mono-tabular text-[8px] text-slate-400">
                  <span>{pdc.status === 'reloading' ? `RELOAD ${pdc.reloadPct}%` : `${pdc.ammo}`}</span>
                  <span className={pdc.gSlewPct < 75 ? 'text-amber-300' : 'text-sky-400/80'}>
                    G {pdc.gSlewPct}%
                  </span>
                </div>
                <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-[1px] border border-sky-500/35 bg-slate-900">
                  <div
                    className="h-full transition-[width] duration-75"
                    style={{
                      width: `${pdc.status === 'reloading' ? pdc.reloadPct : ammoPct}%`,
                      backgroundImage:
                        pdc.status === 'reloading'
                          ? 'repeating-linear-gradient(125deg, #f97316, #f97316 4px, #9a3412 4px, #9a3412 7px)'
                          : 'repeating-linear-gradient(125deg, #38bdf8, #38bdf8 4px, #0369a1 4px, #0369a1 7px)',
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-1.5 flex items-center justify-between text-[8px] font-mono-tabular uppercase tracking-wider text-sky-300/80">
        <span>40mm AP Caseless Ammo (2000/dr)</span>
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onReloadPdc();
          }}
          className="rounded-sm border border-sky-500/45 bg-sky-950/60 px-1.5 py-0.5 text-[8px] text-sky-200 hover:border-sky-300 cursor-pointer"
        >
          Reload [L]
        </button>
      </div>

      {/* Torpedo Magazine Grid (01..10) */}
      <div className="mt-2 border-t border-sky-500/30 pt-1.5">
        <div className="flex items-center justify-between text-[9px] font-mono-tabular uppercase tracking-wider">
          <span className="text-sky-300">Torpedo Magazine</span>
          <span
            className={
              firingSolutionReady
                ? 'text-emerald-300 font-semibold'
                : 'text-amber-300'
            }
          >
            {firingSolutionReady
              ? 'SOLN LOCKED'
              : `LOCK ${Math.round(lockProgress01 * 100)}%`}
          </span>
        </div>

        <div className="mt-1.5 grid grid-cols-5 gap-1">
          {Array.from({ length: torpedoMaxMag }).map((_, idx) => {
            const slotNum = idx + 1;
            const isSpent = slotNum <= spentCount;
            const isNext = slotNum === spentCount + 1;
            return (
              <div
                key={slotNum}
                className={`flex h-6 items-center justify-center rounded-[2px] border font-mono-tabular text-[10px] font-semibold ${
                  isSpent
                    ? 'border-slate-800 bg-slate-900/70 text-slate-600'
                    : isNext && torpedoTubeReloadPct > 0 && torpedoTubeReloadPct < 100
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200 animate-pulse'
                    : isNext
                    ? 'border-sky-200 bg-sky-400/85 text-slate-950'
                    : 'border-sky-400/60 bg-sky-500/40 text-sky-100'
                }`}
              >
                {String(slotNum).padStart(2, '0')}
              </div>
            );
          })}
        </div>

        {/* Warhead Selector [2] */}
        <div className="mt-1.5" data-testid="warhead-selector">
          <div className="flex items-center justify-between text-[8px] font-mono-tabular uppercase tracking-wider text-slate-400 mb-1">
            <span>Warhead Load [2]</span>
            <span className="text-slate-200 truncate max-w-[160px]">{activeWarhead.label}</span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {WARHEAD_ORDER.map((wId) => {
              const spec = WARHEAD_SPECS[wId];
              const selected = wId === warheadType;
              return (
                <button
                  key={wId}
                  type="button"
                  tabIndex={-1}
                  data-testid={`warhead-btn-${wId}`}
                  title={spec.description}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectWarhead(wId);
                  }}
                  className={`rounded-[2px] border px-1 py-0.5 font-mono-tabular text-[8px] font-bold uppercase tracking-wide transition-colors cursor-pointer whitespace-nowrap ${
                    selected
                      ? wId === 'nuke_1mt'
                        ? 'border-yellow-300 bg-yellow-400/25 text-yellow-200'
                        : wId === 'tungsten_dart'
                        ? 'border-cyan-300 bg-cyan-400/25 text-cyan-100'
                        : wId === 'flak_prox'
                        ? 'border-orange-300 bg-orange-400/25 text-orange-100'
                        : 'border-sky-300 bg-sky-400/25 text-sky-100'
                      : 'border-slate-700/80 bg-slate-900/75 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                  }`}
                >
                  {spec.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-1.5 flex items-center justify-between text-[9px] font-mono-tabular">
          <span className="text-slate-400">
            {unlinkedTorpedoes > 0
              ? `${unlinkedTorpedoes} cold-launched (awaiting lock)`
              : torpedoTubeReloadPct > 0 && torpedoTubeReloadPct < 100
              ? `Loading tube ${torpedoTubeReloadPct}%`
              : `${torpedoMagRemaining}/${torpedoMaxMag} ready`}
          </span>
          <button
            type="button"
            tabIndex={-1}
            disabled={torpedoMagRemaining <= 0}
            onClick={(e) => {
              e.currentTarget.blur();
              onLaunchTorpedo();
            }}
            className="rounded-sm border border-amber-400/60 bg-amber-500/20 px-2 py-0.5 text-[9px] font-semibold text-amber-200 hover:bg-amber-400 hover:text-slate-950 disabled:opacity-40 cursor-pointer"
          >
            Fire [T]
          </button>
        </div>
      </div>
    </div>
  );
};
