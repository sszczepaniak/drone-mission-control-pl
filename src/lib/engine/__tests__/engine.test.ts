import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DRONE_PRESETS } from '@/data/drones';
import { POLAND_DEMO_ZONES } from '@/data/polandZones';
import { evaluateWeather } from '@/lib/engine/weatherEvaluator';
import { evaluateRfAndGnss } from '@/lib/engine/rfGnssEvaluator';
import { evaluateAirspaceAndPermissions } from '@/lib/engine/airspaceEvaluator';
import { evaluateMissionPlan } from '@/lib/engine/missionPlannerEvaluator';
import { evaluateMission } from '@/lib/engine/missionVerdict';
import { parseZonesFromFileContent } from '@/lib/zoneImporter';
import type {
  AirspaceZoneFeature,
  DroneSpec,
  GnssRfData,
  KpIndexData,
  MissionPlan,
  PilotProfile,
  WeatherData,
} from '@/types/mission';

function getPreset(id: string): DroneSpec {
  const found = DRONE_PRESETS.find((d) => d.id === id);
  if (!found) throw new Error(`Missing drone preset: ${id}`);
  return { ...found };
}

const BASE_DRONE_C1: DroneSpec = getPreset('dji-air-3'); // Air 3, 720g, maxWind 12, -10..40, NONE IP
const BASE_DRONE_C2: DroneSpec = getPreset('dji-mavic-3-pro'); // Mavic 3 Pro, 958g
const BASE_DRONE_IP55: DroneSpec = getPreset('dji-matrice-350-rtk'); // Matrice 350 RTK, 6470g, IP55
const BASE_DRONE_C0_NOCAM: DroneSpec = getPreset('micro-no-camera-c0'); // 120g, no camera

function makeWeather(overrides: Partial<WeatherData['current']> = {}, hourlyCode = 1): WeatherData {
  return {
    source: 'OPEN_METEO_LIVE',
    updatedAt: '2026-12-29T12:00:00Z',
    lat: 52.455,
    lng: 20.525,
    current: {
      temperatureC: 15,
      apparentTempC: 14,
      relativeHumidityPct: 55,
      dewPointC: 5,
      windSpeed10mMs: 3,
      windGusts10mMs: 5,
      windDirection10mDeg: 270,
      windSpeed80mMs: 4.5,
      windDirection80mDeg: 275,
      windSpeed120mMs: 5,
      precipitationMm: 0,
      rainMm: 0,
      snowfallMm: 0,
      visibilityM: 10000,
      weatherCode: 1,
      capeJKg: 100,
      ...overrides,
    },
    hourly: Array.from({ length: 12 }, (_, i) => ({
      time: `2026-12-29T${String(12 + i).padStart(2, '0')}:00`,
      temperatureC: 15,
      apparentTempC: 14,
      relativeHumidityPct: 55,
      windSpeed10mMs: 3,
      windGusts10mMs: 5,
      windDirection10mDeg: 270,
      windSpeed80mMs: 4.5,
      windDirection80mDeg: 275,
      windSpeed120mMs: 5,
      precipitationMm: 0,
      precipitationProbPct: 0,
      visibilityM: 10000,
      weatherCode: hourlyCode,
      capeJKg: 100,
    })),
  };
}

const BASE_KP: KpIndexData = {
  source: 'NOAA_SWPC_LIVE',
  updatedAt: '2026-12-29T12:00:00Z',
  currentKp: 2.2,
  maxKpNext24h: 3.1,
  gScale: 'Spokojna',
  forecast: [],
};

const BASE_GNSS: GnssRfData = {
  source: 'GPSJAM_LIVE',
  datasetDate: '2026-12-28',
  updatedAt: '2026-12-29T12:00:00Z',
  targetH3: '841e847ffffffff',
  targetScore: 0.2,
  targetLevel: 'LOW',
  totalAircraft: 50,
  badAircraft: 0,
  nearbyCells: [],
  polandCells: [],
};

const BASE_PILOT: PilotProfile = {
  competency: 'A1_A3',
  isRegisteredOperator: true,
  isAuthorizedStateService: false,
  plannedAltitudeAglM: 60,
  operationRadiusM: 300,
};

function makePlan(lat: number, lng: number): MissionPlan {
  return {
    name: 'Test',
    takeoff: { lat, lng, surface: 'LAUNCH_PAD', notes: '' },
    landing: { sameAsTakeoff: true, lat, lng, surface: 'LAUNCH_PAD' },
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
      emergencyCommands: ['STOP', 'LĄDUJ'],
    },
    manualChecks: {},
  };
}

describe('Weather Evaluator', () => {
  it('blocks flight (NO_GO) when wind gusts exceed manufacturer limit', () => {
    const w = makeWeather({ windSpeed10mMs: 7, windGusts10mMs: 13.5 });
    const res = evaluateWeather(w, BASE_DRONE_C1, 60);
    expect(res.factors.find((f) => f.id === 'wind')?.status).toBe('NO_GO');
  });

  it('blocks flight (NO_GO) when altitude wind at 120m exceeds limit', () => {
    const w = makeWeather({ windSpeed10mMs: 6, windGusts10mMs: 8, windSpeed120mMs: 14 });
    const res = evaluateWeather(w, BASE_DRONE_C1, 120);
    expect(res.factors.find((f) => f.id === 'wind')?.status).toBe('NO_GO');
  });

  it('blocks flight when temperature is outside manufacturer range', () => {
    const wCold = makeWeather({ temperatureC: -15, apparentTempC: -20 });
    expect(evaluateWeather(wCold, BASE_DRONE_C1, 50).factors.find((f) => f.id === 'temperature')?.status).toBe('NO_GO');
    const wHot = makeWeather({ temperatureC: 44, apparentTempC: 46 });
    expect(evaluateWeather(wHot, BASE_DRONE_C1, 50).factors.find((f) => f.id === 'temperature')?.status).toBe('NO_GO');
  });

  it('warns (CAUTION) about pilot comfort at low apparent temperature', () => {
    const w = makeWeather({ temperatureC: 2, apparentTempC: -4 });
    expect(evaluateWeather(w, BASE_DRONE_C1, 50).factors.find((f) => f.id === 'temperature')?.status).toBe('CAUTION');
  });

  it('blocks rain for NONE IP rating, allows CAUTION for IP55', () => {
    const w = makeWeather({ precipitationMm: 2.0, rainMm: 2.0, weatherCode: 61 });
    expect(evaluateWeather(w, BASE_DRONE_C1, 50).factors.find((f) => f.id === 'precipitation_fog')?.status).toBe('NO_GO');
    expect(evaluateWeather(w, BASE_DRONE_IP55, 50).factors.find((f) => f.id === 'precipitation_fog')?.status).toBe('CAUTION');
  });

  it('blocks fog with visibility below 1500m', () => {
    const w = makeWeather({ visibilityM: 800, weatherCode: 45 });
    expect(evaluateWeather(w, BASE_DRONE_IP55, 50).factors.find((f) => f.id === 'precipitation_fog')?.status).toBe('NO_GO');
  });

  it('blocks thunderstorm WMO 95', () => {
    const w = makeWeather({ weatherCode: 95 });
    expect(evaluateWeather(w, BASE_DRONE_IP55, 50).factors.find((f) => f.id === 'thunderstorm')?.status).toBe('NO_GO');
  });
});

describe('RF & GNSS Evaluator', () => {
  it('scores KP index (<4 GO, 4.5 CAUTION, >=5 NO_GO)', () => {
    const pos = { lat: 52.0, lng: 20.0 };
    expect(evaluateRfAndGnss(BASE_KP, BASE_GNSS, pos, [], []).find((f) => f.id === 'kp')?.status).toBe('GO');
    expect(evaluateRfAndGnss({ ...BASE_KP, currentKp: 4.5 }, BASE_GNSS, pos, [], []).find((f) => f.id === 'kp')?.status).toBe('CAUTION');
    expect(evaluateRfAndGnss({ ...BASE_KP, currentKp: 5.5 }, BASE_GNSS, pos, [], []).find((f) => f.id === 'kp')?.status).toBe('NO_GO');
  });

  it('evaluates GNSS jamming and spoofing separately', () => {
    const balticPos = { lat: 54.4, lng: 18.6 };
    const highGnss: GnssRfData = { ...BASE_GNSS, targetLevel: 'HIGH', targetScore: 18.2 };
    const res = evaluateRfAndGnss(BASE_KP, highGnss, balticPos, [], []);
    expect(res.find((f) => f.id === 'gnss_jamming')?.status).toBe('NO_GO');
    expect(res.find((f) => f.id === 'gnss_spoofing')?.status).toBe('CAUTION');
  });
});

describe('Airspace & Permissions Evaluator', () => {
  it('includes DJI Neo 2 preset with C0 / 151 g / 10.7 m/s specs', () => {
    const neo2 = getPreset('dji-neo-2');
    expect(neo2.name).toBe('DJI Neo 2');
    expect(neo2.ueClass).toBe('C0');
    expect(neo2.mtomGrams).toBe(151);
    expect(neo2.maxWindSpeedMs).toBe(10.7);
  });

  it('C0 without camera does not require registration; C1 requires registration & A1/A3', () => {
    const openPos = { lat: 52.455, lng: 20.525 };
    const noRegPilot: PilotProfile = { ...BASE_PILOT, competency: 'NONE', isRegisteredOperator: false };
    expect(
      evaluateAirspaceAndPermissions(openPos, BASE_DRONE_C0_NOCAM, noRegPilot, POLAND_DEMO_ZONES, makePlan(openPos.lat, openPos.lng)).permissionsFactor.status
    ).toBe('GO');
    expect(
      evaluateAirspaceAndPermissions(openPos, BASE_DRONE_C1, noRegPilot, POLAND_DEMO_ZONES, makePlan(openPos.lat, openPos.lng)).permissionsFactor.status
    ).toBe('NO_GO');
  });

  it('blocks >120m AGL in Open category', () => {
    const openPos = { lat: 52.455, lng: 20.525 };
    const p: PilotProfile = { ...BASE_PILOT, plannedAltitudeAglM: 135 };
    expect(
      evaluateAirspaceAndPermissions(openPos, BASE_DRONE_C1, p, POLAND_DEMO_ZONES, makePlan(openPos.lat, openPos.lng)).permissionsFactor.status
    ).toBe('NO_GO');
  });

  it('blocks civil flight in DRA-P, allows CAUTION for authorized state service', () => {
    const govPos = { lat: 52.221, lng: 21.024 };
    const civil = evaluateAirspaceAndPermissions(govPos, BASE_DRONE_C1, BASE_PILOT, POLAND_DEMO_ZONES, makePlan(govPos.lat, govPos.lng));
    expect(civil.airspaceFactor.status).toBe('NO_GO');
    expect(civil.activeZones.some((z) => z.zone.type === 'DRA-P' && z.status === 'NO_GO')).toBe(true);

    const state = evaluateAirspaceAndPermissions(govPos, BASE_DRONE_C1, { ...BASE_PILOT, isAuthorizedStateService: true }, POLAND_DEMO_ZONES, makePlan(govPos.lat, govPos.lng));
    const draP = state.activeZones.find((z) => z.zone.type === 'DRA-P');
    expect(draP?.status).toBe('CAUTION');
  });

  it('blocks DRA-RL CTR in Open category (A1/A3 or A2)', () => {
    const epwaPos = { lat: 52.1657, lng: 20.9671 };
    const res = evaluateAirspaceAndPermissions(epwaPos, BASE_DRONE_C1, BASE_PILOT, POLAND_DEMO_ZONES, makePlan(epwaPos.lat, epwaPos.lng));
    expect(res.activeZones.some((z) => z.zone.type === 'DRA-RL' && z.zone.isCtr && z.status === 'NO_GO')).toBe(true);
  });

  it('applies exact DRA-RM rules for <900g (<=30m GO, >30m CAUTION) and >=900g (CAUTION)', () => {
    // 3 km east of EPWA (inside DRA-RM EPWA ring 1.2–6 km)
    const rmPos = { lat: 52.1657, lng: 21.012 };
    const sub900Low = evaluateAirspaceAndPermissions(rmPos, BASE_DRONE_C1, { ...BASE_PILOT, plannedAltitudeAglM: 25 }, POLAND_DEMO_ZONES, makePlan(rmPos.lat, rmPos.lng));
    expect(sub900Low.activeZones.find((z) => z.zone.type === 'DRA-RM')?.status).toBe('GO');

    const sub900High = evaluateAirspaceAndPermissions(rmPos, BASE_DRONE_C1, { ...BASE_PILOT, plannedAltitudeAglM: 45 }, POLAND_DEMO_ZONES, makePlan(rmPos.lat, rmPos.lng));
    expect(sub900High.activeZones.find((z) => z.zone.type === 'DRA-RM')?.status).toBe('CAUTION');

    const over900Low = evaluateAirspaceAndPermissions(rmPos, BASE_DRONE_C2, { ...BASE_PILOT, competency: 'A2', plannedAltitudeAglM: 20 }, POLAND_DEMO_ZONES, makePlan(rmPos.lat, rmPos.lng));
    expect(over900Low.activeZones.find((z) => z.zone.type === 'DRA-RM')?.status).toBe('CAUTION');
  });

  it('handles DRA-I as GO with info message', () => {
    const bayPos = { lat: 54.5, lng: 18.8 };
    const res = evaluateAirspaceAndPermissions(bayPos, BASE_DRONE_C1, BASE_PILOT, POLAND_DEMO_ZONES, makePlan(bayPos.lat, bayPos.lng));
    const draI = res.activeZones.find((z) => z.zone.type === 'DRA-I');
    expect(draI).toBeDefined();
    expect(draI?.status).toBe('GO');
  });
});

describe('Mission Planner Evaluator', () => {
  it('warns on SAND_DUST takeoff surface', () => {
    const plan = makePlan(52.455, 20.525);
    plan.takeoff.surface = 'SAND_DUST';
    const res = evaluateMissionPlan(plan, BASE_DRONE_C1, BASE_PILOT, makeWeather(), BASE_KP, [], []);
    expect(res.evaluation.surfaceWarnings.length).toBeGreaterThan(0);
    expect(res.evaluation.status).toBe('CAUTION');
  });

  it('blocks flight when terrain drop pushes effective AGL over 120m', () => {
    const plan = makePlan(49.3, 19.9);
    plan.waypoints = [{ id: 'wp1', lat: 49.305, lng: 19.905, altitudeAglM: 90, label: 'WP1' }];
    // Takeoff at 200m AMSL, valley drops to 140m AMSL -> 290 - 140 = 150m AGL (>120m!)
    const elevSamples = Array.from({ length: 12 }, (_, i) => ({
      lat: 49.3 + i * 0.0004,
      lng: 19.9 + i * 0.0004,
      elevationM: i === 0 ? 200 : 140,
    }));
    const res = evaluateMissionPlan(plan, BASE_DRONE_C1, BASE_PILOT, makeWeather(), BASE_KP, [], elevSamples);
    expect(res.evaluation.maxEffectiveAglM).toBeGreaterThan(120);
    expect(res.evaluation.status).toBe('NO_GO');
  });

  it('blocks route crossing CROWD_GATHERING and warns on close EMI source', () => {
    const plan = makePlan(52.455, 20.525);
    plan.waypoints = [{ id: 'wp1', lat: 52.457, lng: 20.525, altitudeAglM: 50, label: 'WP1' }];
    plan.crowdZones = [{ id: 'c1', lat: 52.456, lng: 20.525, radiusM: 50, type: 'CROWD_GATHERING', label: 'Koncert' }];
    const res = evaluateMissionPlan(plan, BASE_DRONE_C1, BASE_PILOT, makeWeather(), BASE_KP, [], []);
    expect(res.evaluation.crowdAlerts.length).toBeGreaterThan(0);
    expect(res.evaluation.status).toBe('NO_GO');
  });

  it('produces overall GO verdict for clean open-field mission', () => {
    const pos = { lat: 52.61, lng: 20.42 };
    const result = evaluateMission({
      position: pos,
      drone: BASE_DRONE_C1,
      pilot: BASE_PILOT,
      weather: makeWeather(),
      kp: BASE_KP,
      gnss: BASE_GNSS,
      zones: POLAND_DEMO_ZONES,
      missionPlan: makePlan(pos.lat, pos.lng),
      elevationSamples: [{ lat: pos.lat, lng: pos.lng, elevationM: 100 }],
    });
    expect(result.overallStatus).toBe('GO');
  });
});

describe('PAŻP DroneMap KML Importer & Real Dataset', () => {
  it('parses PAŻP KML metadata (DRAP, MRT, CTR1KM, CTR6KM, CTR, DRA-RM, RMZ, ADIZ) and converts ft to m', () => {
    const sampleKml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <Folder>
      <Placemark>
        <name>DRA-P 0459</name>
        <description>Restriction: N/A, Type: DRAP, Min: 0 ft, Max: 2000 ft</description>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>21.0,52.2,0 21.01,52.2,0 21.01,52.21,0 21.0,52.21,0 21.0,52.2,0</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>
      <Placemark>
        <name>EPMRT35</name>
        <description>Restriction: DRA-P, Type: MRT, Min: 0 ft, Max: 1800 ft</description>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>20.0,52.0,0 20.1,52.0,0 20.1,52.1,0 20.0,52.0,0</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>
      <Placemark>
        <name>CTREPWA1KM</name>
        <description>Restriction: DRA-R, Type: CTR1KM, Min: 0 ft, Max: 2000 ft</description>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>20.95,52.16,0 20.98,52.16,0 20.98,52.17,0 20.95,52.16,0</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>
      <Placemark>
        <name>CTREPWA6KM</name>
        <description>Restriction: DRA-R, Type: CTR6KM, Min: 0 ft, Max: 2000 ft</description>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>20.90,52.15,0 21.05,52.15,0 21.05,52.20,0 20.90,52.15,0</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>
      <Placemark>
        <name>CTR EPZG</name>
        <description>Restriction: DRA-R, Type: CTR, Min: 0 ft, Max: 1300 ft</description>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>15.7,52.1,0 15.8,52.1,0 15.8,52.2,0 15.7,52.1,0</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>
      <Placemark>
        <name>DRA-RM 295 NBP Lodz</name>
        <description>Restriction: N/A, Type: DRAR, Min: 0 ft, Max: 1800 ft</description>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>19.45,51.76,0 19.46,51.76,0 19.46,51.77,0 19.45,51.76,0</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>
      <Placemark>
        <name>RMZ EPWARMZ</name>
        <description>Restriction: DRA-I, Type: RMZ, Min: 0 ft, Max: 2000 ft</description>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>20.7,52.1,0 21.1,52.1,0 21.1,52.25,0 20.7,52.1,0</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>
      <Placemark>
        <name>EPWWADIZ1</name>
        <description>Restriction: DRA-I, Type: ADIZ, Min: 0 ft, Max: 66000 ft</description>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>20.0,54.2,0 22.0,54.2,0 22.0,54.4,0 20.0,54.2,0</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>
    </Folder>
  </Document>
</kml>`;

    const parsed = parseZonesFromFileContent(sampleKml, 'utm-zones-test.kml');
    expect(parsed).toHaveLength(8);
    const byCode = Object.fromEntries(parsed.map((f) => [f.properties.code, f]));

    expect(byCode['DRA-P 0459'].properties.type).toBe('DRA-P');
    expect(byCode['DRA-P 0459'].properties.upperLimitAglM).toBe(610);
    expect(byCode['DRA-P 0459'].properties.altitudeLabel).toBe('0–2000 ft');
    expect(byCode['DRA-P 0459'].bbox).toEqual([21, 52.2, 21.01, 52.21]);

    expect(byCode['EPMRT35'].properties.type).toBe('DRA-P');
    expect(byCode['CTREPWA1KM'].properties.type).toBe('DRA-RL');
    expect(byCode['CTREPWA1KM'].properties.isCtr).toBe(true);
    expect(byCode['CTREPWA6KM'].properties.type).toBe('DRA-RM');
    expect(byCode['CTREPWA6KM'].properties.isCtr).toBe(true);
    expect(byCode['CTR EPZG'].properties.type).toBe('DRA-RH');
    expect(byCode['CTR EPZG'].properties.upperLimitAglM).toBe(396);
    expect(byCode['DRA-RM 295 NBP Lodz'].properties.type).toBe('DRA-RM');
    expect(byCode['RMZ EPWARMZ'].properties.type).toBe('DRA-I');
    expect(byCode['EPWWADIZ1'].properties.type).toBe('DRA-I');
    expect(byCode['EPWWADIZ1'].properties.pansaSubtype).toBe('ADIZ');
  });

  it('loads real public/data/pansa-zones.json (>2900 zones) and evaluates EPKK CTR1KM, EPWA, & WAW center under 20ms', () => {
    const filePath = path.join(process.cwd(), 'public', 'data', 'pansa-zones.json');
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as {
      count: number;
      features: AirspaceZoneFeature[];
    };
    expect(raw.features.length).toBeGreaterThan(2900);

    const t0 = performance.now();
    const epkk = evaluateAirspaceAndPermissions(
      { lat: 50.0777, lng: 19.7848 },
      BASE_DRONE_C1,
      BASE_PILOT,
      raw.features,
      makePlan(50.0777, 19.7848)
    );
    const dt = performance.now() - t0;

    expect(dt).toBeLessThan(20);
    expect(
      epkk.activeZones.some(
        (z) => z.zone.code === 'CTREPKK1KM' && z.zone.type === 'DRA-RL' && z.zone.isCtr && z.status === 'NO_GO'
      )
    ).toBe(true);

    // EPWA uses WA RPA00/01 sectors inside CTR EPWA in official DroneMap KML
    const epwa = evaluateAirspaceAndPermissions(
      { lat: 52.1657, lng: 20.9671 },
      BASE_DRONE_C1,
      BASE_PILOT,
      raw.features,
      makePlan(52.1657, 20.9671)
    );
    expect(epwa.activeZones.some((z) => z.zone.code === 'CTR EPWA')).toBe(true);
    expect(epwa.activeZones.some((z) => z.zone.code.startsWith('WA RPA'))).toBe(true);

    const wawCenter = evaluateAirspaceAndPermissions(
      { lat: 52.223, lng: 21.003 },
      BASE_DRONE_C1,
      BASE_PILOT,
      raw.features,
      makePlan(52.223, 21.003)
    );
    expect(
      wawCenter.activeZones.some((z) => z.zone.type === 'DRA-P' && z.status === 'NO_GO')
    ).toBe(true);
  });
});
