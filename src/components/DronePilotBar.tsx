'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  LocateFixed,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Sun,
  Moon,
  RefreshCw,
} from 'lucide-react';
import { DRONE_PRESETS, QUICK_LOCATIONS, UE_CLASS_RULES } from '@/data/drones';
import TerminalSelect from '@/components/TerminalSelect';
import { PwaInstallButton, type PwaState } from '@/components/PwaManager';
import { searchGeocodeClient } from '@/lib/clientTelemetry';
import type {
  DroneSpec,
  GeocodeResult,
  IpRating,
  LatLng,
  PilotCompetency,
  PilotProfile,
  UeClass,
} from '@/types/mission';

interface DronePilotBarProps {
  position: LatLng;
  locationName: string;
  onSelectLocation: (pos: LatLng, name: string) => void;
  drone: DroneSpec;
  onChangeDrone: (d: DroneSpec) => void;
  pilot: PilotProfile;
  onChangePilot: (p: PilotProfile) => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  loading: boolean;
  onRefresh: () => void;
  pwa?: PwaState;
}

const UE_CLASSES: UeClass[] = [
  'C0',
  'C1',
  'C2',
  'C3',
  'C4',
  'LEGACY_SUB250',
  'LEGACY_25KG',
];

const IP_RATINGS: IpRating[] = ['NONE', 'IP43', 'IP45', 'IP54', 'IP55'];

export default function DronePilotBar({
  position,
  locationName,
  onSelectLocation,
  drone,
  onChangeDrone,
  pilot,
  onChangePilot,
  theme,
  onToggleTheme,
  loading,
  onRefresh,
  pwa,
}: DronePilotBarProps) {
  const [query, setQuery] = useState(locationName);
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [searching, setSearching] = useState(false);
  const [showDroneEditor, setShowDroneEditor] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(locationName);
  }, [locationName]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearching(true);
    try {
      const data = await searchGeocodeClient(trimmed);
      const list = data.results;
      setResults(list);
      setShowDropdown(true);
      if (list.length === 1 && list[0].source === 'COORDINATES') {
        onSelectLocation(
          { lat: list[0].lat, lng: list[0].lng },
          list[0].displayName
        );
        setShowDropdown(false);
      }
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleGeolocate = () => {
    setGpsError(null);
    if (!navigator.geolocation) {
      setGpsError('Przeglądarka nie obsługuje geolokalizacji GPS.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        onSelectLocation({ lat, lng }, `Moja pozycja (${lat}, ${lng})`);
      },
      () => {
        setGpsError('Brak zgody na odczyt lokalizacji GPS.');
      },
      { timeout: 8000 }
    );
  };

  return (
    <header className="mc-card p-3 no-print">
      {/* Row 1: Terminal Wordmark, Search, Theme & Refresh */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="flex items-center justify-between lg:justify-start gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5">
            <div
              className="px-2 py-1.5 text-[11px] font-bold tracking-widest rounded-[2px]"
              style={{
                background: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              DMC
            </div>
            <div>
              <h1 className="text-xs font-bold tracking-wider uppercase leading-tight">
                Drone Mission Control // PL
              </h1>
              <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                meteo · kp · gnss/rf · pażp dra · planer
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 lg:hidden">
            {pwa && <PwaInstallButton pwa={pwa} compact />}
            <button
              onClick={onRefresh}
              disabled={loading}
              className="mc-input px-2 py-1.5 text-xs hover:opacity-80 cursor-pointer"
              title="Odśwież telemetrię"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onToggleTheme}
              className="mc-input px-2 py-1.5 text-xs hover:opacity-80 cursor-pointer"
              title={theme === 'dark' ? 'Tryb jasny (czarno na białym)' : 'Tryb ciemny (czarny)'}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Location search */}
        <div className="relative flex-1 min-w-0" ref={dropdownRef}>
          <form onSubmit={handleSearch} className="flex gap-1">
            <div className="relative flex-1">
              <Search
                className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => results.length > 0 && setShowDropdown(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setShowDropdown(false);
                }}
                placeholder="miasto, dzielnica, adres lub lat, lng..."
                className="mc-input w-full pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-3 py-1.5 rounded-[2px] text-[11px] font-bold uppercase tracking-wider cursor-pointer shrink-0 transition"
              style={{
                background: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              {searching ? '...' : 'Sprawdź'}
            </button>
            <button
              type="button"
              onClick={handleGeolocate}
              className="mc-input px-2 py-1.5 text-xs hover:opacity-80 cursor-pointer shrink-0"
              title="Użyj bieżącej lokalizacji GPS"
            >
              <LocateFixed className="w-3.5 h-3.5" />
            </button>
          </form>

          {gpsError && (
            <p className="text-[10px] mt-1" style={{ color: 'var(--nogo-text)' }}>
              ! {gpsError}
            </p>
          )}

          {showDropdown && results.length > 0 && (
            <div
              className="absolute z-[1300] left-0 right-0 mt-1 rounded-[2px] overflow-hidden"
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-strong)',
              }}
            >
              {results.map((r, i) => (
                <button
                  key={`${r.lat}-${r.lng}-${i}`}
                  type="button"
                  onClick={() => {
                    onSelectLocation({ lat: r.lat, lng: r.lng }, r.displayName);
                    setShowDropdown(false);
                  }}
                  className="w-full text-left px-2.5 py-2 text-[11px] cursor-pointer border-b last:border-b-0 flex items-center justify-between gap-2 transition hover:bg-[var(--bg-surface-2)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <span className="truncate flex items-center gap-1.5 min-w-0">
                    <span style={{ color: 'var(--text-muted)' }}>›</span>
                    <span className="truncate">{r.displayName}</span>
                  </span>
                  <span className="text-[10px] shrink-0" style={{ color: 'var(--link)' }}>
                    {r.lat.toFixed(4)}, {r.lng.toFixed(4)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Desktop actions */}
        <div className="hidden lg:flex items-center gap-1.5 shrink-0">
          <div
            className="text-[11px] px-2 py-1.5 rounded-[2px]"
            style={{
              background: 'var(--bg-surface-2)',
              color: 'var(--link)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {position.lat.toFixed(5)}, {position.lng.toFixed(5)}
          </div>
          <button
            onClick={onRefresh}
            disabled={loading}
            className="mc-input px-2 py-1.5 text-xs hover:opacity-80 cursor-pointer"
            title="Odśwież telemetrię pogodową, Kp i GNSS"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={onToggleTheme}
            className="mc-input px-2.5 py-1.5 text-[10px] uppercase tracking-wider hover:opacity-80 cursor-pointer flex items-center gap-1.5"
            title="Przełącz tryb ciemny (czarny) / jasny (biały)"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5" />
                <span>jasny</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5" />
                <span>ciemny</span>
              </>
            )}
          </button>
          {pwa && <PwaInstallButton pwa={pwa} />}
        </div>
      </div>

      {/* Quick location chips */}
      <div className="flex flex-wrap items-center gap-1 mt-2.5">
        <span className="text-[10px] uppercase tracking-wider mr-1" style={{ color: 'var(--text-muted)' }}>
          presety:
        </span>
        {QUICK_LOCATIONS.map((loc) => (
          <button
            key={loc.id}
            type="button"
            onClick={() => onSelectLocation({ lat: loc.lat, lng: loc.lng }, loc.name)}
            className="px-2 py-0.5 rounded-[2px] text-[10px] cursor-pointer transition flex items-center gap-1.5 hover:border-[var(--text-primary)]"
            style={{
              background: 'var(--bg-surface-2)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
            title={loc.subtitle}
          >
            <span>{loc.name}</span>
            {loc.badge && (
              <span
                className="text-[9px] font-bold"
                style={{
                  color:
                    loc.badge === 'DRA-P' || loc.badge === 'CTR'
                      ? 'var(--nogo-text)'
                      : loc.badge === 'OPEN'
                        ? 'var(--go-text)'
                        : 'var(--caution-text)',
                }}
              >
                [{loc.badge}]
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Row 2: Drone, Pilot, Altitude */}
      <div
        className="grid grid-cols-1 md:grid-cols-12 gap-2.5 mt-2.5 pt-2.5 border-t"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        {/* Drone Preset */}
        <div className="md:col-span-4 flex flex-col gap-1">
          <label className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            bsp · {drone.ueClass} · {drone.mtomGrams} g
          </label>
          <div className="flex gap-1">
            <TerminalSelect
              ariaLabel="Model BSP"
              className="flex-1 min-w-0"
              value={DRONE_PRESETS.some((p) => p.id === drone.id) ? drone.id : 'custom'}
              onChange={(val) => {
                const found = DRONE_PRESETS.find((p) => p.id === val);
                if (found) onChangeDrone({ ...found });
              }}
              options={[
                ...DRONE_PRESETS.map((p) => ({
                  value: p.id,
                  label: p.name,
                  meta: `${p.ueClass} · ${p.mtomGrams}g · ${p.maxWindSpeedMs}m/s`,
                })),
                ...(!DRONE_PRESETS.some((p) => p.id === drone.id)
                  ? [{ value: 'custom', label: 'Profil własny', meta: drone.ueClass }]
                  : []),
              ]}
            />
            <button
              type="button"
              onClick={() => setShowDroneEditor((v) => !v)}
              className="mc-input px-2 py-1 text-[11px] flex items-center gap-0.5 cursor-pointer shrink-0"
              title="Edytuj parametry z instrukcji producenta BSP"
            >
              <SlidersHorizontal className="w-3 h-3" />
              {showDroneEditor ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          </div>
        </div>

        {/* Pilot Competency */}
        <div className="md:col-span-3 flex flex-col gap-1">
          <label className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            uprawnienia pilota
          </label>
          <TerminalSelect
            ariaLabel="Uprawnienia pilota"
            value={pilot.competency}
            onChange={(val) =>
              onChangePilot({
                ...pilot,
                competency: val as PilotCompetency,
              })
            }
            options={[
              { value: 'NONE', label: 'Brak certyfikatu', meta: 'C0 / <250g' },
              { value: 'A1_A3', label: 'Otwarta A1/A3', meta: 'online' },
              { value: 'A2', label: 'Otwarta A2', meta: '+ A1/A3' },
              { value: 'SPECIFIC', label: 'Kategoria szczególna', meta: 'NSTS/STS/SORA' },
            ]}
          />
        </div>

        {/* Altitude Slider */}
        <div className="md:col-span-3 flex flex-col gap-1">
          <label className="text-[10px] uppercase tracking-wider flex justify-between" style={{ color: 'var(--text-muted)' }}>
            <span>wysokość agl</span>
            <span
              className="font-bold"
              style={{
                color:
                  pilot.plannedAltitudeAglM > 120
                    ? 'var(--nogo-text)'
                    : pilot.plannedAltitudeAglM > 30
                      ? 'var(--caution-text)'
                      : 'var(--go-text)',
              }}
            >
              {pilot.plannedAltitudeAglM} m
            </span>
          </label>
          <input
            type="range"
            min={5}
            max={150}
            step={5}
            value={pilot.plannedAltitudeAglM}
            onChange={(e) =>
              onChangePilot({
                ...pilot,
                plannedAltitudeAglM: Number(e.target.value),
              })
            }
            className="w-full cursor-pointer mt-1"
          />
        </div>

        {/* Registration & state service checkboxes */}
        <div className="md:col-span-2 flex flex-col justify-center gap-1 text-[10px]">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={pilot.isRegisteredOperator}
              onChange={(e) =>
                onChangePilot({
                  ...pilot,
                  isRegisteredOperator: e.target.checked,
                })
              }
            />
            <span>Rejestracja operatora</span>
          </label>
          <label
            className="flex items-center gap-1.5 cursor-pointer"
            title="Wyłączenie w strefie DRA-P dotyczy wyłącznie uprawnionych służb państwowych"
          >
            <input
              type="checkbox"
              checked={pilot.isAuthorizedStateService}
              onChange={(e) =>
                onChangePilot({
                  ...pilot,
                  isAuthorizedStateService: e.target.checked,
                })
              }
            />
            <span style={{ color: 'var(--text-secondary)' }}>Służba państw. (DRA-P)</span>
          </label>
        </div>
      </div>

      {/* Expandable custom DroneSpec editor */}
      {showDroneEditor && (
        <div
          className="mt-2.5 p-3 rounded-[2px] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-[11px]"
          style={{
            background: 'var(--bg-surface-2)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-[9px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
              Klasa UE
            </label>
            <TerminalSelect
              ariaLabel="Klasa UE"
              value={drone.ueClass}
              onChange={(val) =>
                onChangeDrone({
                  ...drone,
                  id: 'custom',
                  ueClass: val as UeClass,
                  isPreset: false,
                })
              }
              options={UE_CLASSES.map((c) => ({
                value: c,
                label: c,
                meta: UE_CLASS_RULES[c].massLimit,
              }))}
            />
          </div>
          <div>
            <label className="block text-[9px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
              Masa MTOM (g)
            </label>
            <input
              type="number"
              value={drone.mtomGrams}
              min={10}
              max={25000}
              onChange={(e) =>
                onChangeDrone({
                  ...drone,
                  id: 'custom',
                  mtomGrams: Math.max(10, Number(e.target.value)),
                  isPreset: false,
                })
              }
              className="mc-input w-full px-2 py-1 text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[9px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
              Maks. wiatr (m/s)
            </label>
            <input
              type="number"
              step={0.5}
              min={1}
              max={30}
              value={drone.maxWindSpeedMs}
              onChange={(e) =>
                onChangeDrone({
                  ...drone,
                  id: 'custom',
                  maxWindSpeedMs: Math.max(1, Number(e.target.value)),
                  isPreset: false,
                })
              }
              className="mc-input w-full px-2 py-1 text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[9px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
              Temp. min (°C)
            </label>
            <input
              type="number"
              value={drone.minTempC}
              onChange={(e) =>
                onChangeDrone({
                  ...drone,
                  id: 'custom',
                  minTempC: Number(e.target.value),
                  isPreset: false,
                })
              }
              className="mc-input w-full px-2 py-1 text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[9px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
              Temp. maks (°C)
            </label>
            <input
              type="number"
              value={drone.maxTempC}
              onChange={(e) =>
                onChangeDrone({
                  ...drone,
                  id: 'custom',
                  maxTempC: Number(e.target.value),
                  isPreset: false,
                })
              }
              className="mc-input w-full px-2 py-1 text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[9px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
              Klasa IP
            </label>
            <TerminalSelect
              ariaLabel="Klasa IP"
              value={drone.ipRating}
              onChange={(val) =>
                onChangeDrone({
                  ...drone,
                  id: 'custom',
                  ipRating: val as IpRating,
                  isPreset: false,
                })
              }
              options={IP_RATINGS.map((ip) => ({
                value: ip,
                label: ip === 'NONE' ? 'Brak IP' : ip,
                warn: ip === 'NONE',
              }))}
            />
          </div>
          <div>
            <label className="block text-[9px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
              Zasięg katalog. (m)
            </label>
            <input
              type="number"
              step={100}
              min={100}
              value={drone.maxRangeMeters}
              onChange={(e) =>
                onChangeDrone({
                  ...drone,
                  id: 'custom',
                  maxRangeMeters: Math.max(100, Number(e.target.value)),
                  isPreset: false,
                })
              }
              className="mc-input w-full px-2 py-1 text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[9px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
              Czas lotu (min)
            </label>
            <input
              type="number"
              min={3}
              max={120}
              value={drone.maxFlightTimeMin}
              onChange={(e) =>
                onChangeDrone({
                  ...drone,
                  id: 'custom',
                  maxFlightTimeMin: Math.max(3, Number(e.target.value)),
                  isPreset: false,
                })
              }
              className="mc-input w-full px-2 py-1 text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[9px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
              Maks. prędk. (m/s)
            </label>
            <input
              type="number"
              min={5}
              max={50}
              value={drone.maxFlightSpeedMs}
              onChange={(e) =>
                onChangeDrone({
                  ...drone,
                  id: 'custom',
                  maxFlightSpeedMs: Math.max(5, Number(e.target.value)),
                  isPreset: false,
                })
              }
              className="mc-input w-full px-2 py-1 text-[11px]"
            />
          </div>
          <label className="flex items-center gap-1.5 pt-4 cursor-pointer text-[10px]">
            <input
              type="checkbox"
              checked={drone.hasCameraOrSensor}
              onChange={(e) =>
                onChangeDrone({
                  ...drone,
                  id: 'custom',
                  hasCameraOrSensor: e.target.checked,
                  isPreset: false,
                })
              }
            />
            <span>Kamera / czujnik</span>
          </label>
        </div>
      )}
    </header>
  );
}
