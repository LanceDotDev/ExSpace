import React from 'react';
import { Eye, Layers, Pause, RotateCcw, Video, Volume2, VolumeX } from 'lucide-react';
import type { FlightActionsHandle, HudTelemetrySnapshot } from '../scene/FlightSceneCanvas';
import { RadarMinimap } from './RadarMinimap';

interface FlightHUDProps {
  telemetry: HudTelemetrySnapshot;
  actionsRef: React.MutableRefObject<FlightActionsHandle | null>;
  onPause: () => void;
  onOpenBlueprint: () => void;
}

export const FlightHUD: React.FC<FlightHUDProps> = ({
  telemetry,
  actionsRef,
  onPause,
  onOpenBlueprint,
}) => {
  const propPct = Math.round(
    (telemetry.propellantKg / Math.max(1, telemetry.maxPropellantKg)) * 100
  );

  const gStatusLabel =
    telemetry.gStatus === 'gloc'
      ? 'G-LOC Warning'
      : telemetry.gStatus === 'critical'
      ? 'Critical Load'
      : telemetry.gStatus === 'strain'
      ? 'G-Strain'
      : 'Nominal';

  const gStatusColor =
    telemetry.gStatus === 'gloc'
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

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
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
        </div>
      </div>

      {/* BOTTOM ROW: Pilot Seat Local G-Force Readout + Compact Flight Controls */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-end justify-between gap-2 sm:gap-3">
        {/* BOTTOM-LEFT: Pilot Seat Local G-Force Vector */}
        <div
          className="pointer-events-auto rounded-md border border-slate-700/70 px-3 py-2 sm:px-3.5 sm:py-2.5 min-w-[168px] sm:min-w-[235px]"
          style={{ backgroundColor: 'rgba(8, 13, 24, 0.78)' }}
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
              <div className={`text-xs font-semibold ${gStatusColor}`}>{gStatusLabel}</div>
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

        {/* BOTTOM-CENTER / RIGHT: PDS, Bow Cannons, VLS Rockets, Free-Track, Assist, Overburn & Brake */}
        <div
          className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2 rounded-md border border-slate-700/70 px-2.5 py-2 sm:px-3"
          style={{ backgroundColor: 'rgba(8, 13, 24, 0.8)' }}
        >
          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.currentTarget.blur();
              actionsRef.current?.setFireHeld(true);
            }}
            onPointerUp={() => actionsRef.current?.setFireHeld(false)}
            onPointerLeave={() => actionsRef.current?.setFireHeld(false)}
            className={`px-2.5 py-1.5 rounded text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              telemetry.fireActive
                ? 'bg-red-500 text-white border-red-400'
                : 'bg-slate-900/90 text-red-300 border-red-500/50 hover:border-red-400'
            }`}
          >
            PDS ({telemetry.turretMode === 'manual-cursor' ? 'Manual' : 'AI Lead'}) [LMB/F]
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
            className={`px-2.5 py-1.5 rounded text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              telemetry.cannonActive
                ? 'bg-sky-400 text-slate-950 border-sky-300'
                : 'bg-slate-900/90 text-sky-300 border-sky-500/50 hover:border-sky-400'
            }`}
          >
            Cannons [RMB/G]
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
            className={`px-2.5 py-1.5 rounded text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              telemetry.rocketActive
                ? 'bg-orange-400 text-slate-950 border-orange-300'
                : 'bg-slate-900/90 text-orange-300 border-orange-500/50 hover:border-orange-400'
            }`}
          >
            Rockets [T]
          </button>

          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.currentTarget.blur();
              actionsRef.current?.setFreeLookHeld(true);
            }}
            onPointerUp={() => actionsRef.current?.setFreeLookHeld(false)}
            onPointerLeave={() => actionsRef.current?.setFreeLookHeld(false)}
            className={`px-2.5 py-1.5 rounded text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              telemetry.freeLookAimActive
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-slate-900/90 text-sky-300 border-sky-500/40 hover:border-sky-400'
            }`}
          >
            Free Track / Gun [C]
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              actionsRef.current?.toggleFlightAssist();
            }}
            className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              telemetry.flightAssist
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                : 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
            }`}
          >
            Flight Assist: {telemetry.flightAssist ? 'On (Coupled)' : 'Off (Newtonian)'} [Z]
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
            className={`px-3 py-1.5 rounded text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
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
            className={`px-3 py-1.5 rounded text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              telemetry.brakeActive
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-slate-900/90 text-slate-200 border-slate-700 hover:border-amber-400'
            }`}
          >
            Kill Vel [B]
          </button>
        </div>
      </div>
    </div>
  );
};
