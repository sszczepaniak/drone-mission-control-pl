'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Activity, Shield, Map as MapIcon } from 'lucide-react';
import DronePilotBar from '@/components/DronePilotBar';
import VerdictBanner from '@/components/VerdictBanner';
import TelemetryPanel from '@/components/TelemetryPanel';
import AirspacePanel from '@/components/AirspacePanel';
import MissionPlannerPanel from '@/components/MissionPlannerPanel';
import PwaStatusBanners, { usePwaState } from '@/components/PwaManager';
import type { MapTool } from '@/components/MissionMap';
import { DRONE_PRESETS, QUICK_LOCATIONS } from '@/data/drones';
import { POLAND_DEMO_ZONES } from '@/data/polandZones';
import { evaluateMission } from '@/lib/engine/missionVerdict';
import { sampleRouteForElevation } from '@/lib/engine/missionPlannerEvaluator';
import {
  fetchElevationClient,
  fetchEmiClient,
  fetchGnssClient,
  fetchKpClient,
  fetchWeatherClient,
  fetchZonesClient,
} from '@/lib/clientTelemetry';
import type {
  AirspaceZoneFeature,
  DroneSpec,
  GnssRfData,
  KpIndexData,
  LatLng,
  MissionPlan,
  PilotProfile,
  WeatherData,
} from '@/types/mission';

const MissionMap = dynamic(() => import('@/components/MissionMap'), {
  ssr: false,
  loading: () => (
    <div className="mc-card h-[460px] flex items-center justify-center text-sm opacity-70">
      Ładowanie mapy operacyjnej...
    </div>
  ),
});

type ActiveTab = 'telemetry' | 'airspace' | 'planner';

function makeDefaultWeather(lat: number, lng: number): WeatherData {
  return {
    source: 'FALLBACK',
    updatedAt: '',
    lat,
    lng,
    current: {
      temperatureC: 10,
      apparentTempC: 9,
      relativeHumidityPct: 60,
      dewPointC: 2,
      windSpeed10mMs: 3.2,
      windGusts10mMs: 5.1,
      windDirection10mDeg: 240,
      windSpeed80mMs: 4.8,
      windDirection80mDeg: 250,
      windSpeed120mMs: 5.4,
      precipitationMm: 0,
      rainMm: 0,
      snowfallMm: 0,
      visibilityM: 10000,
      weatherCode: 1,
      capeJKg: 40,
    },
    hourly: [],
  };
}

const DEFAULT_KP: KpIndexData = {
  source: 'FALLBACK',
  updatedAt: '',
  currentKp: 2.0,
  maxKpNext24h: 2.7,
  gScale: 'Spokojna',
  forecast: [],
};

const DEFAULT_GNSS: GnssRfData = {
  source: 'FALLBACK_MODEL',
  datasetDate: '—',
  updatedAt: '',
  targetH3: 'loading',
  targetScore: 0.3,
  targetLevel: 'LOW',
  totalAircraft: 0,
  badAircraft: 0,
  nearbyCells: [],
  polandCells: [],
};

const START_LOC = QUICK_LOCATIONS[0]; // Otwarty teren (Kampinos płn.)

export default function HomePage() {
  const pwa = usePwaState();
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [activeTab, setActiveTab] = useState<ActiveTab>('telemetry');
  const [mapTool, setMapTool] = useState<MapTool>('SELECT');

  const [position, setPosition] = useState<LatLng>({
    lat: START_LOC.lat,
    lng: START_LOC.lng,
  });
  const [locationName, setLocationName] = useState(START_LOC.name);

  const [drone, setDrone] = useState<DroneSpec>(() => ({
    ...(DRONE_PRESETS.find((d) => d.id === 'dji-air-3') ?? DRONE_PRESETS[0]),
  })); // DJI Air 3 (C1)
  const [pilot, setPilot] = useState<PilotProfile>({
    competency: 'A1_A3',
    isRegisteredOperator: true,
    isAuthorizedStateService: false,
    plannedAltitudeAglM: 60,
    operationRadiusM: 300,
  });

  const [baseZones, setBaseZones] = useState<AirspaceZoneFeature[]>(POLAND_DEMO_ZONES);
  const [importedZones, setImportedZones] = useState<AirspaceZoneFeature[]>([]);
  const [zonesDatasetBadge, setZonesDatasetBadge] = useState('Ładowanie bazy PAŻP...');
  const [zonesSourceNote, setZonesSourceNote] = useState(
    'Wczytywanie oficjalnych stref PAŻP DroneMap...'
  );

  const [weather, setWeather] = useState<WeatherData>(() =>
    makeDefaultWeather(START_LOC.lat, START_LOC.lng)
  );
  const [kp, setKp] = useState<KpIndexData>(DEFAULT_KP);
  const [gnss, setGnss] = useState<GnssRfData>(DEFAULT_GNSS);
  const [elevationSamples, setElevationSamples] = useState<
    { lat: number; lng: number; elevationM: number }[]
  >([]);
  const [elevationSource, setElevationSource] = useState('Oczekuje na trasę');
  const [loading, setLoading] = useState(false);
  const [elevationLoading, setElevationLoading] = useState(false);
  const [emiLoading, setEmiLoading] = useState(false);
  const [emiNote, setEmiNote] = useState<string | null>(null);

  const [missionPlan, setMissionPlan] = useState<MissionPlan>({
    name: 'Lot testowy',
    takeoff: {
      lat: START_LOC.lat,
      lng: START_LOC.lng,
      surface: 'LAUNCH_PAD',
      notes: '',
    },
    landing: {
      sameAsTakeoff: true,
      lat: START_LOC.lat,
      lng: START_LOC.lng,
      surface: 'LAUNCH_PAD',
    },
    waypoints: [],
    obstacles: [],
    crowdZones: [],
    emiSources: [],
    observer: {
      enabled: false,
      position: null,
      name: '',
      channel: 'VOICE_DIRECT',
      channelDetail: '',
      emergencyCommands: ['ZAWIS', 'LĄDUJ', 'OSOBY', 'STATEK POWIETRZNY'],
    },
    manualChecks: {},
  });

  // Sync theme attribute on <html> and browser/PWA theme-color meta tag
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const color = theme === 'dark' ? '#000000' : '#ffffff';
    let meta = document.querySelector('meta[name="theme-color"]:not([media])');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', color);
  }, [theme]);

  // Load official PAŻP zones from static JSON (keeps client bundle small)
  useEffect(() => {
    fetchZonesClient()
      .then((data) => {
        if (Array.isArray(data.zones) && data.zones.length > 0) {
          setBaseZones(data.zones);
          const cnt = data.count ?? data.zones.length;
          if (data.source === 'PANSA_KML') {
            setZonesDatasetBadge(
              `PAŻP KML ${data.datasetDate} · ${cnt.toLocaleString('pl-PL')} stref`
            );
          } else {
            setZonesDatasetBadge(`Baza demo · ${cnt} stref`);
          }
        }
        if (data.note) setZonesSourceNote(data.note);
      })
      .catch(() => {
        setZonesDatasetBadge(`Baza demo · ${POLAND_DEMO_ZONES.length} stref`);
      });
  }, []);

  const fetchTelemetry = useCallback(async (pos: LatLng) => {
    setLoading(true);
    try {
      const [wData, kpData, gData] = await Promise.all([
        fetchWeatherClient(pos.lat, pos.lng),
        fetchKpClient(),
        fetchGnssClient(pos.lat, pos.lng),
      ]);
      setWeather(wData);
      setKp(kpData);
      setGnss(gData);
    } catch {
      // Keep current/fallback telemetry visible
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTelemetry(position);
  }, [position, fetchTelemetry]);

  // Fetch terrain elevation profile when takeoff or waypoints change
  useEffect(() => {
    const timer = setTimeout(async () => {
      const samples = sampleRouteForElevation(
        missionPlan,
        pilot.plannedAltitudeAglM,
        36
      );
      if (samples.length === 0) return;
      setElevationLoading(true);
      try {
        const data = await fetchElevationClient(
          samples.map((s) => ({ lat: s.lat, lng: s.lng }))
        );
        setElevationSamples(data.points);
        setElevationSource(
          data.source === 'OPEN_METEO_ELEVATION'
            ? 'Open-Meteo Elevation (DEM)'
            : 'Teren płaski (fallback)'
        );
      } catch {
        setElevationSource('Teren płaski (fallback)');
      } finally {
        setElevationLoading(false);
      }
    }, 350);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    missionPlan.takeoff.lat,
    missionPlan.takeoff.lng,
    missionPlan.landing.sameAsTakeoff,
    missionPlan.landing.lat,
    missionPlan.landing.lng,
    missionPlan.waypoints,
    pilot.plannedAltitudeAglM,
  ]);

  const handleSelectLocation = useCallback((pos: LatLng, name: string) => {
    setPosition(pos);
    setLocationName(name);
    setMissionPlan((prev) => ({
      ...prev,
      takeoff: { ...prev.takeoff, lat: pos.lat, lng: pos.lng },
      landing: prev.landing.sameAsTakeoff
        ? { ...prev.landing, lat: pos.lat, lng: pos.lng }
        : prev.landing,
      waypoints: [],
      emiSources: prev.emiSources.filter((s) => s.source === 'MANUAL'),
    }));
  }, []);

  const handleFetchEmi = useCallback(async () => {
    setEmiLoading(true);
    setEmiNote(null);
    try {
      const data = await fetchEmiClient(
        missionPlan.takeoff.lat,
        missionPlan.takeoff.lng,
        1200
      );
      const osmItems = data.items;
      setMissionPlan((prev) => ({
        ...prev,
        emiSources: [
          ...prev.emiSources.filter((s) => s.source === 'MANUAL'),
          ...osmItems,
        ],
      }));
      setEmiNote(data.note);
    } catch {
      setEmiNote('Błąd pobierania danych EMI z Overpass API.');
    } finally {
      setEmiLoading(false);
    }
  }, [missionPlan.takeoff.lat, missionPlan.takeoff.lng]);

  const handleMapClick = useCallback(
    (latlng: LatLng) => {
      if (activeTab !== 'planner' || mapTool === 'SELECT') {
        handleSelectLocation(
          latlng,
          `Punkt na mapie (${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)})`
        );
        return;
      }
      if (mapTool === 'TAKEOFF') {
        setPosition(latlng);
        setLocationName(
          `Start (${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)})`
        );
        setMissionPlan((prev) => ({
          ...prev,
          takeoff: { ...prev.takeoff, lat: latlng.lat, lng: latlng.lng },
          landing: prev.landing.sameAsTakeoff
            ? { ...prev.landing, lat: latlng.lat, lng: latlng.lng }
            : prev.landing,
        }));
      } else if (mapTool === 'LANDING') {
        setMissionPlan((prev) => ({
          ...prev,
          landing: {
            ...prev.landing,
            sameAsTakeoff: false,
            lat: latlng.lat,
            lng: latlng.lng,
          },
        }));
      } else if (mapTool === 'WAYPOINT') {
        setMissionPlan((prev) => {
          const idx = prev.waypoints.length + 1;
          return {
            ...prev,
            waypoints: [
              ...prev.waypoints,
              {
                id: `wp-${Date.now()}-${idx}`,
                lat: latlng.lat,
                lng: latlng.lng,
                altitudeAglM: pilot.plannedAltitudeAglM,
                label: `WP${idx}`,
              },
            ],
          };
        });
      } else if (mapTool === 'OBSTACLE') {
        setMissionPlan((prev) => {
          const idx = prev.obstacles.length + 1;
          return {
            ...prev,
            obstacles: [
              ...prev.obstacles,
              {
                id: `obs-${Date.now()}-${idx}`,
                lat: latlng.lat,
                lng: latlng.lng,
                heightM: 25,
                type: 'BUILDING',
                label: `Przeszkoda #${idx}`,
              },
            ],
          };
        });
      } else if (mapTool === 'CROWD') {
        setMissionPlan((prev) => {
          const idx = prev.crowdZones.length + 1;
          return {
            ...prev,
            crowdZones: [
              ...prev.crowdZones,
              {
                id: `crowd-${Date.now()}-${idx}`,
                lat: latlng.lat,
                lng: latlng.lng,
                radiusM: 60,
                type: 'POSSIBLE_PEDESTRIANS',
                label: `Strefa piesza #${idx}`,
              },
            ],
          };
        });
      } else if (mapTool === 'EMI') {
        setMissionPlan((prev) => {
          const idx = prev.emiSources.length + 1;
          return {
            ...prev,
            emiSources: [
              ...prev.emiSources,
              {
                id: `emi-manual-${Date.now()}-${idx}`,
                type: 'BTS_MAST',
                label: `Maszt / źródło EMI #${idx}`,
                lat: latlng.lat,
                lng: latlng.lng,
                radiusM: 50,
                source: 'MANUAL',
              },
            ],
          };
        });
      } else if (mapTool === 'OBSERVER') {
        setMissionPlan((prev) => ({
          ...prev,
          observer: {
            ...prev.observer,
            enabled: true,
            position: latlng,
            name: prev.observer.name || 'Obserwator 1',
          },
        }));
      }
    },
    [activeTab, mapTool, pilot.plannedAltitudeAglM, handleSelectLocation]
  );

  const allZones = useMemo(
    () => [...baseZones, ...importedZones],
    [baseZones, importedZones]
  );

  const evaluation = useMemo(
    () =>
      evaluateMission({
        position,
        drone,
        pilot,
        weather,
        kp,
        gnss,
        zones: allZones,
        missionPlan,
        elevationSamples,
      }),
    [position, drone, pilot, weather, kp, gnss, allZones, missionPlan, elevationSamples]
  );

  const permissionsFactor = evaluation.factors.find(
    (f) => f.id === 'permissions'
  )!;

  return (
    <main className="min-h-screen px-3 sm:px-5 py-3 sm:py-4 max-w-[1600px] mx-auto space-y-3.5">
      <DronePilotBar
        position={position}
        locationName={locationName}
        onSelectLocation={handleSelectLocation}
        drone={drone}
        onChangeDrone={setDrone}
        pilot={pilot}
        onChangePilot={setPilot}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        loading={loading}
        onRefresh={() => fetchTelemetry(position)}
        pwa={pwa}
      />

      <PwaStatusBanners pwa={pwa} />

      <VerdictBanner evaluation={evaluation} locationName={locationName} />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left: Interactive Map */}
        <div className="xl:col-span-7 xl:sticky xl:top-4">
          <MissionMap
            position={position}
            zones={allZones}
            gnssCells={gnss.polandCells}
            missionPlan={missionPlan}
            weather={weather}
            rangeBudget={evaluation.missionPlanEval.rangeBudget}
            droneMtOMGrams={drone.mtomGrams}
            plannerActive={activeTab === 'planner'}
            mapTool={mapTool}
            onChangeMapTool={setMapTool}
            onMapClick={handleMapClick}
            onUndoWaypoint={() =>
              setMissionPlan((prev) => ({
                ...prev,
                waypoints: prev.waypoints.slice(0, -1),
              }))
            }
            onClearRoute={() =>
              setMissionPlan((prev) => ({ ...prev, waypoints: [] }))
            }
            onFetchEmi={handleFetchEmi}
            emiLoading={emiLoading}
            theme={theme}
          />
        </div>

        {/* Right: Tabbed Operational Panels */}
        <div className="xl:col-span-5 space-y-3">
          {/* Tabs */}
          <div className="mc-card p-1 grid grid-cols-3 gap-1 no-print">
            {(
              [
                { id: 'telemetry', label: 'Warunki & GNSS', Icon: Activity },
                { id: 'airspace', label: 'Strefy & Klasy', Icon: Shield },
                { id: 'planner', label: 'Planer misji', Icon: MapIcon },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveTab(id);
                    if (id === 'planner' && mapTool === 'SELECT') {
                      setMapTool('WAYPOINT');
                    }
                  }}
                  className="px-2 py-1.5 rounded-[2px] text-[10px] uppercase tracking-wider font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                  style={{
                    background: active ? 'var(--accent)' : 'transparent',
                    color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                    border: active ? '1px solid var(--accent)' : '1px solid transparent',
                  }}
                >
                  <Icon className="w-3 h-3" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>

          {activeTab === 'telemetry' && (
            <TelemetryPanel
              factors={evaluation.factors}
              hourlyWindows={evaluation.hourlyWindows}
            />
          )}

          {activeTab === 'airspace' && (
            <AirspacePanel
              activeZones={evaluation.activeZones}
              permissionsFactor={permissionsFactor}
              drone={drone}
              zonesSourceNote={zonesSourceNote}
              zonesDatasetBadge={zonesDatasetBadge}
              importedCount={importedZones.length}
              onImportZones={(z) => setImportedZones((prev) => [...prev, ...z])}
              onResetImported={() => setImportedZones([])}
            />
          )}

          {activeTab === 'planner' && (
            <MissionPlannerPanel
              missionPlan={missionPlan}
              onChangePlan={setMissionPlan}
              evaluation={evaluation.missionPlanEval}
              elevationSource={elevationSource}
              elevationLoading={elevationLoading}
              onFetchEmi={handleFetchEmi}
              emiLoading={emiLoading}
              emiNote={emiNote}
            />
          )}
        </div>
      </div>

      <footer
        className="text-center text-[10px] pt-2 pb-4"
        style={{ color: 'var(--text-muted)' }}
      >
        DMC // PL · open-meteo · noaa swpc · gpsjam.org · pażp kml · przed lotem sprawdź{' '}
        <strong style={{ color: 'var(--text-secondary)' }}>DroneTower</strong>
      </footer>
    </main>
  );
}
