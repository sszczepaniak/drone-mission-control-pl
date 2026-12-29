'use client';

import React, { useState } from 'react';
import {
  Trash2,
  Save,
  FolderOpen,
  Download,
  Printer,
  Zap,
} from 'lucide-react';
import TerminalSelect from '@/components/TerminalSelect';
import type {
  ElevationPoint,
  MissionPlan,
  MissionPlanEvaluation,
  SurfaceType,
} from '@/types/mission';

interface MissionPlannerPanelProps {
  missionPlan: MissionPlan;
  onChangePlan: (next: MissionPlan) => void;
  evaluation: MissionPlanEvaluation;
  elevationSource: string;
  elevationLoading: boolean;
  onFetchEmi: () => void;
  emiLoading: boolean;
  emiNote: string | null;
}

const STORAGE_KEY = 'drone-mission-control-saved-v1';

const SURFACE_OPTIONS: { value: SurfaceType; label: string; warn?: boolean }[] = [
  { value: 'LAUNCH_PAD', label: 'Mata startowa / lądowisko' },
  { value: 'PAVED', label: 'Utwardzona (asfalt / beton)' },
  { value: 'GRASS', label: 'Trawa (krótka, sucha)' },
  { value: 'SAND_DUST', label: 'Piasek / szuter / kurz [RYZYKO]', warn: true },
];

export default function MissionPlannerPanel({
  missionPlan,
  onChangePlan,
  evaluation,
  elevationSource,
  elevationLoading,
  onFetchEmi,
  emiLoading,
  emiNote,
}: MissionPlannerPanelProps) {
  const [newCmd, setNewCmd] = useState('');
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const completedCount = evaluation.checklist.filter(
    (c) => c.checked && c.autoStatus !== 'BLOCK'
  ).length;
  const totalCount = evaluation.checklist.length;
  const pct = Math.round((completedCount / Math.max(1, totalCount)) * 100);

  const handleSaveLocal = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(missionPlan));
      setSaveMsg('Misja zapisana lokalnie w przeglądarce.');
    } catch {
      setSaveMsg('Nie udało się zapisać misji (localStorage).');
    }
  };

  const handleLoadLocal = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        setSaveMsg('Brak zapisanej misji w przeglądarce.');
        return;
      }
      const parsed = JSON.parse(raw) as MissionPlan;
      onChangePlan(parsed);
      setSaveMsg(`Wczytano misję: ${parsed.name}`);
    } catch {
      setSaveMsg('Błąd odczytu zapisanej misji.');
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      missionPlan,
      evaluationSummary: {
        status: evaluation.status,
        routeDistanceM: evaluation.routeDistanceM,
        rangeBudget: evaluation.rangeBudget,
        maxEffectiveAglM: evaluation.maxEffectiveAglM,
        checklist: evaluation.checklist,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `misja-${missionPlan.name.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase() || 'bsp'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderElevationSvg = (points: ElevationPoint[]) => {
    if (points.length < 2) {
      return (
        <div
          className="h-24 rounded-[2px] flex items-center justify-center text-[10px]"
          style={{
            background: 'var(--bg-surface-2)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-muted)',
          }}
        >
          dodaj co najmniej 1 punkt trasy na mapie, aby wyznaczyć profil terenu
        </div>
      );
    }

    const width = 620;
    const height = 156;
    const padL = 42;
    const padR = 16;
    const padT = 18;
    const padB = 26;

    const maxDist = Math.max(1, points[points.length - 1].distanceM);
    const minElev = Math.min(...points.map((p) => p.groundElevationM)) - 10;
    const maxElev = Math.max(
      ...points.map((p) => Math.max(p.flightAltitudeAmslM, p.groundElevationM + 125))
    );
    const span = Math.max(20, maxElev - minElev);

    const sx = (d: number) => padL + (d / maxDist) * (width - padL - padR);
    const sy = (e: number) => padT + (1 - (e - minElev) / span) * (height - padT - padB);

    const groundPath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.distanceM).toFixed(1)} ${sy(p.groundElevationM).toFixed(1)}`)
      .join(' ');
    const groundArea = `${groundPath} L ${sx(maxDist).toFixed(1)} ${height - padB} L ${padL} ${height - padB} Z`;

    const ceilingPath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.distanceM).toFixed(1)} ${sy(p.groundElevationM + 120).toFixed(1)}`)
      .join(' ');

    const flightPath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.distanceM).toFixed(1)} ${sy(p.flightAltitudeAmslM).toFixed(1)}`)
      .join(' ');

    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto rounded-[2px]"
        style={{
          background: 'var(--bg-surface-2)',
          border: '1px solid var(--border-subtle)',
          color: 'var(--text-primary)',
        }}
      >
        <path d={groundArea} fill="rgba(161, 161, 170, 0.2)" />
        <path d={groundPath} fill="none" stroke="#71717a" strokeWidth="1.5" />
        <path
          d={ceilingPath}
          fill="none"
          stroke="#ef4444"
          strokeWidth="1.2"
          strokeDasharray="4 4"
        />
        <path d={flightPath} fill="none" stroke="currentColor" strokeWidth="2" />
        {points
          .filter((p) => p.exceeds120m || p.terrainCollision)
          .map((p, i) => (
            <circle
              key={i}
              cx={sx(p.distanceM)}
              cy={sy(p.flightAltitudeAmslM)}
              r="3.5"
              fill="#ef4444"
            />
          ))}
        <text x={padL - 5} y={padT + 4} textAnchor="end" fontSize="9" fill="#71717a">
          {Math.round(maxElev)}m
        </text>
        <text x={padL - 5} y={height - padB} textAnchor="end" fontSize="9" fill="#71717a">
          {Math.round(minElev)}m
        </text>
        <text x={padL} y={height - 8} fontSize="9" fill="#71717a">
          0 m
        </text>
        <text x={width - padR} y={height - 8} textAnchor="end" fontSize="9" fill="#71717a">
          {Math.round(maxDist)} m
        </text>
        <text x={width - padR} y={padT + 10} textAnchor="end" fontSize="9" fill="#ef4444">
          limit 120 m AGL
        </text>
      </svg>
    );
  };

  return (
    <div className="space-y-2.5">
      {/* Header & Save/Export */}
      <div className="mc-card p-3">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="flex-1">
            <label
              className="block text-[9px] uppercase tracking-wider mb-1"
              style={{ color: 'var(--text-muted)' }}
            >
              nazwa misji
            </label>
            <input
              type="text"
              value={missionPlan.name}
              onChange={(e) =>
                onChangePlan({ ...missionPlan, name: e.target.value })
              }
              className="mc-input w-full sm:max-w-sm px-2.5 py-1 text-xs font-bold"
              placeholder="np. inspekcja / lot o świcie"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1 no-print">
            <button
              type="button"
              onClick={handleSaveLocal}
              className="mc-input px-2 py-1 text-[10px] uppercase flex items-center gap-1 cursor-pointer hover:border-[var(--text-primary)]"
            >
              <Save className="w-3 h-3" /> zapisz
            </button>
            <button
              type="button"
              onClick={handleLoadLocal}
              className="mc-input px-2 py-1 text-[10px] uppercase flex items-center gap-1 cursor-pointer hover:border-[var(--text-primary)]"
            >
              <FolderOpen className="w-3 h-3" /> wczytaj
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="mc-input px-2 py-1 text-[10px] uppercase flex items-center gap-1 cursor-pointer hover:border-[var(--text-primary)]"
            >
              <Download className="w-3 h-3" /> json
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="mc-input px-2 py-1 text-[10px] uppercase flex items-center gap-1 cursor-pointer hover:border-[var(--text-primary)]"
            >
              <Printer className="w-3 h-3" /> pdf
            </button>
          </div>
        </div>
        {saveMsg && (
          <p className="text-[10px] mt-1.5" style={{ color: 'var(--link)' }}>
            › {saveMsg}
          </p>
        )}
      </div>

      {/* Interactive 8-point Pre-Flight Checklist */}
      <div className="mc-card p-3.5">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <h3
            className="text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            // check-lista przedstartowa
          </h3>
          <span className="text-[11px] font-bold">
            {completedCount}/{totalCount} [{pct}%]
          </span>
        </div>
        <div
          className="h-[3px] w-full overflow-hidden mb-3"
          style={{ background: 'var(--bg-surface-3)' }}
        >
          <div
            className="h-full transition-all"
            style={{
              width: `${pct}%`,
              background: pct === 100 ? 'var(--go-text)' : 'var(--text-primary)',
            }}
          />
        </div>

        <div className="space-y-1.5">
          {evaluation.checklist.map((item) => {
            const statusColor =
              item.autoStatus === 'BLOCK'
                ? 'var(--nogo-text)'
                : item.autoStatus === 'WARN'
                  ? 'var(--caution-text)'
                  : 'var(--go-text)';

            return (
              <label
                key={item.id}
                className="mc-subcard p-2.5 flex items-start gap-2.5 cursor-pointer"
                style={{
                  borderLeft:
                    item.autoStatus === 'BLOCK'
                      ? '2px solid var(--nogo-text)'
                      : undefined,
                }}
              >
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) =>
                    onChangePlan({
                      ...missionPlan,
                      manualChecks: {
                        ...missionPlan.manualChecks,
                        [item.id]: e.target.checked,
                      },
                    })
                  }
                  className="mt-0.5 w-3.5 h-3.5 shrink-0"
                />
                <div className="flex-1 min-w-0 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{item.title}</span>
                    <span
                      className="text-[9px] font-bold shrink-0"
                      style={{ color: statusColor }}
                    >
                      ● [
                      {item.autoStatus === 'BLOCK'
                        ? 'BLOKADA'
                        : item.autoStatus === 'WARN'
                          ? 'UWAGA'
                          : item.autoStatus === 'OK'
                            ? 'OK'
                            : 'WERYF.'}
                      ]
                    </span>
                  </div>
                  <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {item.description}
                  </p>
                  <p className="text-[10px] mt-0.5" style={{ color: statusColor }}>
                    › {item.autoMessage}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Takeoff/Landing surface + Range & Energy Budget */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <div className="mc-card p-3 space-y-2 text-[11px]">
          <h3
            className="text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            // start i lądowanie
          </h3>
          <div>
            <label
              className="block text-[9px] uppercase mb-1"
              style={{ color: 'var(--text-muted)' }}
            >
              nawierzchnia startu (T)
            </label>
            <TerminalSelect
              ariaLabel="Nawierzchnia startu"
              value={missionPlan.takeoff.surface}
              onChange={(val) =>
                onChangePlan({
                  ...missionPlan,
                  takeoff: {
                    ...missionPlan.takeoff,
                    surface: val as SurfaceType,
                  },
                })
              }
              options={SURFACE_OPTIONS}
            />
          </div>
          <label className="flex items-center gap-1.5 cursor-pointer text-[10px]">
            <input
              type="checkbox"
              checked={missionPlan.landing.sameAsTakeoff}
              onChange={(e) =>
                onChangePlan({
                  ...missionPlan,
                  landing: {
                    ...missionPlan.landing,
                    sameAsTakeoff: e.target.checked,
                  },
                })
              }
            />
            <span>lądowanie w punkcie startu (RTH)</span>
          </label>
          {!missionPlan.landing.sameAsTakeoff && (
            <div>
              <label
                className="block text-[9px] uppercase mb-1"
                style={{ color: 'var(--text-muted)' }}
              >
                nawierzchnia lądowania (L)
              </label>
              <TerminalSelect
                ariaLabel="Nawierzchnia lądowania"
                value={missionPlan.landing.surface}
                onChange={(val) =>
                  onChangePlan({
                    ...missionPlan,
                    landing: {
                      ...missionPlan.landing,
                      surface: val as SurfaceType,
                    },
                  })
                }
                options={SURFACE_OPTIONS}
              />
            </div>
          )}
          {evaluation.surfaceWarnings.map((w, i) => (
            <div
              key={i}
              className="p-2 rounded-[2px] text-[10px]"
              style={{
                background: 'var(--caution-bg)',
                border: '1px solid var(--caution-border)',
                color: 'var(--caution-text)',
              }}
            >
              ! {w}
            </div>
          ))}
        </div>

        <div className="mc-card p-3 space-y-2 text-[11px]">
          <h3
            className="text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            // zasięg i energia (rth)
          </h3>
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <div className="mc-subcard p-2">
              <div style={{ color: 'var(--text-muted)' }}>katalogowy</div>
              <div className="font-bold text-xs">
                {(evaluation.rangeBudget.catalogMaxRangeM / 1000).toFixed(2)} km
              </div>
            </div>
            <div className="mc-subcard p-2">
              <div style={{ color: 'var(--text-muted)' }}>pogodowy</div>
              <div className="font-bold text-xs">
                {(evaluation.rangeBudget.weatherAdjustedMaxRangeM / 1000).toFixed(2)} km
              </div>
            </div>
            <div className="mc-subcard p-2">
              <div style={{ color: 'var(--text-muted)' }}>trasa</div>
              <div className="font-bold text-xs">
                {evaluation.rangeBudget.routeTotalDistanceM} m
              </div>
            </div>
            <div className="mc-subcard p-2">
              <div style={{ color: 'var(--text-muted)' }}>zużycie bat.</div>
              <div
                className="font-bold text-xs"
                style={{
                  color:
                    evaluation.rangeBudget.status === 'NO_GO'
                      ? 'var(--nogo-text)'
                      : evaluation.rangeBudget.status === 'CAUTION'
                        ? 'var(--caution-text)'
                        : 'var(--go-text)',
                }}
              >
                {evaluation.rangeBudget.estimatedBatteryUsedPct}%
              </div>
            </div>
          </div>
          <div className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
            temp: −{evaluation.rangeBudget.batteryDeratingPct}% · wiatr: −
            {evaluation.rangeBudget.headwindPenaltyPct}% · rezerwa:{' '}
            {evaluation.rangeBudget.reservePct}%
          </div>
          <p className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
            {evaluation.rangeBudget.message}
          </p>
        </div>
      </div>

      {/* Terrain Elevation Profile */}
      <div className="mc-card p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3
            className="text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            // profil terenu vs 120 m agl
          </h3>
          <span className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
            {elevationLoading
              ? 'pobieram dem...'
              : `min ${evaluation.minEffectiveAglM}m / max ${evaluation.maxEffectiveAglM}m · ${elevationSource}`}
          </span>
        </div>
        {renderElevationSvg(evaluation.elevationProfile)}
      </div>

      {/* Waypoints / Obstacles / Crowd / EMI lists */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
        {/* Waypoints */}
        <div className="mc-card p-3 space-y-1.5">
          <h4
            className="text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            // punkty trasy ({missionPlan.waypoints.length})
          </h4>
          {missionPlan.waypoints.length === 0 ? (
            <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              wybierz <strong>+ trasa</strong> nad mapą i klikaj punkty lotu.
            </p>
          ) : (
            <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
              {missionPlan.waypoints.map((wp, idx) => (
                <div
                  key={wp.id}
                  className="mc-subcard px-2 py-1 flex items-center justify-between gap-2"
                >
                  <span className="font-bold">WP{idx + 1}</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={5}
                      max={150}
                      value={wp.altitudeAglM}
                      onChange={(e) => {
                        const next = missionPlan.waypoints.map((w) =>
                          w.id === wp.id
                            ? { ...w, altitudeAglM: Number(e.target.value) }
                            : w
                        );
                        onChangePlan({ ...missionPlan, waypoints: next });
                      }}
                      className="mc-input w-14 px-1.5 py-0.5 text-[10px] text-right"
                    />
                    <span className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
                      m
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChangePlan({
                          ...missionPlan,
                          waypoints: missionPlan.waypoints.filter((w) => w.id !== wp.id),
                        })
                      }
                      className="cursor-pointer opacity-70 hover:opacity-100"
                    >
                      <Trash2 className="w-3 h-3" style={{ color: 'var(--nogo-text)' }} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* VLOS Obstacles */}
        <div className="mc-card p-3 space-y-1.5">
          <h4
            className="text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            // przeszkody vlos ({missionPlan.obstacles.length})
          </h4>
          {missionPlan.obstacles.length === 0 ? (
            <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              użyj <strong>+ przeszkoda</strong>, aby oznaczyć drzewa / budynki.
            </p>
          ) : (
            <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
              {missionPlan.obstacles.map((obs) => (
                <div
                  key={obs.id}
                  className="mc-subcard px-2 py-1 flex items-center justify-between gap-2"
                >
                  <span className="truncate text-[10px]">{obs.label}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min={2}
                      max={300}
                      value={obs.heightM}
                      onChange={(e) =>
                        onChangePlan({
                          ...missionPlan,
                          obstacles: missionPlan.obstacles.map((o) =>
                            o.id === obs.id ? { ...o, heightM: Number(e.target.value) } : o
                          ),
                        })
                      }
                      className="mc-input w-12 px-1 py-0.5 text-[10px] text-right"
                    />
                    <span className="text-[9px]">m</span>
                    <button
                      type="button"
                      onClick={() =>
                        onChangePlan({
                          ...missionPlan,
                          obstacles: missionPlan.obstacles.filter((o) => o.id !== obs.id),
                        })
                      }
                      className="cursor-pointer opacity-70 hover:opacity-100"
                    >
                      <Trash2 className="w-3 h-3" style={{ color: 'var(--nogo-text)' }} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Uninvolved people */}
        <div className="mc-card p-3 space-y-2">
          <h4
            className="text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            // osoby postronne ({missionPlan.crowdZones.length})
          </h4>
          {missionPlan.crowdZones.length === 0 ? (
            <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              użyj <strong>+ osoby</strong>, aby oznaczyć pieszych lub zgromadzenia.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {missionPlan.crowdZones.map((cz) => (
                <div
                  key={cz.id}
                  className="mc-subcard px-2 py-1.5 flex items-center justify-between gap-2"
                >
                  <TerminalSelect
                    compact
                    ariaLabel="Typ strefy osób"
                    className="flex-1 min-w-0"
                    value={cz.type}
                    onChange={(val) =>
                      onChangePlan({
                        ...missionPlan,
                        crowdZones: missionPlan.crowdZones.map((x) =>
                          x.id === cz.id
                            ? { ...x, type: val as typeof cz.type }
                            : x
                        ),
                      })
                    }
                    options={[
                      { value: 'POSSIBLE_PEDESTRIANS', label: 'Możliwi piesi', warn: true },
                      { value: 'CROWD_GATHERING', label: 'Zgromadzenie [ZAKAZ]', danger: true },
                    ]}
                  />
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      type="number"
                      min={10}
                      max={500}
                      value={cz.radiusM}
                      onChange={(e) =>
                        onChangePlan({
                          ...missionPlan,
                          crowdZones: missionPlan.crowdZones.map((x) =>
                            x.id === cz.id ? { ...x, radiusM: Number(e.target.value) } : x
                          ),
                        })
                      }
                      className="mc-input w-12 px-1 py-0.5 text-[10px] text-right"
                    />
                    <span className="text-[9px]">m</span>
                    <button
                      type="button"
                      onClick={() =>
                        onChangePlan({
                          ...missionPlan,
                          crowdZones: missionPlan.crowdZones.filter((x) => x.id !== cz.id),
                        })
                      }
                      className="cursor-pointer opacity-70 hover:opacity-100"
                    >
                      <Trash2 className="w-3 h-3" style={{ color: 'var(--nogo-text)' }} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div
            className="p-2 rounded-[2px] text-[10px]"
            style={{
              background: 'var(--bg-surface-2)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            procedura: przy pojawieniu się osób postronnych jak najszybciej je omiń z bezpiecznym dystansem lub wyląduj.
          </div>
        </div>

        {/* EMI Sources */}
        <div className="mc-card p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <h4
              className="text-[10px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              // źródła emi ({missionPlan.emiSources.length})
            </h4>
            <button
              type="button"
              onClick={onFetchEmi}
              disabled={emiLoading}
              className="mc-input px-2 py-0.5 text-[9px] uppercase tracking-wider flex items-center gap-1 cursor-pointer no-print hover:border-[var(--text-primary)]"
            >
              <Zap className="w-3 h-3" />
              {emiLoading ? '...' : 'osm'}
            </button>
          </div>
          {emiNote && (
            <p className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
              › {emiNote}
            </p>
          )}
          {missionPlan.emiSources.length > 0 && (
            <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
              {missionPlan.emiSources.map((src) => (
                <div
                  key={src.id}
                  className="mc-subcard px-2 py-1 flex items-center justify-between gap-2 text-[10px]"
                >
                  <span className="truncate">
                    · {src.label}{' '}
                    <span className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
                      [{src.source === 'OSM_OVERPASS' ? 'osm' : 'ręczne'}]
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangePlan({
                        ...missionPlan,
                        emiSources: missionPlan.emiSources.filter((s) => s.id !== src.id),
                      })
                    }
                    className="cursor-pointer opacity-70 hover:opacity-100 shrink-0"
                  >
                    <Trash2 className="w-3 h-3" style={{ color: 'var(--nogo-text)' }} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Observer Protocol */}
      <div className="mc-card p-3 space-y-2.5 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <h3
            className="text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            // komunikacja z obserwatorem
          </h3>
          <label className="flex items-center gap-1.5 cursor-pointer text-[10px]">
            <input
              type="checkbox"
              checked={missionPlan.observer.enabled}
              onChange={(e) =>
                onChangePlan({
                  ...missionPlan,
                  observer: { ...missionPlan.observer, enabled: e.target.checked },
                })
              }
            />
            lot z obserwatorem
          </label>
        </div>

        {missionPlan.observer.enabled && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="block text-[9px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
                imię / kryptonim
              </label>
              <input
                type="text"
                value={missionPlan.observer.name}
                onChange={(e) =>
                  onChangePlan({
                    ...missionPlan,
                    observer: { ...missionPlan.observer, name: e.target.value },
                  })
                }
                placeholder="obserwator-1"
                className="mc-input w-full px-2 py-1.5 text-[11px]"
              />
            </div>
            <div>
              <label className="block text-[9px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
                kanał łączności
              </label>
              <TerminalSelect
                ariaLabel="Kanał łączności z obserwatorem"
                value={missionPlan.observer.channel}
                onChange={(val) =>
                  onChangePlan({
                    ...missionPlan,
                    observer: {
                      ...missionPlan.observer,
                      channel: val as MissionPlan['observer']['channel'],
                    },
                  })
                }
                options={[
                  { value: 'VOICE_DIRECT', label: 'Głosowy bezpośredni' },
                  { value: 'PMR_RADIO', label: 'Krótkofalówka / PMR' },
                  { value: 'INTERCOM', label: 'Interkom / headset' },
                  { value: 'PHONE_HEADSET', label: 'Telefon / słuchawka' },
                ]}
              />
            </div>
            <div>
              <label className="block text-[9px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
                szczegóły (np. PMR CH 4)
              </label>
              <input
                type="text"
                value={missionPlan.observer.channelDetail}
                onChange={(e) =>
                  onChangePlan({
                    ...missionPlan,
                    observer: {
                      ...missionPlan.observer,
                      channelDetail: e.target.value,
                    },
                  })
                }
                placeholder="kanał / numer"
                className="mc-input w-full px-2 py-1.5 text-[11px]"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-[9px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
                komendy awaryjne
              </label>
              <div className="flex flex-wrap gap-1 mb-1.5">
                {missionPlan.observer.emergencyCommands.map((cmd, i) => (
                  <span
                    key={`${cmd}-${i}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] text-[10px] font-bold"
                    style={{
                      background: 'var(--bg-surface-2)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-strong)',
                    }}
                  >
                    [{cmd}]
                    <button
                      type="button"
                      onClick={() =>
                        onChangePlan({
                          ...missionPlan,
                          observer: {
                            ...missionPlan.observer,
                            emergencyCommands: missionPlan.observer.emergencyCommands.filter(
                              (_, idx) => idx !== i
                            ),
                          },
                        })
                      }
                      className="cursor-pointer ml-0.5 opacity-60 hover:opacity-100"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-1">
                <input
                  type="text"
                  value={newCmd}
                  onChange={(e) => setNewCmd(e.target.value)}
                  placeholder="dodaj komendę (np. STOP, OSOBY)..."
                  className="mc-input flex-1 px-2 py-1 text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = newCmd.trim().toUpperCase();
                    if (!trimmed) return;
                    onChangePlan({
                      ...missionPlan,
                      observer: {
                        ...missionPlan.observer,
                        emergencyCommands: [
                          ...missionPlan.observer.emergencyCommands,
                          trimmed,
                        ],
                      },
                    });
                    setNewCmd('');
                  }}
                  className="mc-input px-2.5 py-1 text-[10px] uppercase font-bold cursor-pointer hover:border-[var(--text-primary)]"
                >
                  dodaj
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
