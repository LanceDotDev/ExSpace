import React, { useState } from 'react';
import { Crosshair, Flame, Layers, Shield, X } from 'lucide-react';
import { DEFAULT_CORVETTE_CONFIG } from '../sim/shipModules';

interface BlueprintPin {
  view: string;
  xPct: number;
  yPct: number;
}

export type BlueprintCategory = 'weapons' | 'propulsion' | 'internal';

export interface BlueprintModuleMapping {
  code: string;
  moduleId: string;
  group: BlueprintCategory;
  title: string;
  baySlot: string;
  colorClass: string;
  pinBgClass: string;
  description: string;
  gummiStarfieldRole: string;
  pins: BlueprintPin[];
}

const BLUEPRINT_IMAGE_URL = '/assets/aistudio/Gemini_Generated_Image_mvw0hlmvw0hlmvw0_215d7724.jpeg';

export const CORVETTE_BLUEPRINT_MODULES: BlueprintModuleMapping[] = [
  {
    code: '01',
    moduleId: 'bow_railguns',
    group: 'weapons',
    title: 'Twin Fixed Bow Cannons (Railguns)',
    baySlot: 'Section A · Lower Nose Cheek Hardpoints',
    colorClass: 'text-violet-300 border-violet-500/50',
    pinBgClass: 'bg-violet-500 border-violet-200',
    description:
      'Dual parallel electromagnetic cannons [RMB / G] recessed beneath the notched bow visor with internal capacitor banks.',
    gummiStarfieldRole: 'Forward Fixed Cannon Snap-Socket (2x Nose Cheek Mounts)',
    pins: [
      { view: 'Top', xPct: 6.8, yPct: 31.0 },
      { view: 'Side', xPct: 6.5, yPct: 75.8 },
      { view: 'Front', xPct: 66.2, yPct: 76.5 },
      { view: 'Isometric', xPct: 59.5, yPct: 47.0 },
    ],
  },
  {
    code: '02',
    moduleId: 'seat_cic_nose',
    group: 'internal',
    title: 'Armored Bow Sensor Block & CIC Couch',
    baySlot: 'Section A · Notched Visor & Nose Core',
    colorClass: 'text-sky-300 border-sky-500/50',
    pinBgClass: 'bg-sky-500 border-sky-100',
    description:
      'Recessed twin optical/radar sensor visor backed by an armored gimballed crash couch (+8.0 m forward of midship CoM).',
    gummiStarfieldRole: 'Cockpit / CIC Bridge Block (Nose Cone Adapter)',
    pins: [
      { view: 'Top', xPct: 11.2, yPct: 31.0 },
      { view: 'Side', xPct: 10.6, yPct: 70.0 },
      { view: 'Front', xPct: 66.2, yPct: 72.2 },
      { view: 'Isometric', xPct: 64.2, yPct: 40.5 },
    ],
  },
  {
    code: '03',
    moduleId: 'rcs_cheek_pods',
    group: 'propulsion',
    title: 'Bow Cheek Dual-Nozzle RCS Jets',
    baySlot: 'Section A · Port & Starboard Cheek Blisters',
    colorClass: 'text-cyan-300 border-cyan-500/50',
    pinBgClass: 'bg-cyan-500 border-cyan-100',
    description:
      'Canted dual-nozzle bow vernier pods firing pitch, yaw, and lateral translation attitude jets with long lever arm.',
    gummiStarfieldRole: 'Exterior Attitude RCS Blisters (2x Symmetry Sockets)',
    pins: [
      { view: 'Top', xPct: 12.2, yPct: 22.8 },
      { view: 'Side', xPct: 14.0, yPct: 73.2 },
      { view: 'Front', xPct: 61.5, yPct: 73.5 },
      { view: 'Isometric', xPct: 66.8, yPct: 45.2 },
    ],
  },
  {
    code: '04',
    moduleId: 'pdc_dorsal_ventral',
    group: 'weapons',
    title: 'Dorsal & Ventral 40mm PDS Turrets',
    baySlot: 'Section B · Forward Recessed Turret Rings',
    colorClass: 'text-red-300 border-red-500/50',
    pinBgClass: 'bg-red-500 border-red-100',
    description:
      'Mirrored 360-degree dual-barrel rotary Point Defense turrets [LMB / F] recessed flush into top and bottom forward hull decks.',
    gummiStarfieldRole: 'Dorsal / Ventral PDS Ring Sockets (Full Sphere Coverage)',
    pins: [
      { view: 'Top', xPct: 19.6, yPct: 31.0 },
      { view: 'Side (Dorsal)', xPct: 19.6, yPct: 65.5 },
      { view: 'Side (Ventral)', xPct: 19.6, yPct: 83.0 },
      { view: 'Front (Dorsal)', xPct: 66.2, yPct: 63.5 },
      { view: 'Front (Ventral)', xPct: 66.2, yPct: 84.5 },
      { view: 'Isometric', xPct: 68.5, yPct: 34.5 },
    ],
  },
  {
    code: '10',
    moduleId: 'bow_rockets_vls',
    group: 'weapons',
    title: 'Forward Cheek VLS Micro-Rocket Cells',
    baySlot: 'Section B/C · Upper-45° Bevel Launch Bays',
    colorClass: 'text-rose-200 border-rose-400/60',
    pinBgClass: 'bg-pink-500 border-pink-100',
    description:
      'Armored 4-cell recessed vertical launch rocket pods [T / MMB] firing guided high-impulse interceptors along port & starboard cheeks.',
    gummiStarfieldRole: 'Angled Bevel Missile / VLS Hardpoint Hatch (2x Upper Flanks)',
    pins: [
      { view: 'Top', xPct: 24.8, yPct: 21.5 },
      { view: 'Side', xPct: 23.0, yPct: 68.5 },
      { view: 'Front', xPct: 62.0, yPct: 66.8 },
      { view: 'Isometric', xPct: 71.8, yPct: 37.8 },
    ],
  },
  {
    code: '05',
    moduleId: 'ammo_magazine_fwd',
    group: 'internal',
    title: 'Forward Midship Bay · Magazine & Fire Control',
    baySlot: 'Section C-1 · Forward Modular Spine Ring',
    colorClass: 'text-rose-300 border-rose-500/50',
    pinBgClass: 'bg-rose-500 border-rose-100',
    description:
      'Pressurized 40mm tungsten-sabot feed drum & ballistic fire-control computer beneath the first 3x3 dorsal hardpoint ring.',
    gummiStarfieldRole: '1x1 Internal Utility / Magazine Cube (3x3 Radial Hardpoints)',
    pins: [
      { view: 'Top', xPct: 26.2, yPct: 31.0 },
      { view: 'Side', xPct: 26.2, yPct: 72.8 },
      { view: 'Isometric', xPct: 73.2, yPct: 29.0 },
    ],
  },
  {
    code: '06',
    moduleId: 'reactor_core',
    group: 'internal',
    title: 'Center Midship Bay · Fusion Reactor & Spine Grid',
    baySlot: 'Section C-2 · Center Modular Core + Side Airlocks',
    colorClass: 'text-amber-300 border-amber-500/50',
    pinBgClass: 'bg-amber-500 border-amber-100',
    description:
      'Magnetic confinement fusion reactor centered near hull CoM, flanked by EVA airlocks and universal Starfield/Gummi equipment ports.',
    gummiStarfieldRole: 'Core Reactor Hab / Equipment Ring + 8-Facet Dock Ports',
    pins: [
      { view: 'Top', xPct: 32.0, yPct: 31.0 },
      { view: 'Side', xPct: 32.0, yPct: 72.8 },
      { view: 'Isometric', xPct: 77.2, yPct: 25.2 },
    ],
  },
  {
    code: '07',
    moduleId: 'tank_deuterium_aft',
    group: 'internal',
    title: 'Aft Midship Bay · Reaction Mass Tanks',
    baySlot: 'Section C-3 · Aft Cryogenic Fuel Ring',
    colorClass: 'text-teal-300 border-teal-500/50',
    pinBgClass: 'bg-teal-500 border-teal-100',
    description:
      'Twin pressurized 18,000 kg reaction-mass cylinders positioned aft of the orange bulkhead seam between the outriggers.',
    gummiStarfieldRole: '1x1 Cryo Propellant Bay (Dynamic Mass m(t))',
    pins: [
      { view: 'Top', xPct: 38.6, yPct: 31.0 },
      { view: 'Side', xPct: 38.6, yPct: 63.6 },
      { view: 'Isometric', xPct: 81.8, yPct: 21.0 },
    ],
  },
  {
    code: '08',
    moduleId: 'rcs_outrigger_pods',
    group: 'propulsion',
    title: 'Outrigger Dual Burners & Retro-Brake Jets',
    baySlot: 'Section D · Port & Starboard Chamfered Nacelles',
    colorClass: 'text-emerald-300 border-emerald-500/50',
    pinBgClass: 'bg-emerald-500 border-emerald-100',
    description:
      'Chamfered side nacelles packing stacked forward retro-brake throats [S / B] and dual aft auxiliary booster nozzles alongside roll RCS.',
    gummiStarfieldRole: 'Lateral Winglet / Nacelle Burner Mount (Port & Starboard)',
    pins: [
      { view: 'Top', xPct: 38.6, yPct: 17.5 },
      { view: 'Side', xPct: 38.6, yPct: 73.5 },
      { view: 'Front', xPct: 56.6, yPct: 73.5 },
      { view: 'Back', xPct: 94.8, yPct: 73.5 },
      { view: 'Isometric', xPct: 83.8, yPct: 36.2 },
    ],
  },
  {
    code: '11',
    moduleId: 'stern_vernier_rcs',
    group: 'propulsion',
    title: 'Stern 4-Corner Diagonal RCS Clusters',
    baySlot: 'Section D · 45° Aft Quadrant Vernier Pods',
    colorClass: 'text-lime-300 border-lime-500/50',
    pinBgClass: 'bg-lime-600 border-lime-100',
    description:
      'Four diagonal twin-nozzle stern RCS clusters seated inboard of the strakes for high-authority pitch, yaw, and aft surge thrust.',
    gummiStarfieldRole: '4x Diagonal Stern Attitude Thruster Clusters',
    pins: [
      { view: 'Top', xPct: 42.8, yPct: 22.8 },
      { view: 'Side', xPct: 42.8, yPct: 67.5 },
      { view: 'Back', xPct: 83.5, yPct: 67.2 },
      { view: 'Isometric', xPct: 86.5, yPct: 24.5 },
    ],
  },
  {
    code: '12',
    moduleId: 'stern_vernier_rcs',
    group: 'propulsion',
    title: 'Stern 12/6 Thermal Exhaust Louver Burners',
    baySlot: 'Section D · Dorsal & Ventral Stern Slotted Vents',
    colorClass: 'text-yellow-300 border-yellow-500/50',
    pinBgClass: 'bg-yellow-600 border-yellow-100',
    description:
      'Recessed 12 o’clock dorsal and 6 o’clock ventral stern heat-rejection louver vents glowing amber during main reactor/drive burn.',
    gummiStarfieldRole: 'Dorsal & Ventral Reactor Thermal Exhaust Ports',
    pins: [
      { view: 'Back (12h)', xPct: 87.0, yPct: 63.2 },
      { view: 'Back (6h)', xPct: 87.0, yPct: 83.2 },
    ],
  },
  {
    code: '09',
    moduleId: 'drive_epstein_mk1',
    group: 'propulsion',
    title: 'Stern Concentric Fusion Burner & 4 Strakes',
    baySlot: 'Section D · Main Propulsion Cone & Radiators',
    colorClass: 'text-orange-300 border-orange-500/50',
    pinBgClass: 'bg-orange-500 border-orange-100',
    description:
      'Stepped 3-ring magnetic fusion burner bell governed at 0.5–2.0 G sustained [W] (4 s spool) and 5.0 G overburn [Shift] (3.17 MN at full mass), framed by 4 angled radiator strakes.',
    gummiStarfieldRole: 'Stern Main Burner Socket + 4x Diagonal Radiator Strakes',
    pins: [
      { view: 'Top', xPct: 47.4, yPct: 31.0 },
      { view: 'Side', xPct: 47.4, yPct: 73.5 },
      { view: 'Back', xPct: 87.0, yPct: 73.5 },
      { view: 'Isometric', xPct: 89.8, yPct: 16.5 },
    ],
  },
];

interface BlueprintModalProps {
  onClose: () => void;
}

export const BlueprintModal: React.FC<BlueprintModalProps> = ({ onClose }) => {
  const [selectedCode, setSelectedCode] = useState<string>('04');
  const [filterGroup, setFilterGroup] = useState<'all' | BlueprintCategory>('all');
  const [showAllPins, setShowAllPins] = useState<boolean>(true);

  const visibleModules =
    filterGroup === 'all'
      ? CORVETTE_BLUEPRINT_MODULES
      : CORVETTE_BLUEPRINT_MODULES.filter((m) => m.group === filterGroup);

  const activeMapping =
    CORVETTE_BLUEPRINT_MODULES.find((m) => m.code === selectedCode) ??
    CORVETTE_BLUEPRINT_MODULES[0];
  const simModule =
    DEFAULT_CORVETTE_CONFIG.modules.find((m) => m.id === activeMapping.moduleId) ??
    DEFAULT_CORVETTE_CONFIG.modules[0];

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6"
      style={{ backgroundColor: 'rgba(3, 6, 12, 0.88)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="blueprint-modal-title"
        className="flex max-h-[92vh] w-full max-w-6xl flex-col rounded-lg border border-slate-700 shadow-2xl overflow-hidden"
        style={{ backgroundColor: '#0b1220' }}
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
          <div>
            <h2 id="blueprint-modal-title" className="font-display text-lg font-bold text-slate-50">
              Corvette BP-01 · Orthographic Blueprint &amp; Full Hardpoint Map
            </h2>
            <p className="text-xs text-slate-400">
              12 mapped stations: PDS turrets, bow cannons, VLS rockets, burners, louvers &amp; RCS jets
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAllPins((v) => !v)}
              className="rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400 cursor-pointer"
            >
              {showAllPins ? 'Highlight Selected Only' : 'Show All Pins'}
            </button>
            <button
              type="button"
              aria-label="Close blueprint map"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded border border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body: Left Orthographic Blueprint with Interactive Pins | Right Module Manifest */}
        <div className="grid grid-cols-1 lg:grid-cols-12 overflow-y-auto">
          {/* Left: Blueprint Canvas */}
          <div className="lg:col-span-8 border-b lg:border-b-0 lg:border-r border-slate-800 p-4 bg-[#070b14] flex flex-col justify-between">
            <div className="relative w-full overflow-hidden rounded border border-slate-700/80 bg-slate-900">
              <img
                src={BLUEPRINT_IMAGE_URL}
                alt="Aegis Light Corvette 5-view orthographic blueprint showing Top, Side, Front, Back, and Isometric views"
                className="block w-full h-auto select-none"
              />

              {/* Subtle View Quadrant Labels */}
              <span className="pointer-events-none absolute left-2 top-2 rounded bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-mono-tabular text-slate-300">
                TOP VIEW
              </span>
              <span className="pointer-events-none absolute left-2 top-[53%] rounded bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-mono-tabular text-slate-300">
                SIDE PROFILE
              </span>
              <span className="pointer-events-none absolute right-2 top-2 rounded bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-mono-tabular text-slate-300">
                ISOMETRIC
              </span>
              <span className="pointer-events-none absolute left-[55%] bottom-2 rounded bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-mono-tabular text-slate-300">
                FRONT
              </span>
              <span className="pointer-events-none absolute right-2 bottom-2 rounded bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-mono-tabular text-slate-300">
                BACK / STERN
              </span>

              {/* Interactive Module Pins mapped onto exact blueprint coordinates */}
              {visibleModules.map((mod) => {
                const isSelected = mod.code === selectedCode;
                if (!showAllPins && !isSelected) return null;
                return mod.pins.map((pin, idx) => (
                  <button
                    key={`${mod.code}-${pin.view}-${idx}`}
                    type="button"
                    title={`${mod.code} ${mod.title} (${pin.view})`}
                    onClick={() => setSelectedCode(mod.code)}
                    style={{ left: `${pin.xPct}%`, top: `${pin.yPct}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center rounded-full border font-mono-tabular font-bold text-white shadow-md transition-transform cursor-pointer ${
                      mod.pinBgClass
                    } ${
                      isSelected
                        ? 'z-20 h-6 w-6 text-[11px] scale-110 ring-2 ring-white/90'
                        : 'z-10 h-4.5 w-4.5 text-[9px] opacity-85 hover:scale-110 hover:opacity-100'
                    }`}
                  >
                    {mod.code}
                  </button>
                ));
              })}
            </div>

            {/* Selected Module Technical Spec Readout */}
            <div className="mt-3 rounded-md border border-slate-800 bg-slate-900/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded border text-xs font-mono-tabular font-bold ${activeMapping.colorClass}`}
                  >
                    {activeMapping.code}
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-slate-100">
                      {activeMapping.title}
                    </div>
                    <div className="text-[11px] text-amber-300/90">{activeMapping.baySlot}</div>
                  </div>
                </div>
                <div className="text-[11px] font-mono-tabular text-sky-300">
                  Mount: ({simModule.localOffset.x.toFixed(1)}, {simModule.localOffset.y.toFixed(1)},{' '}
                  {simModule.localOffset.z.toFixed(1)}) m
                </div>
              </div>

              <p className="mt-2 text-xs text-slate-300 leading-relaxed">
                {activeMapping.description}
              </p>

              <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2 border-t border-slate-800 pt-2.5 text-[11px]">
                <div className="flex items-center gap-1.5 text-slate-300">
                  <Layers className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                  <span>Mass: {simModule.dryMassKg.toLocaleString()} kg</span>
                </div>
                <div className="flex items-center gap-1.5 text-slate-300">
                  <Flame className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  <span>Heat: {simModule.heatGeneration ?? 0} kW</span>
                </div>
                <div className="flex items-center gap-1.5 text-slate-300">
                  <Crosshair className="h-3.5 w-3.5 text-red-400 shrink-0" />
                  <span>Value: {simModule.combatValue} CV</span>
                </div>
                <div className="flex items-center gap-1.5 text-slate-300">
                  <Shield className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  <span>
                    {simModule.isExplosiveAmmo
                      ? 'Volatile Magazine'
                      : simModule.requiresExteriorMount
                      ? 'Exterior Socket'
                      : 'Armored Core'}
                  </span>
                </div>
              </div>
              <div className="mt-2 text-[11px] text-slate-400">
                <span className="text-slate-200 font-medium">Modular Snap Socket:</span>{' '}
                {activeMapping.gummiStarfieldRole}
              </div>
            </div>
          </div>

          {/* Right: Filter Tabs + Selectable 12-Station Hardpoint List */}
          <div className="lg:col-span-4 p-4 flex flex-col gap-2 overflow-y-auto max-h-[75vh]">
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { id: 'all', label: 'All Stations (12)' },
                  { id: 'weapons', label: 'PDS · Cannons · Rockets' },
                  { id: 'propulsion', label: 'Burners & RCS Jets' },
                  { id: 'internal', label: 'Internal Core Bays' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterGroup(tab.id)}
                  className={`rounded border px-2 py-1.5 text-[10px] font-medium transition-colors cursor-pointer ${
                    filterGroup === tab.id
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-1.5">
              {visibleModules.map((mod) => {
                const isSelected = mod.code === selectedCode;
                const stats = DEFAULT_CORVETTE_CONFIG.modules.find((m) => m.id === mod.moduleId);
                return (
                  <button
                    key={mod.code}
                    type="button"
                    onClick={() => setSelectedCode(mod.code)}
                    className={`flex items-start gap-2.5 rounded-md border px-3 py-2 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-sky-400 bg-sky-500/15'
                        : 'border-slate-800 bg-slate-900/50 hover:border-slate-600'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-mono-tabular font-bold text-white ${mod.pinBgClass}`}
                    >
                      {mod.code}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-100 truncate">{mod.title}</div>
                      <div className="text-[10px] text-slate-400 truncate">{mod.baySlot}</div>
                    </div>
                    {stats && (
                      <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0">
                        {(stats.dryMassKg / 1000).toFixed(1)}t
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
