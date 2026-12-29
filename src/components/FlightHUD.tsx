import React, { useState } from 'react';
import { Eye, Layers, Pause, RotateCcw, Video, Volume2, VolumeX, Wrench } from 'lucide-react';
import type { FlightActionsHandle, HudTelemetrySnapshot } from '../scene/FlightSceneCanvas';
import { RadarMinimap } from './RadarMinimap';
import { RedAlertOverlay, TacticalWeaponsDisplay } from './RedAlertAndWeaponsUI';
import { DamageReplayPanel } from './DamageReplayPanel';
import { WARHEAD_SPECS } from '../sim/level2System';

interface FlightHUDProps {
  telemetry: HudTelemetrySnapshot;
  actionsRef: React.MutableRefObject<FlightActionsHandle | null>;
  onPause: () => void;
  onOpenShipyard: () => void;
  onOpenBlueprint: () => void;
}

export const FlightHUD: React.FC<FlightHUDProps> = ({
  telemetry,
  actionsRef,
  onPause,
  onOpenShipyard,
  onOpenBlueprint,
}) => {
  const propPct = Math.round(
    (telemetry.propellantKg / Math.max(1, telemetry.maxPropellantKg)) * 100
  );

  const gStatusLabel = telemetry.pilotUnconscious
    ? 'G-LOC BLACKOUT'
    : telemetry.gStatus === 'gloc'
    ? 'G-LOC Imminent'
    : telemetry.gStatus === 'critical'
    ? 'Critical Load'
    : telemetry.gStatus === 'strain'
    ? 'G-Strain'
    : 'Nominal';

  const gStatusColor =
    telemetry.gStatus === 'gloc' || telemetry.pilotUnconscious
      ? 'text-red-400'
      : telemetry.gStatus === 'critical'
      ? 'text-amber-400'
      : telemetry.gStatus === 'strain'
      ? 'text-sky-300'
      : 'text-emerald-400';

  const cameraLabel =
    telemetry.cameraMode === 'chase'
      ? 'Chase'
      : telemetry.cameraMode === 'cockpit'
      ? 'Cockpit'
      : 'Inspect';

  const l2 = telemetry.level2;
  const hullPct = l2 ? Math.round((l2.hullHp / Math.max(1, l2.maxHullHp)) * 100) : 100;
  const [dismissedReplayId, setDismissedReplayId] = useState<number | null>(null);
  const activeEnemyReplay =
    l2?.lastEnemyReplay && l2.lastEnemyReplay.id !== dismissedReplayId
      ? l2.lastEnemyReplay
      : null;

  return (
    <div
      data-gloc={telemetry.pilotUnconscious ? 'true' : 'false'}
      data-gloc-timer={telemetry.unconsciousTimerSec.toFixed(2)}
      data-assist={telemetry.flightAssist ? 'true' : 'false'}
      data-level={telemetry.levelId}
      className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5"
    >
      {/* Staged Red Alert Overlay (Lock Warning / Inbound Torpedo / Critical Impact) */}
      {l2 && (
        <RedAlertOverlay
          alert={l2.alert}
          pdcSystemActive={l2.pdcSystemActive}
          onTogglePdc={() => actionsRef.current?.togglePdc()}
        />
      )}

      {/* TOP BAR ROW: Corner Clusters + Quiet Center Gate Objective */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        {/* TOP-LEFT CLUSTER: Flight Physics, Mass, CoM & Floating Origin */}
        <div
          className="pointer-events-auto rounded-md border border-slate-700/70 px-2.5 py-2 sm:px-3.5 sm:py-2.5 min-w-[148px] sm:min-w-[235px]"
          style={{ backgroundColor: 'rgba(8, 13, 24, 0.78)' }}
        >
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Velocity
              </div>
              <div className="font-mono-tabular text-2xl font-semibold leading-tight text-slate-50 hud-text-stroke">
                {Math.round(telemetry.speedMps)}{' '}
                <span className="text-xs font-normal text-slate-400">m/s</span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Total Mass
              </div>
              <div className="font-mono-tabular text-sm font-medium text-slate-200">
                {(telemetry.totalMassKg / 1000).toFixed(1)} t
              </div>
            </div>
          </div>

          {/* Propellant Bar m(t) */}
          <div className="mt-2">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>Propellant</span>
              <span className="font-mono-tabular text-sky-300">
                {Math.round(telemetry.propellantKg)} kg · {propPct}%
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
              <div
                className="h-full bg-sky-400 transition-[width] duration-100"
                style={{ width: `${propPct}%` }}
              />
            </div>
          </div>

          {/* Level 2 Hull Integrity HP Bar */}
          {l2 && (
            <div className="mt-2">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span>Hull Integrity</span>
                <span
                  className={`font-mono-tabular font-semibold ${
                    hullPct < 35
                      ? 'text-red-400'
                      : hullPct < 65
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {Math.round(l2.hullHp)}/{l2.maxHullHp} HP
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
                <div
                  className={`h-full transition-[width] duration-100 ${
                    hullPct < 35
                      ? 'bg-red-500'
                      : hullPct < 65
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
                  }`}
                  style={{ width: `${hullPct}%` }}
                />
              </div>
            </div>
          )}

          {/* CoM & 64-bit Floating Origin Telemetry */}
          <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-slate-800/90 pt-2 text-[11px]">
            <div className="text-slate-400">CoM Z-Offset</div>
            <div className="text-right font-mono-tabular text-slate-200">
              {telemetry.comZ >= 0 ? '+' : ''}
              {telemetry.comZ.toFixed(2)} m
            </div>
            <div className="text-slate-400">Orbital Pos</div>
            <div className="text-right font-mono-tabular text-slate-200">
              {telemetry.truePosKm.z.toFixed(2)} km
            </div>
            <div className="text-slate-400">Origin Shifts</div>
            <div className="text-right font-mono-tabular text-amber-300">
              {telemetry.originShifts} ({Math.round(telemetry.localPosDistM)}m)
            </div>
          </div>

          {/* Epstein Drive & RCS Spec Telemetry */}
          <div className="mt-2.5 border-t border-slate-800/90 pt-2">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-sky-300">
              <span>Epstein Drive</span>
              <span className="font-mono-tabular text-slate-400">{telemetry.epstein.fusionType}</span>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-x-2.5 gap-y-0.5 text-[10px] sm:text-[11px]">
              <div className="text-slate-400">Drive Thrust</div>
              <div className="text-right font-mono-tabular text-slate-200">
                {(telemetry.epstein.ratedThrustN / 1_000_000).toFixed(2)} MN
              </div>
              <div className="text-slate-400">Dry TWR</div>
              <div className="text-right font-mono-tabular text-emerald-300">
                {telemetry.epstein.dryTwr.toFixed(1)}
              </div>
              <div className="text-slate-400">Isp</div>
              <div className="text-right font-mono-tabular text-slate-200">
                {(telemetry.epstein.specificImpulseSec / 1_000_000).toFixed(2)}M s
              </div>
              <div className="text-slate-400">Ve</div>
              <div className="text-right font-mono-tabular text-slate-200">
                {(telemetry.epstein.exhaustVelocityMps / 1_000).toLocaleString()} km/s ({telemetry.epstein.exhaustVelocityPctC.toFixed(1)}% c)
              </div>
              <div className="text-slate-400">Flow / Pulse</div>
              <div className="text-right font-mono-tabular text-sky-300">
                {telemetry.epstein.massFlowKgPerSec.toFixed(2)}/{telemetry.epstein.ratedMassFlowKgPerSec.toFixed(1)} kg/s · {telemetry.epstein.pulseRateHz} Hz
              </div>
              <div className="text-slate-400">Jet / Total</div>
              <div className="text-right font-mono-tabular text-amber-300">
                {telemetry.epstein.thrustPowerTw.toFixed(1)}/{telemetry.epstein.ratedThrustPowerTw.toFixed(1)} · {telemetry.epstein.totalPowerOutputTw.toFixed(1)} TW
              </div>
              <div className="text-slate-400">RCS Nozzle</div>
              <div className="text-right font-mono-tabular text-slate-200">
                {telemetry.epstein.rcsPerNozzleN.toLocaleString()} N ({(telemetry.epstein.rcsAxisThrustN / 1000).toFixed(0)} kN/axis)
              </div>
            </div>
          </div>
        </div>

        {/* TOP-CENTER OBJECTIVE: Active Gate, Targets & Collectibles Counter */}
        <div
          className="hidden sm:flex flex-col items-center rounded-md border border-slate-700/60 px-4 py-2 text-center"
          style={{ backgroundColor: 'rgba(8, 13, 24, 0.72)' }}
        >
          <div className="text-[10px] uppercase tracking-wider text-amber-400">
            {telemetry.lastHitActive
              ? telemetry.lastHitLabel
              : telemetry.lastPickupActive
              ? telemetry.lastPickupLabel
              : telemetry.activeGateLabel}
          </div>
          <div className="mt-0.5 flex items-center gap-2.5 text-xs text-slate-200 font-mono-tabular">
            {telemetry.levelId === 2 && l2 ? (
              <>
                <span className="text-red-300">
                  Enemies {telemetry.targetsRemaining}/{telemetry.totalTargets}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-sky-300">
                  Intercepts {l2.missilesIntercepted}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-amber-300">
                  Torp {l2.torpedoMagRemaining}/{l2.torpedoMaxMag}
                </span>
              </>
            ) : (
              <>
                <span>
                  Gates {telemetry.gatesCleared}/{telemetry.totalGates}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span>{Math.round(telemetry.activeGateDistM)} m</span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-red-300">
                  Targets {telemetry.targetsRemaining}/{telemetry.totalTargets}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-emerald-300">
                  Pods {telemetry.collectiblesCollected}/{telemetry.totalCollectibles}
                </span>
              </>
            )}
          </div>
        </div>

        {/* TOP-RIGHT UTILITY CONTROLS + TACTICAL RADAR MINIMAP */}
        <div className="flex flex-col items-end gap-2">
          <div className="pointer-events-auto flex flex-wrap justify-end items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              aria-label={telemetry.muted ? 'Unmute audio' : 'Mute audio'}
              title="Mute / Unmute (M)"
              onClick={(e) => {
                e.currentTarget.blur();
                actionsRef.current?.toggleMute();
              }}
              className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-md border border-slate-700/80 text-slate-200 hover:border-sky-400 hover:text-sky-300 transition-colors cursor-pointer"
              style={{ backgroundColor: 'rgba(8, 13, 24, 0.8)' }}
            >
              {telemetry.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Open Modular Shipyard"
              title="Modular Shipyard"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenShipyard();
              }}
              className="flex h-9 w-9 sm:h-10 sm:w-auto items-center justify-center gap-1.5 rounded-md border border-slate-700/80 sm:px-2.5 text-xs font-medium text-sky-200 hover:border-sky-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'rgba(8, 13, 24, 0.8)' }}
            >
              <Wrench className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Shipyard</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Open Corvette blueprint and module map"
              title="Blueprint & Module Map"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenBlueprint();
              }}
              className="flex h-9 w-9 sm:h-10 sm:w-auto items-center justify-center gap-1.5 rounded-md border border-slate-700/80 sm:px-2.5 text-xs font-medium text-slate-200 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'rgba(8, 13, 24, 0.8)' }}
            >
              <Layers className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Blueprint</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Toggle X-Ray internal cutaway"
              title="X-Ray Hull Cutaway (X)"
              onClick={(e) => {
                e.currentTarget.blur();
                actionsRef.current?.toggleXray();
              }}
              className={`flex h-9 w-9 sm:h-10 sm:w-auto items-center justify-center gap-1.5 rounded-md border sm:px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                telemetry.xrayMode
                  ? 'border-sky-400 text-sky-300'
                  : 'border-slate-700/80 text-slate-200 hover:border-slate-500'
              }`}
              style={{ backgroundColor: 'rgba(8, 13, 24, 0.8)' }}
            >
              <Eye className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">X-Ray</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Cycle camera view"
              title="Cycle Camera (V)"
              onClick={(e) => {
                e.currentTarget.blur();
                actionsRef.current?.cycleCamera();
              }}
              className="flex h-9 w-9 sm:h-10 sm:w-auto items-center justify-center gap-1.5 rounded-md border border-slate-700/80 sm:px-2.5 text-xs font-medium text-slate-200 hover:border-slate-500 transition-colors cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'rgba(8, 13, 24, 0.8)' }}
            >
              <Video className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{cameraLabel}</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Reset flight"
              title="Reset Flight (R)"
              onClick={(e) => {
                e.currentTarget.blur();
                actionsRef.current?.resetFlight();
              }}
              className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-md border border-slate-700/80 text-slate-200 hover:border-slate-500 transition-colors cursor-pointer"
              style={{ backgroundColor: 'rgba(8, 13, 24, 0.8)' }}
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause simulation"
              title="Pause (Esc / P)"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-md border border-slate-700/80 text-slate-200 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
              style={{ backgroundColor: 'rgba(8, 13, 24, 0.8)' }}
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>

          <RadarMinimap blips={telemetry.radarBlips} />
          {l2 && (
            <TacticalWeaponsDisplay
              pdcs={l2.pdcs}
              pdcSystemActive={l2.pdcSystemActive}
              pdcFireMode={l2.pdcFireMode}
              warheadType={l2.warheadType}
              torpedoMagRemaining={l2.torpedoMagRemaining}
              torpedoMaxMag={l2.torpedoMaxMag}
              torpedoTubeReloadPct={l2.torpedoTubeReloadPct}
              lockProgress01={l2.lockProgress01}
              firingSolutionReady={l2.firingSolutionReady}
              unlinkedTorpedoes={l2.unlinkedTorpedoes}
              onTogglePdc={() => actionsRef.current?.togglePdc()}
              onTogglePdcMode={() => actionsRef.current?.togglePdcMode()}
              onSelectWarhead={(w) => actionsRef.current?.setWarheadType(w)}
              onReloadPdc={() => actionsRef.current?.reloadPdc()}
              onLaunchTorpedo={() => {
                actionsRef.current?.setRocketsHeld(true);
                window.setTimeout(() => actionsRef.current?.setRocketsHeld(false), 120);
              }}
            />
          )}
        </div>
      </div>

      {/* MIDDLE-LEFT WAR THUNDER DAMAGE REPLAY CORNER BOX (enemy hits) */}
      {activeEnemyReplay && (
        <div className="pointer-events-none fixed left-3 sm:left-5 bottom-[202px] z-20">
          <DamageReplayPanel
            replay={activeEnemyReplay}
            onDismiss={() => setDismissedReplayId(activeEnemyReplay.id)}
          />
        </div>
      )}

      {/* CENTER VIEWPORT G-LOC BLACKOUT DEAD-MAN WARNING */}
      {telemetry.pilotUnconscious && (
        <div
          role="alert"
          className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center px-4 text-center"
        >
          <div className="rounded-md border border-red-500/70 bg-[#090407]/90 px-6 py-4 shadow-2xl">
            <div className="text-[11px] font-mono-tabular uppercase tracking-[0.22em] text-red-400">
              Crash Couch Medical Alert
            </div>
            <div className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-red-200">
              PILOT UNCONSCIOUS — G-LOC
            </div>
            <div className="mt-1.5 text-xs font-mono-tabular text-slate-300">
              Dead-man cutout engaged · Newtonian Assist slowing ship
            </div>
            <div className="mt-2.5 text-sm font-mono-tabular font-semibold text-amber-300">
              Revival in {telemetry.unconsciousTimerSec.toFixed(1)} s
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM ROW: Pilot Seat Local G-Force Readout + Compact Flight Controls */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-end justify-between gap-2 sm:gap-3">
        {/* BOTTOM-LEFT: Pilot Seat Local G-Force Vector, Consciousness & Hull Heat */}
        <div
          className="pointer-events-auto rounded-md border border-slate-700/70 px-3 py-2 sm:px-3.5 sm:py-2.5 min-w-[178px] sm:min-w-[248px]"
          style={{ backgroundColor: 'rgba(8, 13, 24, 0.8)' }}
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Pilot Seat Load
              </div>
              <div className="font-mono-tabular text-2xl font-semibold leading-tight text-slate-50 hud-text-stroke">
                {telemetry.gMag.toFixed(1)}{' '}
                <span className="text-xs font-normal text-slate-400">G</span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Status
              </div>
              <div className={`text-xs font-semibold whitespace-nowrap ${gStatusColor}`}>
                {gStatusLabel}
              </div>
            </div>
          </div>

          {/* Consciousness & Hull Heat Meters */}
          <div className="mt-2 space-y-1.5">
            <div>
              <div className="flex items-center justify-between text-[10px] text-slate-300">
                <span>
                  Consciousness
                  {telemetry.juiceRemainingSec > 0.1 ? (
                    <span className="ml-1.5 text-emerald-300 font-mono-tabular">
                      JUICE {telemetry.juiceRemainingSec.toFixed(1)}s
                    </span>
                  ) : null}
                </span>
                <span className="font-mono-tabular text-slate-200">
                  {telemetry.consciousnessPct}%
                </span>
              </div>
              <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
                <div
                  className={`h-full transition-[width] duration-100 ${
                    telemetry.pilotUnconscious
                      ? 'bg-red-500'
                      : telemetry.consciousnessPct < 45
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
                  }`}
                  style={{ width: `${telemetry.consciousnessPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-[10px] text-slate-300">
                <span>
                  Hull Heat
                  {telemetry.thermalThrottled ? (
                    <span className="ml-1.5 text-red-400 font-semibold">THROTTLED</span>
                  ) : null}
                </span>
                <span className="font-mono-tabular text-amber-300">{telemetry.hullHeatPct}%</span>
              </div>
              <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
                <div
                  className={`h-full transition-[width] duration-100 ${
                    telemetry.hullHeatPct >= 80 ? 'bg-red-500' : 'bg-amber-400'
                  }`}
                  style={{ width: `${telemetry.hullHeatPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-800/90 pt-1.5 text-[11px] font-mono-tabular">
            <div>
              <span className="text-slate-400">Gx </span>
              <span className="text-slate-200">{telemetry.gVec.x.toFixed(1)}</span>
            </div>
            <div>
              <span className="text-slate-400">Gy </span>
              <span className="text-slate-200">{telemetry.gVec.y.toFixed(1)}</span>
            </div>
            <div>
              <span className="text-slate-400">Gz </span>
              <span className="text-slate-200">{telemetry.gVec.z.toFixed(1)}</span>
            </div>
          </div>
        </div>

        {/* BOTTOM-CENTER / RIGHT: PDS, Bow Cannons, VLS Rockets, Free-Track, Assist, Juice, Flip, Overburn & Brake */}
        <div
          className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-md border border-slate-700/70 px-2.5 py-2"
          style={{ backgroundColor: 'rgba(8, 13, 24, 0.8)' }}
        >
          {l2 && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="toggle-pdc-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                actionsRef.current?.togglePdc();
              }}
              className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                l2.pdcSystemActive
                  ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400'
                  : l2.alert.incomingMissileCount > 0
                  ? 'bg-amber-400 text-slate-950 border-amber-200 animate-pulse'
                  : 'bg-slate-900/90 text-slate-300 border-slate-600 hover:border-amber-400 hover:text-amber-200'
              }`}
            >
              PDC: {l2.pdcSystemActive ? 'ON' : 'OFF'} [1]
            </button>
          )}
          {l2 && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="cycle-warhead-bar-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                actionsRef.current?.cycleWarhead();
              }}
              className={`md:hidden px-2 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                l2.warheadType === 'nuke_1mt'
                  ? 'bg-yellow-400/25 text-yellow-200 border-yellow-300'
                  : l2.warheadType === 'tungsten_dart'
                  ? 'bg-cyan-500/25 text-cyan-200 border-cyan-300'
                  : l2.warheadType === 'flak_prox'
                  ? 'bg-orange-500/25 text-orange-200 border-orange-300'
                  : 'bg-slate-900/90 text-sky-200 border-sky-500/50 hover:border-sky-300'
              }`}
            >
              WH: {WARHEAD_SPECS[l2.warheadType].shortLabel} [2]
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.currentTarget.blur();
              actionsRef.current?.setFireHeld(true);
            }}
            onPointerUp={() => actionsRef.current?.setFireHeld(false)}
            onPointerLeave={() => actionsRef.current?.setFireHeld(false)}
            className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              telemetry.fireActive
                ? 'bg-red-500 text-white border-red-400'
                : 'bg-slate-900/90 text-red-300 border-red-500/50 hover:border-red-400'
            }`}
          >
            PDS ({telemetry.turretMode === 'manual-cursor' ? 'Manual' : 'AI'}) [LMB/F]
          </button>

          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.currentTarget.blur();
              actionsRef.current?.setCannonsHeld(true);
            }}
            onPointerUp={() => actionsRef.current?.setCannonsHeld(false)}
            onPointerLeave={() => actionsRef.current?.setCannonsHeld(false)}
            className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              telemetry.cannonActive
                ? 'bg-sky-400 text-slate-950 border-sky-300'
                : 'bg-slate-900/90 text-sky-300 border-sky-500/50 hover:border-sky-400'
            }`}
          >
            Railguns [RMB/G]
          </button>

          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.currentTarget.blur();
              actionsRef.current?.setRocketsHeld(true);
            }}
            onPointerUp={() => actionsRef.current?.setRocketsHeld(false)}
            onPointerLeave={() => actionsRef.current?.setRocketsHeld(false)}
            className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              telemetry.rocketActive
                ? 'bg-orange-400 text-slate-950 border-orange-300'
                : 'bg-slate-900/90 text-orange-300 border-orange-500/50 hover:border-orange-400'
            }`}
          >
            {l2 ? `Torp (${l2.torpedoMagRemaining}) [T]` : 'Rockets [T]'}
          </button>

          {l2 && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                actionsRef.current?.cycleTarget();
              }}
              className="px-2 py-1 rounded text-[11px] font-semibold border border-sky-500/45 bg-slate-900/90 text-sky-300 hover:border-sky-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              Lock [Tab]
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.currentTarget.blur();
              actionsRef.current?.setFreeLookHeld(true);
            }}
            onPointerUp={() => actionsRef.current?.setFreeLookHeld(false)}
            onPointerLeave={() => actionsRef.current?.setFreeLookHeld(false)}
            className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              telemetry.freeLookAimActive
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-slate-900/90 text-sky-300 border-sky-500/40 hover:border-sky-400'
            }`}
          >
            Free Aim [C]
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              actionsRef.current?.toggleFlightAssist();
            }}
            className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              telemetry.flightAssist
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                : 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
            }`}
          >
            Assist: {telemetry.flightAssist ? 'On' : 'Off (Newtonian)'} [Z]
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              actionsRef.current?.triggerJuice();
            }}
            disabled={telemetry.juiceDosesLeft <= 0 || telemetry.pilotUnconscious}
            className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 ${
              telemetry.juiceRemainingSec > 0.1
                ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                : 'bg-slate-900/90 text-emerald-300 border-emerald-500/50 hover:border-emerald-400'
            }`}
          >
            Juice ({telemetry.juiceDosesLeft}) [J]
          </button>

          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.currentTarget.blur();
              actionsRef.current?.setFlipRetroHeld(true);
            }}
            onPointerUp={() => actionsRef.current?.setFlipRetroHeld(false)}
            onPointerLeave={() => actionsRef.current?.setFlipRetroHeld(false)}
            className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              telemetry.flipRetroActive
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-slate-900/90 text-amber-300 border-amber-500/40 hover:border-amber-400'
            }`}
          >
            Flip Retro [N]
          </button>

          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.currentTarget.blur();
              actionsRef.current?.setOverburnHeld(true);
            }}
            onPointerUp={() => actionsRef.current?.setOverburnHeld(false)}
            onPointerLeave={() => actionsRef.current?.setOverburnHeld(false)}
            className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              telemetry.overburnActive
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-slate-900/90 text-slate-200 border-slate-700 hover:border-sky-400'
            }`}
          >
            Overburn [Shift]
          </button>

          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.currentTarget.blur();
              actionsRef.current?.setBrakeHeld(true);
            }}
            onPointerUp={() => actionsRef.current?.setBrakeHeld(false)}
            onPointerLeave={() => actionsRef.current?.setBrakeHeld(false)}
            className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              telemetry.brakeActive
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-slate-900/90 text-slate-200 border-slate-700 hover:border-amber-400'
            }`}
          >
            Brake [B]
          </button>
        </div>
      </div>
    </div>
  );
};
