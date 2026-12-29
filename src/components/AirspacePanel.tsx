'use client';

import React, { useRef, useState } from 'react';
import { Upload, RotateCcw } from 'lucide-react';
import { DRA_ZONE_META } from '@/data/polandZones';
import { UE_CLASS_RULES } from '@/data/drones';
import { parseZonesFromFileContent } from '@/lib/zoneImporter';
import type {
  ActiveZoneEvaluation,
  AirspaceZoneFeature,
  DroneSpec,
  FactorAssessment,
  UeClass,
} from '@/types/mission';

interface AirspacePanelProps {
  activeZones: ActiveZoneEvaluation[];
  permissionsFactor: FactorAssessment;
  drone: DroneSpec;
  zonesSourceNote: string;
  zonesDatasetBadge: string;
  importedCount: number;
  onImportZones: (zones: AirspaceZoneFeature[]) => void;
  onResetImported: () => void;
}

export default function AirspacePanel({
  activeZones,
  permissionsFactor,
  drone,
  zonesSourceNote,
  zonesDatasetBadge,
  importedCount,
  onImportZones,
  onResetImported,
}: AirspacePanelProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const isUnder900g = drone.mtomGrams < 900;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseZonesFromFileContent(text, file.name);
      if (parsed.length === 0) {
        setImportMsg('Nie znaleziono poligonów stref w wybranym pliku.');
        return;
      }
      onImportZones(parsed);
      setImportMsg(`Zaimportowano ${parsed.length} stref z pliku ${file.name}.`);
    } catch {
      setImportMsg('Błąd odczytu pliku GeoJSON / KML. Sprawdź poprawność formatu.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const permColor =
    permissionsFactor.status === 'GO'
      ? 'var(--go-text)'
      : permissionsFactor.status === 'CAUTION'
        ? 'var(--caution-text)'
        : 'var(--nogo-text)';

  return (
    <div className="space-y-2.5">
      {/* Permissions summary */}
      <div
        className="mc-card p-3.5"
        style={{ borderLeft: `2px solid ${permColor}` }}
      >
        <div className="flex items-start justify-between gap-2 mb-1.5">
          <h3
            className="text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            // klasa bsp i uprawnienia pilota
          </h3>
          <span
            className="text-[10px] font-bold"
            style={{ color: permColor }}
          >
            ● [
            {permissionsFactor.status === 'GO'
              ? 'OK'
              : permissionsFactor.status === 'CAUTION'
                ? 'UWAGA'
                : 'BLOKADA'}
            ]
          </span>
        </div>
        <p className="text-xs mb-1.5 font-semibold">{permissionsFactor.summary}</p>
        <ul className="text-[11px] space-y-1" style={{ color: 'var(--text-secondary)' }}>
          {permissionsFactor.details.map((d, i) => (
            <li key={i}>- {d}</li>
          ))}
        </ul>
      </div>

      {/* Active intersecting DRA zones */}
      <div className="mc-card p-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h3
              className="text-[10px] font-bold uppercase tracking-wider flex flex-wrap items-center gap-2"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span>// aktywne strefy pażp ({activeZones.length})</span>
              <span
                className="text-[9px] font-normal px-1.5 py-0.5 rounded-[2px]"
                style={{
                  background: 'var(--bg-surface-2)',
                  color: 'var(--link)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {zonesDatasetBadge}
              </span>
            </h3>
            <p className="text-[10px] mt-1" style={{ color: 'var(--text-muted)' }}>
              masa bsp: <strong style={{ color: 'var(--text-primary)' }}>{isUnder900g ? '< 900 g' : '900 g – 25 kg'}</strong> ({drone.mtomGrams} g)
            </p>
          </div>
          <div className="flex items-center gap-1 no-print">
            <input
              ref={fileRef}
              type="file"
              accept=".geojson,.json,.kml"
              className="hidden"
              onChange={handleFile}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="mc-input px-2 py-1 text-[10px] uppercase tracking-wider flex items-center gap-1 cursor-pointer hover:border-[var(--text-primary)]"
            >
              <Upload className="w-3 h-3" />
              import kml/geojson
            </button>
            {importedCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  onResetImported();
                  setImportMsg(null);
                }}
                className="mc-input px-2 py-1 text-[10px] cursor-pointer hover:border-[var(--text-primary)]"
                title="Usuń zaimportowane strefy"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {importMsg && (
          <div
            className="mb-2.5 px-2.5 py-1.5 rounded-[2px] text-[10px]"
            style={{
              background: 'var(--bg-surface-2)',
              border: '1px solid var(--border-strong)',
              color: 'var(--link)',
            }}
          >
            › {importMsg}
          </div>
        )}

        {activeZones.length === 0 ? (
          <div
            className="p-3 rounded-[2px] text-[11px]"
            style={{
              background: 'var(--bg-surface-2)',
              border: '1px solid var(--go-border)',
              color: 'var(--go-text)',
            }}
          >
            ● Brak stref ograniczających w punkcie startu i na trasie. Wykonaj
            check-in w aplikacji DroneTower przed startem.
          </div>
        ) : (
          <div className="space-y-2">
            {activeZones.map((az) => {
              const meta = DRA_ZONE_META[az.zone.type];
              const badgeColor =
                az.status === 'NO_GO'
                  ? 'var(--nogo-text)'
                  : az.status === 'CAUTION'
                    ? 'var(--caution-text)'
                    : 'var(--go-text)';
              return (
                <div
                  key={`${az.zone.id}-${az.matchKind}`}
                  className="mc-subcard p-2.5 text-[11px] space-y-1"
                  style={{ borderLeft: `2px solid ${meta.color}` }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="text-[10px] font-bold"
                        style={{ color: meta.color }}
                      >
                        [{az.zone.type}]
                      </span>
                      <strong>{az.zone.code}</strong>
                      <span
                        className="text-[9px] uppercase"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        ({az.matchKind === 'TAKEOFF_POINT' ? 'start' : 'trasa'})
                      </span>
                    </div>
                    <span className="font-bold text-[10px]" style={{ color: badgeColor }}>
                      ● [
                      {az.status === 'NO_GO'
                        ? 'NO-GO'
                        : az.status === 'CAUTION'
                          ? 'ZGODA/WARUNKI'
                          : 'OK'}
                      ]
                    </span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    {az.appliedRule}
                  </div>
                  <div
                    className="text-[10px] flex flex-wrap gap-x-3 gap-y-0.5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <span>
                      limit:{' '}
                      {az.zone.altitudeLabel
                        ? `${az.zone.altitudeLabel} (${az.zone.lowerLimitAglM}–${az.zone.upperLimitAglM} m)`
                        : `${az.zone.lowerLimitAglM}–${az.zone.upperLimitAglM} m AGL`}
                    </span>
                    {az.zone.pansaSubtype && (
                      <span>podtyp: {az.zone.pansaSubtype}</span>
                    )}
                    <span>zarządzający: {az.zone.managerName}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <p className="mt-2.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
          {zonesSourceNote}
        </p>
      </div>

      {/* Reference Table: EU Classes */}
      <div className="mc-card p-3.5 overflow-x-auto">
        <h3
          className="text-[10px] font-bold uppercase tracking-wider mb-2"
          style={{ color: 'var(--text-secondary)' }}
        >
          // tabela klas ue (kategoria otwarta)
        </h3>
        <table className="w-full text-[10px] border-collapse min-w-[620px]">
          <thead>
            <tr
              className="text-left border-b uppercase tracking-wider"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <th className="py-1.5 pr-2">podkat.</th>
              <th className="py-1.5 pr-2">klasa</th>
              <th className="py-1.5 pr-2">zasady</th>
              <th className="py-1.5 pr-2">waga</th>
              <th className="py-1.5 pr-2">prędk.</th>
              <th className="py-1.5 pr-2">rejestracja</th>
              <th className="py-1.5">egzamin</th>
            </tr>
          </thead>
          <tbody>
            {(Object.keys(UE_CLASS_RULES) as UeClass[]).map((k) => {
              const r = UE_CLASS_RULES[k];
              const isSelected = drone.ueClass === k;
              return (
                <tr
                  key={k}
                  className="border-b last:border-b-0 align-top"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    background: isSelected ? 'var(--bg-surface-2)' : 'transparent',
                    borderLeft: isSelected ? '2px solid var(--text-primary)' : '2px solid transparent',
                  }}
                >
                  <td className="py-1.5 pr-2 pl-1.5 font-bold">{r.subcategory}</td>
                  <td className="py-1.5 pr-2 font-bold whitespace-nowrap">
                    {r.ueClass}
                    {isSelected && (
                      <span
                        className="ml-1 text-[8px] px-1 py-0.5 rounded-[1px]"
                        style={{
                          background: 'var(--accent)',
                          color: 'var(--accent-fg)',
                        }}
                      >
                        TWÓJ
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 pr-2 max-w-[240px]" style={{ color: 'var(--text-secondary)' }}>
                    {r.basicRules}
                  </td>
                  <td className="py-1.5 pr-2 whitespace-nowrap">{r.massLimit}</td>
                  <td className="py-1.5 pr-2 whitespace-nowrap">{r.maxSpeedLabel}</td>
                  <td className="py-1.5 pr-2 max-w-[140px]">{r.registrationLabel}</td>
                  <td className="py-1.5">{r.examLabel}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Reference Table: 8 DRA Zones */}
      <div className="mc-card p-3.5 overflow-x-auto">
        <h3
          className="text-[10px] font-bold uppercase tracking-wider mb-2"
          style={{ color: 'var(--text-secondary)' }}
        >
          // zasady stref geograficznych pażp (dra)
        </h3>
        <table className="w-full text-[10px] border-collapse min-w-[660px]">
          <thead>
            <tr
              className="text-left border-b uppercase tracking-wider"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <th className="py-1.5 pr-2">strefa</th>
              <th className="py-1.5 pr-2">opis</th>
              <th
                className="py-1.5 pr-2 pl-1.5"
                style={{
                  color: isUnder900g ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                &lt; 900 g {isUnder900g ? '[aktywne]' : ''}
              </th>
              <th
                className="py-1.5 pl-1.5"
                style={{
                  color: !isUnder900g ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                900 g – 25 kg {!isUnder900g ? '[aktywne]' : ''}
              </th>
            </tr>
          </thead>
          <tbody>
            {(
              ['DRA-P', 'DRA-R', 'DRA-RH', 'DRA-RM', 'DRA-RL', 'DRA-T', 'DRA-U', 'DRA-I'] as const
            ).map((t) => {
              const m = DRA_ZONE_META[t];
              return (
                <tr
                  key={t}
                  className="border-b last:border-b-0 align-top"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <td className="py-1.5 pr-2 whitespace-nowrap">
                    <span className="font-bold" style={{ color: m.color }}>
                      [{m.type}]
                    </span>
                  </td>
                  <td className="py-1.5 pr-2 max-w-[190px]" style={{ color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{m.fullName}</strong> —{' '}
                    {m.shortDesc}
                  </td>
                  <td
                    className="py-1.5 pr-2 pl-1.5 max-w-[240px]"
                    style={{
                      background: isUnder900g ? 'var(--bg-surface-2)' : 'transparent',
                      borderLeft: isUnder900g ? '1px solid var(--border-strong)' : undefined,
                    }}
                  >
                    {m.rulesUnder900g}
                  </td>
                  <td
                    className="py-1.5 pl-1.5 max-w-[240px]"
                    style={{
                      background: !isUnder900g ? 'var(--bg-surface-2)' : 'transparent',
                      borderLeft: !isUnder900g ? '1px solid var(--border-strong)' : undefined,
                    }}
                  >
                    {m.rules900gTo25kg}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
