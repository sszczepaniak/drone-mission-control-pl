import { kml as kmlToGeoJson } from '@tmcw/togeojson';
import { DOMParser } from '@xmldom/xmldom';
import type { Polygon, MultiPolygon } from 'geojson';
import type { AirspaceZoneFeature, DraZoneType } from '@/types/mission';

const VALID_DRA_TYPES: DraZoneType[] = [
  'DRA-P',
  'DRA-RL',
  'DRA-RM',
  'DRA-RH',
  'DRA-R',
  'DRA-T',
  'DRA-U',
  'DRA-I',
];

const PANSA_DESC_RE =
  /Restriction:\s*([^,]+),\s*Type:\s*([^,]+),\s*Min:\s*([0-9.]+)\s*ft,\s*Max:\s*([0-9.]+)\s*ft/i;

export function computeFeatureBbox(
  geometry: Polygon | MultiPolygon
): [number, number, number, number] {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;

  const visitRing = (ring: number[][]) => {
    for (const c of ring) {
      const lng = c[0];
      const lat = c[1];
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  };

  if (geometry.type === 'Polygon') {
    if (geometry.coordinates[0]) visitRing(geometry.coordinates[0]);
  } else {
    for (const poly of geometry.coordinates) {
      if (poly[0]) visitRing(poly[0]);
    }
  }

  return [
    Number(minLng.toFixed(5)),
    Number(minLat.toFixed(5)),
    Number(maxLng.toFixed(5)),
    Number(maxLat.toFixed(5)),
  ];
}

function stripZ(geometry: Polygon | MultiPolygon): Polygon | MultiPolygon {
  const cleanRing = (ring: number[][]) =>
    ring.map((c) => [Number(c[0].toFixed(5)), Number(c[1].toFixed(5))]);
  if (geometry.type === 'Polygon') {
    return {
      type: 'Polygon',
      coordinates: geometry.coordinates.map(cleanRing),
    };
  }
  return {
    type: 'MultiPolygon',
    coordinates: geometry.coordinates.map((poly) => poly.map(cleanRing)),
  };
}

export function classifyPansaZone(
  name: string,
  restriction: string,
  ztype: string
): {
  draType: DraZoneType;
  isCtr: boolean;
  isStrategic: boolean;
  managerName: string;
  subtype: string;
} {
  const nUp = name.trim().replace(/^`+/, '').toUpperCase();
  const t = ztype.trim().toUpperCase();
  let draType: DraZoneType = 'DRA-R';
  let isCtr = false;
  let isStrategic = false;
  let managerName = 'PAŻP / Zarządzający strefą';
  let subtype = t || 'ZONE';

  if (t === 'DRAP') {
    draType = 'DRA-P';
    isStrategic = true;
    managerName = 'PAŻP / Obiekt chroniony';
  } else if (t === 'MRT') {
    draType = 'DRA-P';
    isStrategic = true;
    managerName = 'SSRL SZ RP (trasa lotnictwa wojskowego MRT)';
  } else if (t === 'TSA') {
    draType = 'DRA-P';
    isStrategic = true;
    managerName = 'PAŻP / AMC Polska (strefa czasowo wydzielona TSA)';
  } else if (t === 'CTR1KM') {
    draType = 'DRA-RL';
    isCtr = true;
    isStrategic = true;
    managerName = 'PAŻP / TWR (strefa CTR < 1 km)';
  } else if (t === 'MCTR2KM') {
    draType = 'DRA-RL';
    isCtr = true;
    isStrategic = true;
    managerName = 'SSRL SZ RP / TWR wojskowe (MCTR < 2 km)';
  } else if (t === 'ATZ1KM') {
    draType = 'DRA-RL';
    managerName = 'Zarządzający lotniskiem (ATZ < 1 km)';
  } else if (t === 'D') {
    draType = 'DRA-RL';
    isStrategic = true;
    managerName = 'PAŻP / AMC Polska (strefa niebezpieczna EPD)';
  } else if (t === 'CTR6KM') {
    draType = 'DRA-RM';
    isCtr = true;
    managerName = 'PAŻP / TWR (strefa CTR 1–6 km)';
  } else if (t === 'ATZ6KM') {
    draType = 'DRA-RM';
    managerName = 'Zarządzający lotniskiem (ATZ 1–6 km)';
  } else if (t === 'CTR') {
    draType = 'DRA-RH';
    isCtr = true;
    managerName = 'PAŻP / TWR (CTR > 6 km)';
  } else if (t === 'MCTR') {
    draType = 'DRA-RH';
    isCtr = true;
    managerName = 'SSRL SZ RP / TWR wojskowe (MCTR)';
  } else if (t === 'ATZ') {
    draType = 'DRA-RH';
    managerName = 'Zarządzający lotniskiem (ATZ)';
  } else if (t === 'DRAR') {
    if (nUp.startsWith('DRA-RL')) draType = 'DRA-RL';
    else if (nUp.startsWith('DRA-RM')) draType = 'DRA-RM';
    else if (nUp.startsWith('DRA-RH')) draType = 'DRA-RH';
    else if (nUp.startsWith('DRA-T')) draType = 'DRA-T';
    else if (nUp.startsWith('DRA-U')) draType = 'DRA-U';
    else draType = 'DRA-R';
    managerName = 'PAŻP / Zarządzający strefą ograniczoną';
  } else if (t === 'TRA') {
    draType = 'DRA-R';
    managerName = 'PAŻP / AMC Polska (strefa TRA)';
  } else if (t === 'RPA') {
    draType = 'DRA-R';
    managerName = 'PAŻP / Zarządzający rejonem RPA';
  } else if (t === 'R') {
    draType = 'DRA-R';
    managerName = 'PAŻP / Zarządzający strefą ograniczoną';
  } else if (t === 'DRAI') {
    draType = 'DRA-I';
    if (nUp.includes('LPR') || nUp.includes('HEMS')) {
      subtype = 'HEMS';
      managerName = 'Lotnicze Pogotowie Ratunkowe (HEMS)';
    } else {
      managerName = 'PAŻP (informacyjna)';
    }
  } else if (t === 'RMZ') {
    draType = 'DRA-I';
    managerName = 'PAŻP / FIS (strefa obowiązkowej łączności RMZ)';
  } else if (t === 'ADIZ') {
    draType = 'DRA-I';
    managerName = 'PAŻP / Siły Zbrojne RP (strefa identyfikacji ADIZ)';
  } else if (t === 'AREA' || t === 'NW') {
    draType = 'DRA-I';
    managerName = 'PAŻP / FIS (ostrzeżenie nawigacyjne)';
  } else {
    const rUp = restriction.trim().toUpperCase();
    if (rUp === 'DRA-P') {
      draType = 'DRA-P';
      isStrategic = true;
    } else if (rUp === 'DRA-I') {
      draType = 'DRA-I';
    } else {
      draType = 'DRA-R';
    }
  }

  return { draType, isCtr, isStrategic, managerName, subtype };
}

function inferDraType(rawText: string): DraZoneType {
  const upper = rawText.toUpperCase();
  for (const t of VALID_DRA_TYPES) {
    if (
      upper.includes(t) ||
      upper.includes(t.replace('-', '_')) ||
      upper.includes(t.replace('-', ' '))
    ) {
      return t;
    }
  }
  if (upper.includes('PROHIBITED') || upper.includes('ZAKAZ')) return 'DRA-P';
  if (
    upper.includes('CTR') ||
    upper.includes('PARK NARODOWY') ||
    upper.includes('POLIGON')
  )
    return 'DRA-RL';
  if (upper.includes('U-SPACE') || upper.includes('USPACE')) return 'DRA-U';
  if (upper.includes('TECH')) return 'DRA-T';
  if (upper.includes('INFO') || upper.includes('FIS')) return 'DRA-I';
  return 'DRA-R';
}

export function parseZonesFromFileContent(
  content: string,
  fileName: string
): AirspaceZoneFeature[] {
  const lower = fileName.toLowerCase();
  let rawCollection: { features?: unknown[] };

  if (lower.endsWith('.kml')) {
    const doc = new DOMParser().parseFromString(content, 'text/xml');
    rawCollection = kmlToGeoJson(doc) as { features?: unknown[] };
  } else {
    rawCollection = JSON.parse(content) as { features?: unknown[] };
  }

  const features = Array.isArray(rawCollection?.features)
    ? rawCollection.features
    : [];

  const result: AirspaceZoneFeature[] = [];
  features.forEach((raw, idx) => {
    const f = raw as {
      geometry?: { type?: string; coordinates?: unknown };
      properties?: Record<string, unknown>;
    };
    if (
      !f?.geometry ||
      (f.geometry.type !== 'Polygon' && f.geometry.type !== 'MultiPolygon')
    ) {
      return;
    }
    const cleanGeom = stripZ(f.geometry as Polygon | MultiPolygon);
    const p = f.properties ?? {};
    const rawName = String(
      p.name ?? p.Name ?? p.code ?? `Strefa importowana #${idx + 1}`
    ).replace(/^`+/, '');
    const rawDesc = String(p.description ?? '');
    const pansaMatch = PANSA_DESC_RE.exec(rawDesc);

    let draType: DraZoneType;
    let isCtr = false;
    let isStrategic = false;
    let managerName = String(
      p.managerName ?? p.manager ?? 'Zarządzający strefą (wg importu)'
    );
    let pansaSubtype: string | undefined;
    let altitudeLabel: string | undefined;
    let lowerLimitAglM = Number(p.lowerLimitAglM ?? p.lowerLimit ?? 0) || 0;
    let upperLimitAglM = Number(p.upperLimitAglM ?? p.upperLimit ?? 120) || 120;
    let description = rawDesc;

    if (pansaMatch) {
      const restriction = pansaMatch[1].trim();
      const ztype = pansaMatch[2].trim();
      const minFt = Number(pansaMatch[3]);
      const maxFt = Number(pansaMatch[4]);
      lowerLimitAglM = Math.round(minFt * 0.3048);
      upperLimitAglM = Math.round(maxFt * 0.3048);
      altitudeLabel = `${Math.round(minFt)}–${Math.round(maxFt)} ft`;
      const cls = classifyPansaZone(rawName, restriction, ztype);
      draType = cls.draType;
      isCtr = cls.isCtr;
      isStrategic = cls.isStrategic;
      managerName = cls.managerName;
      pansaSubtype = cls.subtype;
      description = `Strefa PAŻP (${cls.subtype}) · Zakres: ${altitudeLabel} (${lowerLimitAglM}–${upperLimitAglM} m AGL). Zaimportowano z ${fileName}.`;
    } else {
      const typeHint = `${p.type ?? ''} ${p.zoneType ?? ''} ${p.code ?? ''} ${rawName} ${rawDesc}`;
      draType = inferDraType(typeHint);
      isCtr =
        Boolean(p.isCtr) ||
        typeHint.toUpperCase().includes('CTR') ||
        typeHint.toUpperCase().includes('LOTNISK');
      isStrategic = Boolean(p.isStrategic) || draType === 'DRA-P';
      if (!description) {
        description = `Zaimportowano z pliku ${fileName}. Sprawdź aktualne warunki w DroneTower.`;
      }
    }

    const code = String(p.code ?? p.designator ?? rawName).slice(0, 60);
    result.push({
      type: 'Feature',
      bbox: computeFeatureBbox(cleanGeom),
      geometry: cleanGeom,
      properties: {
        id: `imported-${idx}-${code.replace(/[^a-zA-Z0-9-]+/g, '-').slice(0, 32)}`,
        code,
        name: rawName,
        type: draType,
        pansaSubtype,
        altitudeLabel,
        isCtr,
        isStrategic,
        lowerLimitAglM,
        upperLimitAglM,
        managerName,
        managerContact: p.managerContact ? String(p.managerContact) : undefined,
        description,
        source: 'IMPORTED',
      },
    });
  });

  return result;
}
