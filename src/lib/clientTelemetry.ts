import { cellToBoundary, cellToLatLng, gridDisk, latLngToCell } from 'h3-js';
import { POLAND_DEMO_ZONES } from '@/data/polandZones';
import type {
  AirspaceZoneFeature,
  ElevationResponse,
  EmiSource,
  EmiSourceType,
  GeocodeResult,
  GnssHexCell,
  GnssRfData,
  GnssRiskLevel,
  HourlyWeatherSlot,
  KpForecastPoint,
  KpIndexData,
  WeatherData,
} from '@/types/mission';

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const H3_RES = 4;
const WEATHER_CACHE_KEY = 'dmc-cache-weather-v1';
const KP_CACHE_KEY = 'dmc-cache-kp-v1';

function saveLocalCache<T>(key: string, value: T) {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function readLocalCache<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

// ---------- Geocode ----------

function parseCoordinatesInput(raw: string): { lat: number; lng: number } | null {
  const trimmed = raw.trim();

  // Decimal degrees: "52.2297, 21.0122" or "52.2297 21.0122"
  const ddMatch = trimmed.match(
    /^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/
  );
  if (ddMatch) {
    const lat = Number(ddMatch[1]);
    const lng = Number(ddMatch[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { lat, lng };
    }
  }

  // DMS: 52°13'47"N 21°00'44"E
  const dmsRegex =
    /(\d{1,3})[°\s]+(\d{1,2})['′\s]+(\d{1,2}(?:\.\d+)?)["″\s]*([NSns])[,\s]+(\d{1,3})[°\s]+(\d{1,2})['′\s]+(\d{1,2}(?:\.\d+)?)["″\s]*([EWew])/;
  const dmsMatch = trimmed.match(dmsRegex);
  if (dmsMatch) {
    let lat =
      Number(dmsMatch[1]) +
      Number(dmsMatch[2]) / 60 +
      Number(dmsMatch[3]) / 3600;
    if (dmsMatch[4].toUpperCase() === 'S') lat = -lat;
    let lng =
      Number(dmsMatch[5]) +
      Number(dmsMatch[6]) / 60 +
      Number(dmsMatch[7]) / 3600;
    if (dmsMatch[8].toUpperCase() === 'W') lng = -lng;
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }
  }

  return null;
}

export async function searchGeocodeClient(
  q: string
): Promise<{ results: GeocodeResult[]; error?: string }> {
  const trimmed = q.trim();
  if (!trimmed) return { results: [] };

  const parsed = parseCoordinatesInput(trimmed);
  if (parsed) {
    return {
      results: [
        {
          displayName: `Współrzędne GPS: ${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)}`,
          lat: parsed.lat,
          lng: parsed.lng,
          type: 'coordinates',
          source: 'COORDINATES',
        },
      ],
    };
  }

  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', trimmed);
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('limit', '6');
    url.searchParams.set('countrycodes', 'pl');
    url.searchParams.set('accept-language', 'pl');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5500);
    const res = await fetch(url.toString(), { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      return { results: [], error: `Nominatim HTTP ${res.status}` };
    }

    const raw = (await res.json()) as {
      display_name: string;
      lat: string;
      lon: string;
      type?: string;
    }[];

    const results: GeocodeResult[] = raw.map((item) => ({
      displayName: item.display_name,
      lat: Number(item.lat),
      lng: Number(item.lon),
      type: item.type ?? 'place',
      source: 'NOMINATIM',
    }));

    return { results };
  } catch {
    return {
      results: [],
      error: 'Błąd połączenia z usługą geokodowania Nominatim.',
    };
  }
}

// ---------- Weather (Open-Meteo) ----------

function buildFallbackWeather(lat: number, lng: number, note: string): WeatherData {
  const now = new Date();
  const hourly: HourlyWeatherSlot[] = Array.from({ length: 24 }, (_, i) => {
    const t = new Date(now.getTime() + i * 3600 * 1000);
    return {
      time: t.toISOString(),
      temperatureC: 8 + Math.sin(i / 4) * 3,
      apparentTempC: 6 + Math.sin(i / 4) * 3,
      relativeHumidityPct: 62,
      windSpeed10mMs: 3.4,
      windGusts10mMs: 5.8,
      windDirection10mDeg: 245,
      windSpeed80mMs: 5.1,
      windDirection80mDeg: 255,
      windSpeed120mMs: 5.8,
      precipitationMm: 0,
      precipitationProbPct: 10,
      visibilityM: 12000,
      weatherCode: 1,
      capeJKg: 50,
    };
  });

  return {
    source: 'FALLBACK',
    updatedAt: now.toISOString(),
    lat,
    lng,
    current: {
      temperatureC: 8.5,
      apparentTempC: 6.2,
      relativeHumidityPct: 62,
      dewPointC: 1.5,
      windSpeed10mMs: 3.4,
      windGusts10mMs: 5.8,
      windDirection10mDeg: 245,
      windSpeed80mMs: 5.1,
      windDirection80mDeg: 255,
      windSpeed120mMs: 5.8,
      precipitationMm: 0,
      rainMm: 0,
      snowfallMm: 0,
      visibilityM: 12000,
      weatherCode: 1,
      capeJKg: 50,
    },
    hourly,
    note,
  };
}

export async function fetchWeatherClient(
  lat: number,
  lng: number
): Promise<WeatherData> {
  if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return buildFallbackWeather(52.2297, 21.0122, 'Nieprawidłowe współrzędne — użyto danych zastępczych.');
  }

  try {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', lat.toFixed(5));
    url.searchParams.set('longitude', lng.toFixed(5));
    url.searchParams.set('wind_speed_unit', 'ms');
    url.searchParams.set('timezone', 'Europe/Warsaw');
    url.searchParams.set('forecast_days', '2');
    url.searchParams.set(
      'current',
      [
        'temperature_2m',
        'apparent_temperature',
        'relative_humidity_2m',
        'dew_point_2m',
        'precipitation',
        'rain',
        'snowfall',
        'weather_code',
        'wind_speed_10m',
        'wind_direction_10m',
        'wind_gusts_10m',
        'cape',
      ].join(',')
    );
    url.searchParams.set(
      'hourly',
      [
        'temperature_2m',
        'apparent_temperature',
        'relative_humidity_2m',
        'precipitation',
        'precipitation_probability',
        'visibility',
        'weather_code',
        'wind_speed_10m',
        'wind_gusts_10m',
        'wind_direction_10m',
        'wind_speed_80m',
        'wind_direction_80m',
        'wind_speed_120m',
        'cape',
      ].join(',')
    );

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url.toString(), { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      return buildFallbackWeather(
        lat,
        lng,
        `Open-Meteo HTTP ${res.status} — użyto danych zastępczych.`
      );
    }

    const raw = (await res.json()) as {
      current?: Record<string, number | string>;
      hourly?: Record<string, (number | string | null)[]>;
    };

    const h = raw.hourly ?? {};
    const times = (h.time ?? []) as string[];
    const nowIso = new Date().toISOString().slice(0, 13);
    const startIdx = Math.max(
      0,
      times.findIndex((t) => t.slice(0, 13) >= nowIso)
    );

    const num = (arr: (number | string | null)[] | undefined, i: number, def = 0) => {
      const v = arr?.[i];
      return typeof v === 'number' && Number.isFinite(v) ? v : def;
    };

    const hourly: HourlyWeatherSlot[] = [];
    for (let i = startIdx; i < Math.min(times.length, startIdx + 24); i++) {
      hourly.push({
        time: times[i],
        temperatureC: num(h.temperature_2m, i, 10),
        apparentTempC: num(h.apparent_temperature, i, 10),
        relativeHumidityPct: num(h.relative_humidity_2m, i, 60),
        windSpeed10mMs: num(h.wind_speed_10m, i, 0),
        windGusts10mMs: num(h.wind_gusts_10m, i, num(h.wind_speed_10m, i, 0)),
        windDirection10mDeg: num(h.wind_direction_10m, i, 0),
        windSpeed80mMs: num(h.wind_speed_80m, i, num(h.wind_speed_10m, i, 0) * 1.35),
        windDirection80mDeg: num(h.wind_direction_80m, i, num(h.wind_direction_10m, i, 0)),
        windSpeed120mMs: num(h.wind_speed_120m, i, num(h.wind_speed_10m, i, 0) * 1.5),
        precipitationMm: num(h.precipitation, i, 0),
        precipitationProbPct: num(h.precipitation_probability, i, 0),
        visibilityM: num(h.visibility, i, 10000),
        weatherCode: num(h.weather_code, i, 0),
        capeJKg: num(h.cape, i, 0),
      });
    }

    const c = raw.current ?? {};
    const firstH = hourly[0];
    const data: WeatherData = {
      source: 'OPEN_METEO_LIVE',
      updatedAt: new Date().toISOString(),
      lat,
      lng,
      current: {
        temperatureC: Number(c.temperature_2m ?? firstH?.temperatureC ?? 10),
        apparentTempC: Number(c.apparent_temperature ?? firstH?.apparentTempC ?? 10),
        relativeHumidityPct: Number(c.relative_humidity_2m ?? firstH?.relativeHumidityPct ?? 60),
        dewPointC: Number(c.dew_point_2m ?? 0),
        windSpeed10mMs: Number(c.wind_speed_10m ?? firstH?.windSpeed10mMs ?? 0),
        windGusts10mMs: Number(c.wind_gusts_10m ?? firstH?.windGusts10mMs ?? 0),
        windDirection10mDeg: Number(c.wind_direction_10m ?? firstH?.windDirection10mDeg ?? 0),
        windSpeed80mMs: firstH?.windSpeed80mMs ?? Number(c.wind_speed_10m ?? 0) * 1.35,
        windDirection80mDeg: firstH?.windDirection80mDeg ?? Number(c.wind_direction_10m ?? 0),
        windSpeed120mMs: firstH?.windSpeed120mMs ?? Number(c.wind_speed_10m ?? 0) * 1.5,
        precipitationMm: Number(c.precipitation ?? firstH?.precipitationMm ?? 0),
        rainMm: Number(c.rain ?? 0),
        snowfallMm: Number(c.snowfall ?? 0),
        visibilityM: firstH?.visibilityM ?? 10000,
        weatherCode: Number(c.weather_code ?? firstH?.weatherCode ?? 0),
        capeJKg: Number(c.cape ?? firstH?.capeJKg ?? 0),
      },
      hourly,
    };
    saveLocalCache(WEATHER_CACHE_KEY, data);
    return data;
  } catch {
    const saved = readLocalCache<WeatherData>(WEATHER_CACHE_KEY);
    if (saved) {
      const savedTime = saved.updatedAt
        ? new Date(saved.updatedAt).toLocaleString('pl-PL', {
            hour: '2-digit',
            minute: '2-digit',
            day: '2-digit',
            month: '2-digit',
          })
        : 'poprzednia sesja';
      return {
        ...saved,
        note: `Tryb offline — użyto ostatniej pobranej prognozy pogody (${savedTime}).`,
      };
    }
    return buildFallbackWeather(
      lat,
      lng,
      'Nie udało się połączyć z Open-Meteo API — wyświetlono dane demonstracyjne fallback.'
    );
  }
}

// ---------- Kp Index (NOAA SWPC) ----------

let cachedKp: { expiresAt: number; data: KpIndexData } | null = null;

function kpToGScale(kp: number): string {
  if (kp >= 9) return 'G5 (Ekstremalna)';
  if (kp >= 8) return 'G4 (Silna)';
  if (kp >= 7) return 'G3 (Poważna)';
  if (kp >= 6) return 'G2 (Umiarkowana)';
  if (kp >= 5) return 'G1 (Słaba burza)';
  if (kp >= 4) return 'Aktywna';
  return 'Spokojna';
}

export async function fetchKpClient(): Promise<KpIndexData> {
  const now = Date.now();
  if (cachedKp && cachedKp.expiresAt > now) {
    return cachedKp.data;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const [liveRes, forecastRes] = await Promise.all([
      fetch('https://services.swpc.noaa.gov/json/planetary_k_index_1m.json', {
        signal: controller.signal,
      }),
      fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json', {
        signal: controller.signal,
      }),
    ]);
    clearTimeout(timeout);

    if (!liveRes.ok) {
      throw new Error(`NOAA SWPC HTTP ${liveRes.status}`);
    }

    const liveArr = (await liveRes.json()) as {
      time_tag: string;
      kp_index?: number;
      estimated_kp?: number;
    }[];
    const latest = liveArr[liveArr.length - 1];
    const currentKp = Number(latest?.estimated_kp ?? latest?.kp_index ?? 2);

    const forecast: KpForecastPoint[] = [];
    if (forecastRes.ok) {
      const fRows = (await forecastRes.json()) as (string | number)[][];
      for (let i = 1; i < fRows.length; i++) {
        const row = fRows[i];
        const kpVal = Number(row[1]);
        if (Number.isFinite(kpVal)) {
          forecast.push({
            timeTag: String(row[0]),
            kp: kpVal,
            observed: String(row[2] ?? 'predicted') as KpForecastPoint['observed'],
          });
        }
      }
    }

    const upcoming = forecast
      .filter((f) => f.observed !== 'observed')
      .slice(0, 8);
    const maxKpNext24h = Math.max(
      currentKp,
      ...(upcoming.length > 0 ? upcoming.map((u) => u.kp) : [currentKp])
    );

    const data: KpIndexData = {
      source: 'NOAA_SWPC_LIVE',
      updatedAt: new Date().toISOString(),
      currentKp: Number(currentKp.toFixed(2)),
      maxKpNext24h: Number(maxKpNext24h.toFixed(2)),
      gScale: kpToGScale(currentKp),
      forecast: forecast.slice(-16),
    };

    cachedKp = { expiresAt: now + 10 * 60 * 1000, data };
    saveLocalCache(KP_CACHE_KEY, data);
    return data;
  } catch {
    const saved = readLocalCache<KpIndexData>(KP_CACHE_KEY);
    if (saved) {
      const savedTime = saved.updatedAt
        ? new Date(saved.updatedAt).toLocaleString('pl-PL', {
            hour: '2-digit',
            minute: '2-digit',
            day: '2-digit',
            month: '2-digit',
          })
        : 'poprzednia sesja';
      return {
        ...saved,
        note: `Tryb offline — użyto ostatniego pobranego indeksu Kp (${savedTime}).`,
      };
    }
    return {
      source: 'FALLBACK',
      updatedAt: new Date().toISOString(),
      currentKp: 2.3,
      maxKpNext24h: 3.0,
      gScale: 'Spokojna',
      forecast: [],
      note: 'Brak połączenia z NOAA SWPC — użyto bezpiecznej wartości poglądowej fallback.',
    };
  }
}

// ---------- GNSS Interference (Static GPSJam Poland Snapshot + h3-js) ----------

interface GpsJamSnapshot {
  datasetDate: string;
  generatedAt?: string;
  polandCells: GnssHexCell[];
}

let cachedGpsJamSnapshot: {
  datasetDate: string;
  polandCells: GnssHexCell[];
  cellMap: Map<string, GnssHexCell>;
} | null = null;

async function loadGpsJamSnapshot() {
  if (cachedGpsJamSnapshot) return cachedGpsJamSnapshot;

  const res = await fetch(`${BASE_PATH}/data/gpsjam-poland.json`);
  if (!res.ok) {
    throw new Error(`gpsjam-poland.json HTTP ${res.status}`);
  }
  const parsed = (await res.json()) as GpsJamSnapshot;
  if (!Array.isArray(parsed?.polandCells) || parsed.polandCells.length === 0) {
    throw new Error('Empty gpsjam-poland.json');
  }

  const cellMap = new Map<string, GnssHexCell>();
  for (const cell of parsed.polandCells) {
    cellMap.set(cell.h3, cell);
  }

  cachedGpsJamSnapshot = {
    datasetDate: parsed.datasetDate ?? '—',
    polandCells: parsed.polandCells,
    cellMap,
  };
  return cachedGpsJamSnapshot;
}

function buildFallbackGnss(lat: number, lng: number, note: string): GnssRfData {
  const targetH3 = latLngToCell(lat, lng, H3_RES);
  const isNorthEastHigh = lat >= 53.9 && lng >= 18.2 && lng <= 22.8;
  const isMediumRing = !isNorthEastHigh && lat >= 53.4 && lng >= 17.4;

  const targetLevel: GnssRiskLevel = isNorthEastHigh
    ? 'HIGH'
    : isMediumRing
      ? 'MEDIUM'
      : 'LOW';
  const targetScore = isNorthEastHigh ? 14.5 : isMediumRing ? 5.2 : 0.4;

  const polandCenters: { lat: number; lng: number; level: GnssRiskLevel; score: number }[] = [
    { lat: 54.42, lng: 18.65, level: 'HIGH', score: 14.5 },
    { lat: 54.22, lng: 19.65, level: 'HIGH', score: 18.2 },
    { lat: 54.1, lng: 20.65, level: 'HIGH', score: 21.0 },
    { lat: 54.18, lng: 21.75, level: 'HIGH', score: 19.5 },
    { lat: 53.75, lng: 18.8, level: 'MEDIUM', score: 5.5 },
    { lat: 53.65, lng: 20.4, level: 'MEDIUM', score: 6.2 },
    { lat: 53.15, lng: 23.1, level: 'MEDIUM', score: 4.8 },
    { lat: 52.23, lng: 21.01, level: 'LOW', score: 0.3 },
    { lat: 50.06, lng: 19.94, level: 'LOW', score: 0.2 },
    { lat: 51.11, lng: 17.04, level: 'LOW', score: 0.2 },
    { lat: 52.41, lng: 16.92, level: 'LOW', score: 0.1 },
  ];

  const seen = new Set<string>();
  const polandCells: GnssHexCell[] = [];
  for (const pt of polandCenters) {
    const h3 = latLngToCell(pt.lat, pt.lng, H3_RES);
    if (seen.has(h3)) continue;
    seen.add(h3);
    const [cLat, cLng] = cellToLatLng(h3);
    polandCells.push({
      h3,
      total: 42,
      bad: pt.level === 'HIGH' ? 8 : pt.level === 'MEDIUM' ? 3 : 1,
      score: pt.score,
      level: pt.level,
      center: { lat: cLat, lng: cLng },
      boundary: cellToBoundary(h3) as [number, number][],
    });
  }

  const disk = gridDisk(targetH3, 1);
  return {
    source: 'FALLBACK_MODEL',
    datasetDate: new Date().toISOString().slice(0, 10),
    updatedAt: new Date().toISOString(),
    targetH3,
    targetScore,
    targetLevel,
    totalAircraft: 0,
    badAircraft: 0,
    nearbyCells: polandCells.filter((c) => disk.includes(c.h3)),
    polandCells,
    note,
  };
}

export async function fetchGnssClient(
  lat: number,
  lng: number
): Promise<GnssRfData> {
  try {
    const snapshot = await loadGpsJamSnapshot();
    const targetH3 = latLngToCell(lat, lng, H3_RES);
    const targetData = snapshot.cellMap.get(targetH3);

    const disk = gridDisk(targetH3, 1);
    const nearbyCells: GnssHexCell[] = [];
    for (const h of disk) {
      const cell = snapshot.cellMap.get(h);
      if (cell) nearbyCells.push(cell);
    }

    return {
      source: 'GPSJAM_LIVE',
      datasetDate: snapshot.datasetDate,
      updatedAt: new Date().toISOString(),
      targetH3,
      targetScore: targetData ? targetData.score : null,
      targetLevel: targetData ? targetData.level : 'UNKNOWN',
      totalAircraft: targetData?.total ?? 0,
      badAircraft: targetData?.bad ?? 0,
      nearbyCells,
      polandCells: snapshot.polandCells,
    };
  } catch {
    return buildFallbackGnss(
      lat,
      lng,
      'Nie udało się wczytać zrzutu GPSJam.org — wyświetlono model poglądowy (Bałtyk/NE). Zawsze zweryfikuj liczbę satelitów przed startem.'
    );
  }
}

// ---------- Terrain Elevation (Open-Meteo DEM) ----------

export async function fetchElevationClient(
  points: { lat: number; lng: number }[]
): Promise<ElevationResponse> {
  const pts = points.slice(0, 60);
  if (pts.length === 0) {
    return { source: 'FALLBACK', points: [] };
  }

  try {
    const lats = pts.map((p) => p.lat.toFixed(5)).join(',');
    const lngs = pts.map((p) => p.lng.toFixed(5)).join(',');
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lngs}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) throw new Error(`Elevation HTTP ${res.status}`);

    const raw = (await res.json()) as { elevation?: number[] };
    const elevations = raw.elevation ?? [];

    return {
      source: 'OPEN_METEO_ELEVATION',
      points: pts.map((p, idx) => ({
        lat: p.lat,
        lng: p.lng,
        elevationM: Number.isFinite(elevations[idx]) ? elevations[idx] : 100,
      })),
    };
  } catch {
    return {
      source: 'FALLBACK',
      points: pts.map((p) => ({
        lat: p.lat,
        lng: p.lng,
        elevationM: 100,
      })),
      note: 'Brak połączenia z Open-Meteo Elevation API — przyjęto płaski teren (100 m n.p.m.).',
    };
  }
}

// ---------- EMI Sources (OSM Overpass) ----------

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  geometry?: { lat: number; lon: number }[];
  tags?: Record<string, string>;
}

export async function fetchEmiClient(
  lat: number,
  lng: number,
  radiusRaw = 1200
): Promise<{ source: 'OSM_OVERPASS'; items: EmiSource[]; note: string }> {
  const radius = Math.min(2500, Math.max(200, radiusRaw));
  const query = `
[out:json][timeout:6];
(
  node["power"="tower"](around:${radius},${lat},${lng});
  node["man_made"="mast"](around:${radius},${lat},${lng});
  node["man_made"="tower"]["tower:type"="communication"](around:${radius},${lat},${lng});
  way["power"="line"](around:${radius},${lat},${lng});
);
out geom 60;
`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7500);
    // Keep simple CORS request (no custom User-Agent header in browser).
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return {
        source: 'OSM_OVERPASS',
        items: [],
        note: `Overpass API chwilowo niedostępne (HTTP ${res.status}). Możesz dodać źródła EMI ręcznie na mapie.`,
      };
    }

    const raw = (await res.json()) as { elements?: OverpassElement[] };
    const items: EmiSource[] = [];

    for (const el of raw.elements ?? []) {
      const tags = el.tags ?? {};
      if (el.type === 'way' && tags.power === 'line' && el.geometry && el.geometry.length >= 2) {
        const lineCoords: [number, number][] = el.geometry.map((g) => [g.lat, g.lon]);
        const mid = el.geometry[Math.floor(el.geometry.length / 2)];
        const voltage = tags.voltage
          ? `${Math.round(Number(tags.voltage.split(';')[0]) / 1000)} kV`
          : undefined;
        items.push({
          id: `osm-way-${el.id}`,
          type: 'POWER_LINE',
          label: tags.name ?? `Linia energetyczna${voltage ? ` (${voltage})` : ''}`,
          lat: mid.lat,
          lng: mid.lon,
          lineCoords,
          voltage,
          source: 'OSM_OVERPASS',
        });
      } else if (el.type === 'node' && el.lat !== undefined && el.lon !== undefined) {
        let type: EmiSourceType = 'BTS_MAST';
        let label = tags.name ?? 'Maszt / antena';
        if (tags.power === 'tower') {
          type = 'POWER_TOWER';
          label = tags.name ?? 'Słup wysokiego napięcia';
        } else if (tags['tower:type'] === 'communication') {
          type = 'BTS_MAST';
          label = tags.name ?? 'Maszt telekomunikacyjny / BTS';
        }
        items.push({
          id: `osm-node-${el.id}`,
          type,
          label,
          lat: el.lat,
          lng: el.lon,
          radiusM: type === 'POWER_TOWER' ? 40 : 60,
          source: 'OSM_OVERPASS',
        });
      }
    }

    return {
      source: 'OSM_OVERPASS',
      items,
      note:
        items.length === 0
          ? 'Brak zarejestrowanych masztów/linii WN w wybranym promieniu OSM.'
          : `Pobrano ${items.length} obiektów EMI z OpenStreetMap.`,
    };
  } catch {
    return {
      source: 'OSM_OVERPASS',
      items: [],
      note: 'Przekroczono limit czasu Overpass API — dodaj źródła EMI ręcznie na mapie lub spróbuj ponownie.',
    };
  }
}

// ---------- Official PAŻP Zones (Static Snapshot) ----------

interface PansaDiskEnvelope {
  generatedFrom?: string;
  datasetDate?: string;
  count?: number;
  features?: AirspaceZoneFeature[];
}

export interface ClientZonesResult {
  source: 'PANSA_KML' | 'BUILTIN_DEMO';
  datasetDate: string;
  count: number;
  zones: AirspaceZoneFeature[];
  note: string;
}

let cachedZones: ClientZonesResult | null = null;

export async function fetchZonesClient(): Promise<ClientZonesResult> {
  if (cachedZones) return cachedZones;

  try {
    const res = await fetch(`${BASE_PATH}/data/pansa-zones.json`);
    if (!res.ok) throw new Error(`pansa-zones.json HTTP ${res.status}`);
    const parsed = (await res.json()) as PansaDiskEnvelope;
    if (Array.isArray(parsed?.features) && parsed.features.length > 0) {
      const datasetDate = parsed.datasetDate ?? '2026-12-29';
      cachedZones = {
        source: 'PANSA_KML',
        datasetDate,
        count: parsed.features.length,
        zones: parsed.features,
        note: `Oficjalny zrzut KML z dronemap.pansa.pl (${datasetDate}, ${parsed.features.length.toLocaleString('pl-PL')} stref). Zawsze sprawdź aktywność stref czasowych (TRA/TSA/MRT) i wykonaj check-in w DroneTower.`,
      };
      return cachedZones;
    }
  } catch {
    // Fall back to built-in demo zones
  }

  return {
    source: 'BUILTIN_DEMO',
    datasetDate: 'demo',
    count: POLAND_DEMO_ZONES.length,
    zones: POLAND_DEMO_ZONES,
    note: 'Wbudowany zbiór demonstracyjny Polski. Zaimportuj plik KML z dronemap.pansa.pl lub sprawdź strefy w DroneTower.',
  };
}
