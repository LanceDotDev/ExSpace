import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FlipHorizontal2,
  Layers,
  Maximize2,
  Play,
  RotateCw,
  Save,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  PART_CATEGORY_LABELS,
  SHIP_PART_CATALOG,
  SOCKET_META,
  getShipPart,
  type PartCategory,
  type ShipPartDef,
} from '../data/shipPartCatalog';
import {
  STARTER_SHIP_PRESETS,
  addAnchorPart,
  attachPartToSocket,
  cloneBlueprint,
  createModuleInstanceId,
  deleteCustomBlueprint,
  detachModuleCascade,
  evaluateShipBlueprint,
  findCompatibleReplacementParts,
  findOpenSockets,
  loadCustomBlueprints,
  mirrorModuleAcrossX,
  replaceModuleInPlace,
  rotateModuleSpin,
  saveCustomBlueprint,
  type OpenSocket,
  type ShipBlueprint,
} from '../sim/shipBuilder';
import { EPSTEIN_DRIVE_SPEC } from '../sim/shipModules';
import {
  ShipBuilderViewport,
  type BuilderCameraPreset,
  type BuilderOverlayFlags,
} from './ShipBuilderViewport';

const MASTER_ASSEMBLY_BLUEPRINT_IMG =
  '/assets/aistudio/Gemini_Generated_Image_f3d8befb8c719621_0f2f91e0.jpeg';

interface ShipBuilderViewProps {
  initialBlueprint: ShipBlueprint;
  onDeployShip: (blueprint: ShipBlueprint) => void;
  onClose: () => void;
}

const BlueprintThumb: React.FC<{
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}> = ({ src, alt, className = '', fallbackLabel = 'BP' }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-900 text-xs font-mono-tabular text-slate-400 ${className}`}
      >
        {fallbackLabel}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
      draggable={false}
    />
  );
};

export const ShipBuilderView: React.FC<ShipBuilderViewProps> = ({
  initialBlueprint,
  onDeployShip,
  onClose,
}) => {
  const [blueprint, setBlueprint] = useState<ShipBlueprint>(() => cloneBlueprint(initialBlueprint));
  const [savedShips, setSavedShips] = useState<ShipBlueprint[]>(() => loadCustomBlueprints());
  const [category, setCategory] = useState<'all' | PartCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(
    initialBlueprint.modules[0]?.instanceId ?? null
  );
  const [armedPartId, setArmedPartId] = useState<string | null>(null);
  const [draggedPartId, setDraggedPartId] = useState<string | null>(null);
  const [hoveredSocket, setHoveredSocket] = useState<OpenSocket | null>(null);
  const [statusNote, setStatusNote] = useState<string>('');
  const [previewSheet, setPreviewSheet] = useState<{ title: string; subtitle: string; image: string } | null>(
    null
  );
  const [overlays, setOverlays] = useState<BuilderOverlayFlags>({
    showSockets: true,
    showMassThrust: true,
    showRcsVectors: false,
    showFireArcs: false,
  });
  const [cameraPresetRequest, setCameraPresetRequest] = useState<{
    preset: BuilderCameraPreset;
    seq: number;
  } | null>(null);

  const stats = useMemo(() => evaluateShipBlueprint(blueprint), [blueprint]);

  const filteredParts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SHIP_PART_CATALOG.filter((part) => {
      if (category !== 'all' && part.category !== category) return false;
      if (!q) return true;
      return (
        part.name.toLowerCase().includes(q) ||
        part.shortName.toLowerCase().includes(q) ||
        part.code.toLowerCase().includes(q) ||
        part.description.toLowerCase().includes(q)
      );
    });
  }, [category, searchQuery]);

  const selectedModule = useMemo(
    () => blueprint.modules.find((m) => m.instanceId === selectedInstanceId) ?? null,
    [blueprint.modules, selectedInstanceId]
  );
  const selectedPartDef = selectedModule ? getShipPart(selectedModule.partId) ?? null : null;

  const compatibleReplacements = useMemo(() => {
    if (!selectedModule) return [];
    return findCompatibleReplacementParts(blueprint, selectedModule.instanceId);
  }, [blueprint, selectedModule]);

  const compatibleOpenCount = useMemo(() => {
    const active = draggedPartId ?? armedPartId;
    if (!active) return stats.openSocketCount;
    return findOpenSockets(blueprint, active).length;
  }, [blueprint, draggedPartId, armedPartId, stats.openSocketCount]);

  useEffect(() => {
    if (!statusNote) return;
    const t = window.setTimeout(() => setStatusNote(''), 2800);
    return () => window.clearTimeout(t);
  }, [statusNote]);

  // Escape closes preview modal first, disarms part second, or closes shipyard
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewSheet) {
          setPreviewSheet(null);
        } else if (armedPartId) {
          setArmedPartId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewSheet, armedPartId, onClose]);

  const flashNote = (msg: string) => setStatusNote(msg);

  const handleAttachToSocket = (ownerInstanceId: string, socketId: string, partId: string) => {
    const def = getShipPart(partId);
    const res = attachPartToSocket(blueprint, ownerInstanceId, socketId, partId, 0);
    if (!res.added) {
      flashNote(def ? `${def.code} incompatible with selected socket.` : 'Socket unavailable.');
      return;
    }
    setBlueprint({ ...res.blueprint, useLegacyCorvetteMesh: false });
    setSelectedInstanceId(res.added.instanceId);
    flashNote(`Snapped ${def?.code ?? partId} · ${res.blueprint.modules.length} modules`);
  };

  const handleRotateSelected = () => {
    if (!selectedModule || selectedModule.parentInstanceId === null) return;
    setBlueprint({
      ...rotateModuleSpin(blueprint, selectedModule.instanceId),
      useLegacyCorvetteMesh: false,
    });
    flashNote('Rotated module 90° around socket normal');
  };

  const handleMirrorSelected = () => {
    if (!selectedModule) return;
    const res = mirrorModuleAcrossX(blueprint, selectedModule.instanceId);
    if (!res.mirrored) {
      flashNote('No open opposite lateral socket on parent hull.');
      return;
    }
    setBlueprint({ ...res.blueprint, useLegacyCorvetteMesh: false });
    setSelectedInstanceId(res.mirrored.instanceId);
    flashNote('Mirrored part across X=0 centerline');
  };

  const handleDetachSelected = () => {
    if (!selectedModule) return;
    const prevCount = blueprint.modules.length;
    const wasRoot = selectedModule.parentInstanceId === null;
    const nextBp = detachModuleCascade(blueprint, selectedModule.instanceId);
    const removedCount = prevCount - nextBp.modules.length;
    setBlueprint({ ...nextBp, useLegacyCorvetteMesh: false });
    setSelectedInstanceId(nextBp.modules[0]?.instanceId ?? null);
    if (nextBp.modules.length === 0) {
      flashNote('Bay cleared · Click any catalog part to place a starting hull');
    } else if (wasRoot) {
      flashNote(`Detached ${removedCount} module${removedCount === 1 ? '' : 's'} · Re-anchored hull`);
    } else {
      flashNote(`Detached ${removedCount} module${removedCount === 1 ? '' : 's'}`);
    }
  };

  const handleReplaceSelected = (newPartId: string) => {
    if (!selectedModule) return;
    const nextDef = getShipPart(newPartId);
    const res = replaceModuleInPlace(blueprint, selectedModule.instanceId, newPartId);
    if (!res.replaced) {
      flashNote('Part is not compatible with this mount.');
      return;
    }
    setBlueprint({ ...res.blueprint, useLegacyCorvetteMesh: false });
    setSelectedInstanceId(res.replaced.instanceId);
    if (res.droppedCount > 0) {
      flashNote(
        `Swapped to ${nextDef?.code ?? newPartId} ${nextDef?.shortName ?? ''} · ${res.droppedCount} incompatible attachment${res.droppedCount === 1 ? '' : 's'} detached`
      );
    } else {
      flashNote(`Swapped to ${nextDef?.code ?? newPartId} ${nextDef?.shortName ?? ''}`);
    }
  };

  const handlePlaceAnchorPart = (partId: string) => {
    const def = getShipPart(partId);
    const res = addAnchorPart(blueprint, partId);
    if (!res.added) return;
    setBlueprint({ ...res.blueprint, useLegacyCorvetteMesh: false });
    setSelectedInstanceId(res.added.instanceId);
    setArmedPartId(null);
    flashNote(`Placed starting hull: ${def?.code ?? partId} ${def?.shortName ?? ''}`);
  };

  const handleSaveBuild = () => {
    const cleanName = blueprint.name.trim() || 'Custom Corvette';
    const nextId = blueprint.isPreset
      ? `custom_${createModuleInstanceId('ship')}`
      : blueprint.id;
    const toSave: ShipBlueprint = {
      ...blueprint,
      id: nextId,
      name: cleanName,
      isPreset: false,
      useLegacyCorvetteMesh: false,
      updatedAtIso: new Date().toISOString(),
    };
    const updatedList = saveCustomBlueprint(toSave);
    setSavedShips(updatedList);
    setBlueprint(toSave);
    flashNote(`Saved "${cleanName}"`);
  };

  const handleDeleteSaved = (id: string) => {
    const updatedList = deleteCustomBlueprint(id);
    setSavedShips(updatedList);
    flashNote('Removed saved build');
  };

  const handleLoadBlueprint = (bp: ShipBlueprint) => {
    const copy = cloneBlueprint(bp);
    setBlueprint(copy);
    setSelectedInstanceId(copy.modules[0]?.instanceId ?? null);
    setArmedPartId(null);
    flashNote(`Loaded "${copy.name}"`);
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(blueprint, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${blueprint.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'ship-blueprint'}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    flashNote('Exported blueprint JSON');
  };

  const requestCamera = (preset: BuilderCameraPreset) => {
    setCameraPresetRequest((prev) => ({ preset, seq: (prev?.seq ?? 0) + 1 }));
  };

  const handleToggleOverlay = (key: keyof BuilderOverlayFlags) => {
    setOverlays((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const canMirrorSelected = Boolean(
    selectedModule &&
      selectedModule.parentInstanceId &&
      (() => {
        const parent = blueprint.modules.find((m) => m.instanceId === selectedModule.parentInstanceId);
        const pDef = parent ? getShipPart(parent.partId) : undefined;
        const src = pDef?.sockets.find((s) => s.id === selectedModule.parentSocketId);
        return Boolean(src && Math.abs(src.localPos.x) >= 0.2);
      })()
  );

  const openPartSheet = (part: ShipPartDef) => {
    setPreviewSheet({
      title: `${part.code} · ${part.name}`,
      subtitle: `${SOCKET_META[part.mountKind === 'root' ? 'octagonal' : part.mountKind].label} · ${part.dryMassKg.toLocaleString()} kg dry`,
      image: part.blueprintImage,
    });
  };

  const armedDef = armedPartId ? getShipPart(armedPartId) : null;

  return (
    <section
      data-shipyard="true"
      aria-label="Modular Shipyard"
      className="fixed inset-0 z-30 flex flex-col bg-[#060b14] text-slate-100"
    >
      {/* Top Header Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-[#09111e] px-4">
        <div className="flex min-w-0 items-center gap-3">
          <h2 className="font-display text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap">
            Modular Shipyard
          </h2>
          <span aria-hidden="true" className="hidden sm:inline text-slate-700">
            ·
          </span>
          <input
            type="text"
            value={blueprint.name}
            aria-label="Ship name"
            onChange={(e) =>
              setBlueprint((prev) => ({
                ...prev,
                name: e.target.value,
                useLegacyCorvetteMesh: false,
              }))
            }
            className="w-44 sm:w-64 rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
          />
          {statusNote && (
            <span className="hidden lg:inline text-xs font-mono-tabular text-sky-300 whitespace-nowrap">
              {statusNote}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setPreviewSheet({
                title: 'Master Modular Assembly Blueprint',
                subtitle: 'Aegis Modular Frame · M-01 through M-09 connector reference',
                image: MASTER_ASSEMBLY_BLUEPRINT_IMG,
              })
            }
            className="hidden md:inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Master Blueprint</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="hidden sm:inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            onClick={handleSaveBuild}
            data-shipyard-save="true"
            className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-sky-300 hover:border-sky-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save Build</span>
          </button>

          <button
            type="button"
            disabled={!stats.flightReady}
            data-shipyard-deploy="true"
            onClick={() => onDeployShip(cloneBlueprint(blueprint))}
            className={`inline-flex items-center gap-1.5 rounded px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              stats.flightReady
                ? 'bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
            }`}
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Deploy Ship</span>
          </button>

          <button
            type="button"
            aria-label="Close shipyard"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded border border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main 3-Panel Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT PANEL: Modular Parts Catalog */}
        <aside className="flex w-72 lg:w-80 shrink-0 flex-col border-r border-slate-800 bg-[#09101c]">
          <div className="border-b border-slate-800 p-3 space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={searchQuery}
                aria-label="Search parts"
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search modules, PDC, RCS..."
                className="w-full rounded border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-1 overflow-x-auto">
              {(
                [
                  ['all', 'All'],
                  ['bow', 'Bow'],
                  ['spine', 'Hull'],
                  ['power', 'Power'],
                  ['drive', 'Drives'],
                  ['weapon', 'Weap'],
                  ['utility', 'Util'],
                ] as Array<['all' | PartCategory, string]>
              ).map(([cat, shortLabel]) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    title={PART_CATEGORY_LABELS[cat]}
                    onClick={() => setCategory(cat)}
                    className={`border-b-2 pb-0.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'border-amber-400 text-amber-300'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {filteredParts.map((part) => {
              const isArmed = armedPartId === part.id;
              const socketKind = part.mountKind === 'root' ? 'octagonal' : part.mountKind;
              const sockMeta = SOCKET_META[socketKind];
              const compatibleSockets = findOpenSockets(blueprint, part.id).length;

              return (
                <div
                  key={part.id}
                  draggable
                  data-part-card={part.id}
                  onDragStart={(e) => {
                    setDraggedPartId(part.id);
                    setArmedPartId(part.id);
                    e.dataTransfer.setData('text/x-exspace-part', part.id);
                    e.dataTransfer.setData('text/plain', part.id);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onDragEnd={() => {
                    setDraggedPartId(null);
                  }}
                  onClick={() => {
                    if (blueprint.modules.length === 0) {
                      handlePlaceAnchorPart(part.id);
                      return;
                    }
                    setArmedPartId((prev) => (prev === part.id ? null : part.id));
                  }}
                  className={`group flex gap-2.5 rounded border p-2 transition-colors cursor-pointer ${
                    isArmed
                      ? 'border-amber-400 bg-slate-900/95'
                      : 'border-slate-800 bg-slate-950/75 hover:border-slate-600'
                  }`}
                >
                  <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded border border-slate-800 bg-slate-900">
                    <BlueprintThumb
                      src={part.blueprintImage}
                      alt={`${part.name} orthographic blueprint`}
                      fallbackLabel={part.code}
                      className="h-full w-full"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-1">
                      <div className="truncate text-xs font-semibold text-slate-100">
                        {part.shortName}
                      </div>
                      <button
                        type="button"
                        aria-label={`View ${part.name} blueprint sheet`}
                        title="Open blueprint sheet"
                        onClick={(e) => {
                          e.stopPropagation();
                          openPartSheet(part);
                        }}
                        className="shrink-0 text-slate-500 hover:text-sky-300 cursor-pointer"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono-tabular text-slate-400">
                      <span className="text-slate-300">{part.code}</span>
                      <span aria-hidden="true">·</span>
                      <span style={{ color: sockMeta.colorHex }}>{sockMeta.shortLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{(part.dryMassKg / 1000).toFixed(1)}t</span>
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">
                      {blueprint.modules.length === 0
                        ? 'Click to place as starting hull'
                        : compatibleSockets > 0
                        ? `${compatibleSockets} open socket${compatibleSockets === 1 ? '' : 's'}`
                        : 'No matching socket open'}
                    </div>
                  </div>
                </div>
              );
            })}
            {filteredParts.length === 0 && (
              <div className="p-4 text-center text-xs text-slate-500">
                No modules match &ldquo;{searchQuery}&rdquo;.
              </div>
            )}
          </div>
        </aside>

        {/* CENTER PANEL: Interactive Three.js Drydock Assembly Bay */}
        <div className="relative min-w-0 flex-1 bg-[#070d18]">
          <ShipBuilderViewport
            blueprint={blueprint}
            stats={stats}
            selectedInstanceId={selectedInstanceId}
            armedPartId={armedPartId}
            draggedPartId={draggedPartId}
            overlays={overlays}
            cameraPresetRequest={cameraPresetRequest}
            onSelectModule={setSelectedInstanceId}
            onAttachToSocket={handleAttachToSocket}
            onHoverSocketChange={setHoveredSocket}
          />

          {/* Top-Left Camera & Overlay Toolbar */}
          <div className="pointer-events-none absolute left-3 top-3 right-3 flex flex-wrap items-center justify-between gap-2">
            <div className="pointer-events-auto flex items-center gap-1 rounded border border-slate-800 bg-[#09111e] p-1">
              {(['iso', 'top', 'side', 'front', 'rear'] as BuilderCameraPreset[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => requestCamera(p)}
                  className="rounded px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer whitespace-nowrap"
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="pointer-events-auto flex items-center gap-1 rounded border border-slate-800 bg-[#09111e] p-1">
              {(
                [
                  ['showSockets', 'Sockets', '#38bdf8'],
                  ['showMassThrust', 'CoM / CoT', '#10b981'],
                  ['showRcsVectors', 'RCS', '#7dd3fc'],
                  ['showFireArcs', 'Arcs', '#f59e0b'],
                ] as const
              ).map(([key, label, dotColor]) => {
                const on = overlays[key];
                return (
                  <button
                    key={key}
                    type="button"
                    data-overlay-toggle={key}
                    aria-pressed={on}
                    onClick={() => handleToggleOverlay(key)}
                    className={`rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      on
                        ? 'bg-slate-800 text-slate-50'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    <span
                      className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle"
                      style={{ backgroundColor: on ? dotColor : '#475569' }}
                    />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Interactive Hint / Armed Part Status Strip */}
          <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-end justify-between gap-3">
            <div className="pointer-events-auto rounded border border-slate-800 bg-[#09111e] px-3 py-1.5 text-[11px] text-slate-300">
              {armedDef ? (
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-amber-300">
                    Armed: {armedDef.code} {armedDef.shortName}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span>
                    Click any highlighted socket ({compatibleOpenCount} open)
                  </span>
                  <button
                    type="button"
                    onClick={() => setArmedPartId(null)}
                    className="ml-1 text-slate-400 hover:text-white cursor-pointer underline"
                  >
                    Cancel
                  </button>
                </div>
              ) : hoveredSocket ? (
                <span>
                  Socket: <strong className="text-slate-100">{hoveredSocket.label}</strong> ·{' '}
                  {SOCKET_META[hoveredSocket.kind].label}
                </span>
              ) : (
                <span>
                  Drag or click a part, then click a socket · Drag viewport to orbit · Right-drag pan · Scroll zoom
                </span>
              )}
            </div>

            {/* Compact Socket Legend */}
            <div className="hidden xl:flex items-center gap-3 rounded border border-slate-800 bg-[#09111e] px-3 py-1.5 text-[10px] font-mono-tabular text-slate-400">
              {(Object.keys(SOCKET_META) as Array<keyof typeof SOCKET_META>).map((k) => (
                <span key={k} className="whitespace-nowrap">
                  <span
                    className="mr-1 inline-block h-2 w-2 rounded-sm align-middle"
                    style={{ backgroundColor: SOCKET_META[k].colorHex }}
                  />
                  {SOCKET_META[k].shortLabel}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT PANEL: Stats, Validation, Presets & Selected Module Inspector */}
        <aside className="flex w-72 lg:w-80 shrink-0 flex-col overflow-y-auto border-l border-slate-800 bg-[#09101c]">
          {/* Hull Presets & Saved Custom Builds */}
          <div className="border-b border-slate-800 p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Hull Presets &amp; Saved Builds
            </div>
            <div className="mt-2 space-y-1.5">
              {STARTER_SHIP_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-preset-id={preset.id}
                  onClick={() => handleLoadBlueprint(preset)}
                  className={`flex w-full items-center justify-between rounded border px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                    blueprint.id === preset.id
                      ? 'border-amber-400 bg-slate-900 text-slate-50'
                      : 'border-slate-800 bg-slate-950/75 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <span className="truncate font-medium">{preset.name}</span>
                  <span className="ml-2 shrink-0 text-[10px] text-slate-400 whitespace-nowrap">
                    {preset.role}
                  </span>
                </button>
              ))}

              {savedShips.map((ship) => (
                <div
                  key={ship.id}
                  className={`flex items-center justify-between rounded border px-2.5 py-1.5 text-xs ${
                    blueprint.id === ship.id
                      ? 'border-sky-400 bg-slate-900 text-slate-50'
                      : 'border-slate-800 bg-slate-950/75 text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleLoadBlueprint(ship)}
                    className="min-w-0 flex-1 truncate text-left hover:text-white cursor-pointer"
                  >
                    {ship.name}
                  </button>
                  <span className="mx-2 text-[10px] text-sky-400">Saved</span>
                  <button
                    type="button"
                    aria-label={`Delete ${ship.name}`}
                    onClick={() => handleDeleteSaved(ship.id)}
                    className="text-slate-500 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Live Engineering Readouts */}
          <div className="border-b border-slate-800 p-3">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Engineering Telemetry
              </div>
              <span className="font-mono-tabular text-[11px] text-slate-400">
                {stats.moduleCount} mods · {stats.openSocketCount} open
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              <div>
                <div className="text-[10px] text-slate-500">Total Mass</div>
                <div className="font-mono-tabular font-semibold text-slate-100">
                  {(stats.totalMassKg / 1000).toFixed(1)} t
                </div>
                <div className="text-[10px] font-mono-tabular text-slate-500">
                  {(stats.dryMassKg / 1000).toFixed(1)} dry · {(stats.propellantKg / 1000).toFixed(1)} fuel
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Drive Accel</div>
                <div className="font-mono-tabular font-semibold text-amber-300">
                  {stats.nominalAccelG.toFixed(2)} G
                </div>
                <div className="text-[10px] font-mono-tabular text-slate-500">
                  {stats.overburnAccelG.toFixed(2)} G overburn
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">CoM → CoT Offset</div>
                <div
                  className={`font-mono-tabular font-semibold ${
                    stats.thrustOffsetM > 0.25 ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {stats.thrustOffsetM.toFixed(2)} m
                </div>
                <div className="text-[10px] font-mono-tabular text-slate-500">
                  Z {stats.centerOfMass.z.toFixed(1)} m
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Power / Cooling</div>
                <div className="font-mono-tabular font-semibold text-sky-300">
                  {stats.powerDrawKw}/{stats.powerOutputKw} kW
                </div>
                <div className="text-[10px] font-mono-tabular text-slate-500">
                  Heat {stats.heatGenKw}/{stats.heatDissipateKw} kW
                </div>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-slate-800/80 pt-2 text-[11px] font-mono-tabular text-slate-300">
              <span>PDC {stats.pdcTurrets}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>Rail {stats.railguns}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>VLS {stats.missileCells}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>RCS {stats.rcsPods} pods</span>
            </div>

            <div className="mt-2.5 border-t border-slate-800/80 pt-2">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                <span>Epstein &amp; RCS Spec</span>
                <span className="font-mono-tabular font-normal text-slate-400">
                  {EPSTEIN_DRIVE_SPEC.fusionType}
                </span>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono-tabular">
                <span className="text-slate-500">Rated Thrust</span>
                <span className="text-right text-slate-200">
                  {stats.nominalThrustN.toLocaleString()} N
                </span>
                <span className="text-slate-500">Dry TWR</span>
                <span className="text-right text-emerald-300">
                  {stats.epsteinDryTwr.toFixed(1)} (Roci {EPSTEIN_DRIVE_SPEC.rociDryTwrRef.toFixed(1)})
                </span>
                <span className="text-slate-500">Isp / Ve</span>
                <span className="text-right text-slate-200">
                  {(EPSTEIN_DRIVE_SPEC.specificImpulseSec / 1_000_000).toFixed(2)}M s · {EPSTEIN_DRIVE_SPEC.exhaustVelocityPctC.toFixed(1)}% c
                </span>
                <span className="text-slate-500">Exhaust Vel</span>
                <span className="text-right text-slate-200">
                  {EPSTEIN_DRIVE_SPEC.exhaustVelocityMps.toLocaleString()} m/s
                </span>
                <span className="text-slate-500">Flow / Pulse</span>
                <span className="text-right text-sky-300">
                  {EPSTEIN_DRIVE_SPEC.massFlowRateKgPerSec.toFixed(1)} kg/s · {EPSTEIN_DRIVE_SPEC.minPulseRateHz}–{EPSTEIN_DRIVE_SPEC.maxPulseRateHz} Hz
                </span>
                <span className="text-slate-500">Jet / Total Pwr</span>
                <span className="text-right text-amber-300">
                  {EPSTEIN_DRIVE_SPEC.thrustPowerTw.toFixed(1)} / {EPSTEIN_DRIVE_SPEC.totalPowerOutputTw.toFixed(1)} TW
                </span>
                <span className="text-slate-500">RCS Thrusters</span>
                <span className="text-right text-slate-200 whitespace-nowrap">
                  {stats.rcsPerNozzleN.toLocaleString()} N × {stats.rcsNozzleCount}
                </span>
                <span className="text-slate-500">RCS Axis Force</span>
                <span className="text-right text-slate-200 whitespace-nowrap">
                  {(stats.rcsThrustN / 1000).toFixed(0)} kN/axis
                </span>
              </div>
            </div>
          </div>

          {/* Pre-Flight Validation Checklist */}
          <div className="border-b border-slate-800 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {stats.flightReady ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <XCircle className="h-3.5 w-3.5 text-red-400" />
              )}
              <span>{stats.flightReady ? 'Flight Ready' : 'Not Flight Ready'}</span>
            </div>

            {stats.issues.length === 0 ? (
              <div className="mt-1.5 text-xs text-emerald-300">
                All propulsion, power, thermal, and balance checks pass.
              </div>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {stats.issues.map((issue) => (
                  <li
                    key={issue.id}
                    className={`rounded border px-2 py-1.5 text-[11px] ${
                      issue.severity === 'error'
                        ? 'border-red-500/50 bg-red-950/35 text-red-200'
                        : 'border-amber-500/40 bg-amber-950/25 text-amber-200'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      {issue.severity === 'error' ? (
                        <XCircle className="h-3 w-3 shrink-0" />
                      ) : (
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                      )}
                      <span>{issue.label}</span>
                    </div>
                    <div className="mt-0.5 text-[10px] opacity-85">{issue.detail}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Selected Module Inspector */}
          <div className="p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Selected Module
            </div>

            {selectedModule && selectedPartDef ? (
              <div className="mt-2 space-y-2.5">
                <div className="flex gap-2.5">
                  <div className="h-12 w-16 shrink-0 overflow-hidden rounded border border-slate-800 bg-slate-900">
                    <BlueprintThumb
                      src={selectedPartDef.blueprintImage}
                      alt={selectedPartDef.name}
                      fallbackLabel={selectedPartDef.code}
                      className="h-full w-full"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-100">
                      {selectedPartDef.name}
                    </div>
                    <div className="mt-0.5 text-[10px] font-mono-tabular text-slate-400">
                      {selectedPartDef.code} · {selectedModule.position.x.toFixed(1)},{' '}
                      {selectedModule.position.y.toFixed(1)}, {selectedModule.position.z.toFixed(1)} m
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {selectedModule.parentInstanceId === null
                        ? 'Primary Hull Anchor (detachable)'
                        : `Spin ${selectedModule.spinSteps * 90}°`}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] leading-snug text-slate-400">
                  {selectedPartDef.description}
                </p>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={selectedModule.parentInstanceId === null}
                    onClick={handleRotateSelected}
                    className="inline-flex items-center justify-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-medium text-slate-200 hover:border-sky-400 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <RotateCw className="h-3 w-3" />
                    <span>Rotate 90°</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canMirrorSelected}
                    onClick={handleMirrorSelected}
                    className="inline-flex items-center justify-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-medium text-slate-200 hover:border-sky-400 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <FlipHorizontal2 className="h-3 w-3" />
                    <span>Mirror X</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openPartSheet(selectedPartDef)}
                    className="inline-flex items-center justify-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-medium text-amber-300 hover:border-amber-400 cursor-pointer"
                  >
                    <Maximize2 className="h-3 w-3" />
                    <span>Blueprint</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDetachSelected}
                    className="inline-flex items-center justify-center gap-1 rounded border border-red-900/70 bg-red-950/30 px-2 py-1.5 text-[11px] font-medium text-red-300 hover:border-red-500 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Detach</span>
                  </button>
                </div>

                {/* Data-driven Compatible Parts Swap List */}
                <div className="border-t border-slate-800/90 pt-2">
                  <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <span>Swap Compatible Part</span>
                    <span className="font-mono-tabular text-slate-500">
                      {compatibleReplacements.length}
                    </span>
                  </div>
                  {compatibleReplacements.length > 0 ? (
                    <div className="mt-1.5 max-h-40 overflow-y-auto space-y-1 pr-0.5">
                      {compatibleReplacements.map((cand) => {
                        const sockKind = cand.mountKind === 'root' ? 'octagonal' : cand.mountKind;
                        return (
                          <button
                            key={cand.id}
                            type="button"
                            data-swap-part={cand.id}
                            onClick={() => handleReplaceSelected(cand.id)}
                            className="flex w-full items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/80 px-2 py-1.5 text-left transition-colors hover:border-sky-400 hover:bg-slate-900 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-[11px] font-medium text-slate-100">
                                {cand.shortName}
                              </div>
                              <div className="text-[10px] font-mono-tabular text-slate-500">
                                {cand.code} ·{' '}
                                <span style={{ color: SOCKET_META[sockKind].colorHex }}>
                                  {SOCKET_META[sockKind].shortLabel}
                                </span>{' '}
                                · {(cand.dryMassKg / 1000).toFixed(1)}t
                              </div>
                            </div>
                            <span className="shrink-0 text-[10px] font-medium text-sky-300">
                              Swap
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-1 text-[10px] text-slate-500">
                      No other compatible parts in catalog.
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-2 text-xs text-slate-500">
                {blueprint.modules.length === 0
                  ? 'Assembly bay is empty. Click any module in the left catalog to start building.'
                  : 'Click any mounted hull module in the 3D bay to inspect, swap, rotate, mirror, or detach it.'}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* High-Res Blueprint Sheet Lightbox Modal */}
      {previewSheet && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8"
          style={{ backgroundColor: 'rgba(3, 6, 12, 0.88)' }}
          onClick={() => setPreviewSheet(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={previewSheet.title}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-slate-700 bg-[#0b1220] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-50">
                  {previewSheet.title}
                </h3>
                <p className="text-xs text-slate-400">{previewSheet.subtitle}</p>
              </div>
              <button
                type="button"
                aria-label="Close blueprint sheet"
                onClick={() => setPreviewSheet(null)}
                className="flex h-8 w-8 items-center justify-center rounded border border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center justify-center overflow-auto bg-[#e8eef5] p-4">
              <img
                src={previewSheet.image}
                alt={previewSheet.title}
                referrerPolicy="no-referrer"
                className="max-h-[76vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
