import type { FeatureCollection, Polygon, MultiPolygon } from 'geojson';
import type {
  AirspaceZoneFeature,
  AirspaceZoneProperties,
  DraZoneMeta,
  DraZoneType,
} from '@/types/mission';

export const DRA_ZONE_META: Record<DraZoneType, DraZoneMeta> = {
  'DRA-P': {
    type: 'DRA-P',
    fullName: 'DRone Airspace Prohibited',
    shortDesc:
      'Strefa geograficzna zakazana, np. obiekty rządowe, poligony lub trasy lotnictwa wojskowego (MRT).',
    rulesUnder900g:
      'Strefa zakazana dla BSP. Operacje nie mogą być wykonywane, z wyjątkiem uprawnionych służb państwowych (Siły Zbrojne, ŻW, SSRL SZ RP, ABW, AW, Policja, SG, PSP, KAS, CBA, SOP, GIOŚ) na warunkach określonych przez Agencję.',
    rules900gTo25kg:
      'Strefa zakazana dla BSP. Identyczne ograniczenie jak dla < 900 g — wyłącznie uprawnione służby państwowe na warunkach Agencji.',
    color: '#ef4444',
    fillColor: '#dc2626',
    fillOpacity: 0.34,
    defaultStatus: 'NO_GO',
    severityOrder: 100,
  },
  'DRA-RL': {
    type: 'DRA-RL',
    fullName: 'DRone Airspace Restricted Low',
    shortDesc:
      'Strefa ograniczona o niskim prawdopodobieństwie zgody (np. <1 km od lotniska/CTR, <500 m od obiektów chronionych, poligony, pas graniczny SG, Parki Narodowe).',
    rulesUnder900g:
      'Loty jedynie za zgodą i na warunkach Zarządzającego strefą. UWAGA: loty w DRA-RL CTR są niemożliwe do wykonania w kategorii otwartej (A1/A3 lub A2)!',
    rules900gTo25kg:
      'Loty jedynie za zgodą i na warunkach Zarządzającego strefą. Loty w DRA-RL CTR są niemożliwe w kategorii otwartej (A1/A3 lub A2).',
    color: '#f97316',
    fillColor: '#ea580c',
    fillOpacity: 0.28,
    defaultStatus: 'CAUTION',
    severityOrder: 85,
  },
  'DRA-R': {
    type: 'DRA-R',
    fullName: 'DRone Airspace Restricted',
    shortDesc:
      'Strefa geograficzna ograniczona — loty za zgodą i na warunkach Agencji lub podmiotu wnioskującego.',
    rulesUnder900g:
      'Operacje BSP mogą być wykonywane wyłącznie za zgodą i na warunkach określonych przez Agencję lub uprawniony podmiot zarządzający strefą.',
    rules900gTo25kg:
      'Operacje BSP mogą być wykonywane wyłącznie za zgodą i na warunkach określonych przez Agencję lub uprawniony podmiot zarządzający strefą.',
    color: '#f59e0b',
    fillColor: '#d97706',
    fillOpacity: 0.22,
    defaultStatus: 'CAUTION',
    severityOrder: 70,
  },
  'DRA-RM': {
    type: 'DRA-RM',
    fullName: 'DRone Airspace Restricted Medium',
    shortDesc:
      'Strefa ograniczona o średnim prawdopodobieństwie zgody (np. 1–6 km od lotnisk, >500 m od obiektów chronionych).',
    rulesUnder900g:
      'Loty do 30 m AGL dla pilota z kompetencją kategorii otwartej (A1/A3 lub A2) NIE wymagają zgody Zarządzającego. Loty powyżej 30 m AGL wyłącznie za zgodą.',
    rules900gTo25kg:
      'Loty dronem o masie > 900 g w kategorii otwartej (A1/A3 lub A2) TYLKO za zgodą Zarządzającego strefą (niezależnie od wysokości).',
    color: '#eab308',
    fillColor: '#ca8a04',
    fillOpacity: 0.2,
    defaultStatus: 'CAUTION',
    severityOrder: 60,
  },
  'DRA-RH': {
    type: 'DRA-RH',
    fullName: 'DRone Airspace Restricted High',
    shortDesc:
      'Strefa ograniczona o wysokim prawdopodobieństwie zgody (np. powyżej 6 km od lotniska).',
    rulesUnder900g:
      'Loty możliwe do wykonania BSP o masie startowej do 25 kg na warunkach określonych przez Zarządzającego strefą.',
    rules900gTo25kg:
      'Loty możliwe do wykonania BSP o masie startowej do 25 kg na warunkach określonych przez Zarządzającego strefą.',
    color: '#3b82f6',
    fillColor: '#2563eb',
    fillOpacity: 0.14,
    defaultStatus: 'CAUTION',
    severityOrder: 45,
  },
  'DRA-T': {
    type: 'DRA-T',
    fullName: 'DRone Airspace Technical',
    shortDesc:
      'Strefa ograniczona, w której PAŻP wskazuje wymogi techniczne jakie musi spełniać BSP.',
    rulesUnder900g:
      'Loty wyłącznie po spełnieniu wymagań technicznych określonych przez PAŻP. Możliwe dodatkowe warunki, w tym obowiązek uzyskania zgody.',
    rules900gTo25kg:
      'Loty wyłącznie po spełnieniu wymagań technicznych określonych przez PAŻP. Możliwe dodatkowe warunki, w tym obowiązek uzyskania zgody.',
    color: '#a855f7',
    fillColor: '#9333ea',
    fillOpacity: 0.18,
    defaultStatus: 'CAUTION',
    severityOrder: 55,
  },
  'DRA-U': {
    type: 'DRA-U',
    fullName: 'DRone Airspace U-Space',
    shortDesc:
      'Strefa geograficzna U-Space, w której loty odbywają się przy wsparciu zweryfikowanych usług.',
    rulesUnder900g:
      'Loty tylko przy wykorzystaniu określonych usług zapewnianych w strefie i na warunkach wskazanych przez PAŻP.',
    rules900gTo25kg:
      'Loty tylko przy wykorzystaniu określonych usług zapewnianych w strefie i na warunkach wskazanych przez PAŻP.',
    color: '#06b6d4',
    fillColor: '#0891b2',
    fillOpacity: 0.18,
    defaultStatus: 'CAUTION',
    severityOrder: 50,
  },
  'DRA-I': {
    type: 'DRA-I',
    fullName: 'DRone Airspace Information',
    shortDesc:
      'Strefa informacyjna zawierająca dane i ostrzeżenia nawigacyjne istotne dla bezpieczeństwa lotów.',
    rulesUnder900g:
      'Loty nie wymagają zgody. Zapoznaj się z ostrzeżeniami nawigacyjnymi obowiązującymi w tej strefie.',
    rules900gTo25kg:
      'Loty nie wymagają zgody. Zapoznaj się z ostrzeżeniami nawigacyjnymi obowiązującymi w tej strefie.',
    color: '#22c55e',
    fillColor: '#16a34a',
    fillOpacity: 0.1,
    defaultStatus: 'GO',
    severityOrder: 15,
  },
};

export function createCircleCoords(
  lat: number,
  lng: number,
  radiusKm: number,
  points = 36
): [number, number][] {
  const coords: [number, number][] = [];
  const earthKm = 6371;
  const latRad = (lat * Math.PI) / 180;
  for (let i = 0; i <= points; i++) {
    const angle = (i / points) * 2 * Math.PI;
    const dLat = (radiusKm / earthKm) * Math.sin(angle) * (180 / Math.PI);
    const dLng =
      ((radiusKm / earthKm) * Math.cos(angle) * (180 / Math.PI)) /
      Math.max(0.1, Math.cos(latRad));
    coords.push([
      Number((lng + dLng).toFixed(5)),
      Number((lat + dLat).toFixed(5)),
    ]);
  }
  return coords;
}

function makeCircleZone(
  props: AirspaceZoneProperties,
  lat: number,
  lng: number,
  radiusKm: number,
  points = 32
): AirspaceZoneFeature {
  return {
    type: 'Feature',
    properties: props,
    geometry: {
      type: 'Polygon',
      coordinates: [createCircleCoords(lat, lng, radiusKm, points)],
    },
  };
}

function makeRingZone(
  props: AirspaceZoneProperties,
  lat: number,
  lng: number,
  innerRadiusKm: number,
  outerRadiusKm: number,
  points = 36
): AirspaceZoneFeature {
  const outer = createCircleCoords(lat, lng, outerRadiusKm, points);
  const inner = createCircleCoords(lat, lng, innerRadiusKm, points).reverse();
  return {
    type: 'Feature',
    properties: props,
    geometry: {
      type: 'Polygon',
      coordinates: [outer, inner],
    },
  };
}

function makePolyZone(
  props: AirspaceZoneProperties,
  coordsLngLat: [number, number][]
): AirspaceZoneFeature {
  const closed =
    coordsLngLat[0][0] === coordsLngLat[coordsLngLat.length - 1][0] &&
    coordsLngLat[0][1] === coordsLngLat[coordsLngLat.length - 1][1]
      ? coordsLngLat
      : [...coordsLngLat, coordsLngLat[0]];
  return {
    type: 'Feature',
    properties: props,
    geometry: {
      type: 'Polygon',
      coordinates: [closed],
    },
  };
}

const AIRPORTS = [
  { icao: 'EPWA', name: 'Warszawa Chopin', lat: 52.1657, lng: 20.9671 },
  { icao: 'EPMO', name: 'Warszawa Modlin', lat: 52.4511, lng: 20.6518 },
  { icao: 'EPKK', name: 'Kraków Balice', lat: 50.0777, lng: 19.7848 },
  { icao: 'EPGD', name: 'Gdańsk Rębiechowo', lat: 54.3776, lng: 18.4662 },
  { icao: 'EPWR', name: 'Wrocław Strachowice', lat: 51.1027, lng: 16.8858 },
  { icao: 'EPPO', name: 'Poznań Ławica', lat: 52.421, lng: 16.8263 },
  { icao: 'EPKT', name: 'Katowice Pyrzowice', lat: 50.4743, lng: 19.08 },
  { icao: 'EPRZ', name: 'Rzeszów Jasionka', lat: 50.11, lng: 22.019 },
  { icao: 'EPSC', name: 'Szczecin Goleniów', lat: 53.5847, lng: 14.9022 },
  { icao: 'EPLB', name: 'Lublin', lat: 51.2403, lng: 22.7136 },
  { icao: 'EPLL', name: 'Łódź Lublinek', lat: 51.7219, lng: 19.3981 },
  { icao: 'EPBY', name: 'Bydgoszcz', lat: 53.0968, lng: 17.9777 },
];

export function buildPolandDemoZones(): AirspaceZoneFeature[] {
  const zones: AirspaceZoneFeature[] = [];

  // Concentric DRA-RL (CTR), DRA-RM, DRA-RH rings around major airports
  for (const ap of AIRPORTS) {
    zones.push(
      makeRingZone(
        {
          id: `${ap.icao}-RH`,
          code: `DRA-RH ${ap.icao}`,
          name: `Pierścień zewnętrzny lotniska ${ap.name} (6–12 km)`,
          type: 'DRA-RH',
          isCtr: true,
          lowerLimitAglM: 0,
          upperLimitAglM: 120,
          managerName: `PAŻP / Wieża ${ap.icao}`,
          managerContact: 'dronetower.pansa.pl',
          description: `Strefa podejścia i otoczenia lotniska ${ap.name} (6–12 km). Wysokie prawdopodobieństwo uzyskania zgody na lot BSP do 25 kg po zgłoszeniu w DroneTower.`,
          source: 'BUILTIN_DEMO',
        },
        ap.lat,
        ap.lng,
        6.0,
        12.0,
        36
      ),
      makeRingZone(
        {
          id: `${ap.icao}-RM`,
          code: `DRA-RM ${ap.icao}`,
          name: `Pierścień pośredni lotniska ${ap.name} (1.2–6 km)`,
          type: 'DRA-RM',
          isCtr: true,
          lowerLimitAglM: 0,
          upperLimitAglM: 120,
          managerName: `PAŻP / Wieża ${ap.icao}`,
          managerContact: 'dronetower.pansa.pl',
          description: `Strefa pośrednia 1.2–6 km wokół lotniska ${ap.name}. Drony < 900 g z A1/A3 lub A2 mogą latać do 30 m AGL bez zgody; powyżej 30 m lub dla ≥ 900 g wymagana zgoda.`,
          source: 'BUILTIN_DEMO',
        },
        ap.lat,
        ap.lng,
        1.2,
        6.0,
        36
      ),
      makeCircleZone(
        {
          id: `${ap.icao}-RL-CTR`,
          code: `DRA-RL CTR ${ap.icao}`,
          name: `Strefa bezpośrednia CTR ${ap.name} (< 1.2 km)`,
          type: 'DRA-RL',
          isCtr: true,
          isStrategic: true,
          lowerLimitAglM: 0,
          upperLimitAglM: 300,
          managerName: `PAŻP / TWR ${ap.icao}`,
          managerContact: 'PansaUTM / DroneTower',
          description: `Bezpośrednie otoczenie pasa startowego ${ap.name}. Loty w DRA-RL CTR są NIEMOŻLIWE w kategorii otwartej (A1/A3, A2).`,
          source: 'BUILTIN_DEMO',
        },
        ap.lat,
        ap.lng,
        1.2,
        28
      )
    );
  }

  // DRA-P: Prohibited zones (government & military training areas)
  zones.push(
    makeCircleZone(
      {
        id: 'dra-p-waw-gov',
        code: 'DRA-P EP P12 (WAW)',
        name: 'Warszawa Centrum – obiekty rządowe',
        type: 'DRA-P',
        isStrategic: true,
        lowerLimitAglM: 0,
        upperLimitAglM: 500,
        managerName: 'SOP / PAŻP',
        description:
          'Strefa zakazana nad obiektami najwyższych władz państwowych (Sejm, KPRM, Belweder). Wyjątki wyłącznie dla służb państwowych.',
        source: 'BUILTIN_DEMO',
      },
      52.221,
      21.024,
      1.35,
      32
    ),
    makePolyZone(
      {
        id: 'dra-p-drawsko',
        code: 'DRA-P MRT Drawsko',
        name: 'Poligon Drawski – strefa wojskowa',
        type: 'DRA-P',
        isStrategic: true,
        lowerLimitAglM: 0,
        upperLimitAglM: 600,
        managerName: 'SSRL SZ RP / CSWL Drawsko',
        description: 'Teren wojskowy z aktywnymi ćwiczeniami i trasami MRT. Loty cywilne zakazane.',
        source: 'BUILTIN_DEMO',
      },
      [
        [15.63, 53.55],
        [15.98, 53.56],
        [16.02, 53.39],
        [15.66, 53.36],
      ]
    ),
    makePolyZone(
      {
        id: 'dra-p-orzysz',
        code: 'DRA-P Orzysz',
        name: 'Poligon Orzysz – strefa wojskowa',
        type: 'DRA-P',
        isStrategic: true,
        lowerLimitAglM: 0,
        upperLimitAglM: 600,
        managerName: 'SSRL SZ RP / OSWL Orzysz',
        description: 'Strefa poligonowa o zakazie lotów cywilnych BSP.',
        source: 'BUILTIN_DEMO',
      },
      [
        [21.84, 53.9],
        [22.14, 53.88],
        [22.12, 53.72],
        [21.82, 53.73],
      ]
    ),
    makePolyZone(
      {
        id: 'dra-p-nowa-deba',
        code: 'DRA-P Nowa Dęba',
        name: 'Poligon Nowa Dęba',
        type: 'DRA-P',
        isStrategic: true,
        lowerLimitAglM: 0,
        upperLimitAglM: 600,
        managerName: 'SSRL SZ RP / OSPWL Dęba',
        description: 'Wojskowy obszar poligonowy — bezwzględny zakaz lotów cywilnych.',
        source: 'BUILTIN_DEMO',
      },
      [
        [21.68, 50.45],
        [21.95, 50.45],
        [21.96, 50.32],
        [21.69, 50.31],
      ]
    )
  );

  // DRA-RL (non-CTR): National parks, border strip, strategic infrastructure
  zones.push(
    makePolyZone(
      {
        id: 'dra-rl-tpn',
        code: 'DRA-RL TPN',
        name: 'Tatrzański Park Narodowy',
        type: 'DRA-RL',
        isCtr: false,
        lowerLimitAglM: 0,
        upperLimitAglM: 300,
        managerName: 'Dyrekcja TPN (tpn.gov.pl)',
        managerContact: 'sekretariat@tpn.pl',
        description:
          'Park Narodowy — ochrona fauny i bezpieczeństwa turystów. Loty wyłącznie po uzyskaniu pisemnej zgody dyrektora TPN.',
        source: 'BUILTIN_DEMO',
      },
      [
        [19.77, 49.285],
        [20.13, 49.285],
        [20.13, 49.18],
        [19.77, 49.18],
      ]
    ),
    makePolyZone(
      {
        id: 'dra-rl-kpn',
        code: 'DRA-RL KPN',
        name: 'Kampinoski Park Narodowy',
        type: 'DRA-RL',
        isCtr: false,
        lowerLimitAglM: 0,
        upperLimitAglM: 250,
        managerName: 'Dyrekcja KPN',
        description: 'Obszar chroniony Kampinoskiego Parku Narodowego. Wymagana zgoda Dyrektora KPN.',
        source: 'BUILTIN_DEMO',
      },
      [
        [20.32, 52.38],
        [20.84, 52.35],
        [20.81, 52.26],
        [20.32, 52.28],
      ]
    ),
    makePolyZone(
      {
        id: 'dra-rl-bpn',
        code: 'DRA-RL BPN',
        name: 'Białowieski Park Narodowy',
        type: 'DRA-RL',
        isCtr: false,
        lowerLimitAglM: 0,
        upperLimitAglM: 250,
        managerName: 'Dyrekcja BPN / Straż Graniczna',
        description: 'Park narodowy położony bezpośrednio przy granicy państwa.',
        source: 'BUILTIN_DEMO',
      },
      [
        [23.72, 52.84],
        [23.94, 52.83],
        [23.93, 52.68],
        [23.71, 52.69],
      ]
    ),
    makePolyZone(
      {
        id: 'dra-rl-slowinski',
        code: 'DRA-RL SPN',
        name: 'Słowiński Park Narodowy',
        type: 'DRA-RL',
        isCtr: false,
        lowerLimitAglM: 0,
        upperLimitAglM: 250,
        managerName: 'Dyrekcja SPN',
        description: 'Ochrona wydm ruchomych i ptaków lęgowych. Loty wymagają zgody SPN.',
        source: 'BUILTIN_DEMO',
      },
      [
        [17.08, 54.76],
        [17.57, 54.78],
        [17.58, 54.67],
        [17.1, 54.66],
      ]
    ),
    makePolyZone(
      {
        id: 'dra-rl-border-ne',
        code: 'DRA-RL SG-NE',
        name: 'Strefa przygraniczna Straży Granicznej (NE / E)',
        type: 'DRA-RL',
        isCtr: false,
        isStrategic: true,
        lowerLimitAglM: 0,
        upperLimitAglM: 150,
        managerName: 'Straż Graniczna RP',
        description:
          'Pas czasowo rezerwowany / przygraniczny (Obwód Królewiecki / Litwa / Białoruś). Wysokie ryzyko zakłóceń GNSS. Wymagana zgoda SG.',
        source: 'BUILTIN_DEMO',
      },
      [
        [19.55, 54.42],
        [23.5, 54.42],
        [24.08, 52.0],
        [23.62, 50.05],
        [23.38, 50.08],
        [23.78, 52.0],
        [23.22, 54.22],
        [19.58, 54.28],
      ]
    ),
    makeCircleZone(
      {
        id: 'dra-rl-belchatow',
        code: 'DRA-RL INFRA-BEL',
        name: 'Elektrownia Bełchatów – obiekt strategiczny',
        type: 'DRA-RL',
        isCtr: false,
        isStrategic: true,
        lowerLimitAglM: 0,
        upperLimitAglM: 300,
        managerName: 'PGE GiEK / PAŻP',
        description: 'Infrastruktura krytyczna energetyki. Zakaz lotów bez zgody zarządzającego.',
        source: 'BUILTIN_DEMO',
      },
      51.266,
      19.327,
      2.2,
      28
    ),
    makeCircleZone(
      {
        id: 'dra-rl-gdansk-refinery',
        code: 'DRA-RL INFRA-GDN',
        name: 'Rafineria / Port Gdańsk – obiekt strategiczny',
        type: 'DRA-RL',
        isCtr: false,
        isStrategic: true,
        lowerLimitAglM: 0,
        upperLimitAglM: 200,
        managerName: 'Operator infrastruktury krytycznej',
        description: 'Obiekt strategiczny (paliwa / infrastruktura portowa). Wymagana zgoda zarządzającego.',
        source: 'BUILTIN_DEMO',
      },
      54.342,
      18.725,
      1.7,
      28
    )
  );

  // DRA-R: Restricted
  zones.push(
    makeCircleZone(
      {
        id: 'dra-r-babice',
        code: 'DRA-R EPBC',
        name: 'Lotnisko Warszawa-Babice (ATZ)',
        type: 'DRA-R',
        isCtr: false,
        lowerLimitAglM: 0,
        upperLimitAglM: 150,
        managerName: 'CUL Babice / LPR',
        description: 'Ruch samolotów lekkich i śmigłowców LPR. Wymagana koordynacja i zgoda zarządzającego.',
        source: 'BUILTIN_DEMO',
      },
      52.2689,
      20.9111,
      2.8,
      32
    ),
    makeCircleZone(
      {
        id: 'dra-r-hems-wro',
        code: 'DRA-R HEMS-WRO',
        name: 'Lądowisko LPR / szpital Wrocław (przykład)',
        type: 'DRA-R',
        isCtr: false,
        lowerLimitAglM: 0,
        upperLimitAglM: 120,
        managerName: 'Lotnicze Pogotowie Ratunkowe',
        description: 'Strefa podejścia śmigłowca medycznego HEMS. Wymagana zgoda i bezwzględne ustąpienie pierwszeństwa.',
        source: 'BUILTIN_DEMO',
      },
      51.073,
      17.028,
      0.9,
      24
    )
  );

  // DRA-T: Technical requirements zone
  zones.push(
    makePolyZone(
      {
        id: 'dra-t-waw-tech',
        code: 'DRA-T WAW-MID',
        name: 'Strefa techniczna – Warszawa korytarz miejski',
        type: 'DRA-T',
        lowerLimitAglM: 0,
        upperLimitAglM: 120,
        managerName: 'PAŻP',
        technicalRequirements:
          'Aktywny system Remote ID (DRI), dwukierunkowy kanał C2 z funkcją Failsafe RTH oraz stały check-in w DroneTower.',
        description:
          'Przykładowa strefa techniczna DRA-T z dodatkowymi wymogami wyposażenia BSP określonymi przez PAŻP.',
        source: 'BUILTIN_DEMO',
      },
      [
        [20.97, 52.255],
        [21.055, 52.255],
        [21.055, 52.205],
        [20.97, 52.205],
      ]
    )
  );

  // DRA-U: U-Space zone
  zones.push(
    makePolyZone(
      {
        id: 'dra-u-gzm',
        code: 'DRA-U GZM-TEST',
        name: 'Strefa U-Space – Obszar Metropolitalny GZM',
        type: 'DRA-U',
        lowerLimitAglM: 0,
        upperLimitAglM: 120,
        managerName: 'PAŻP / USSP',
        uspaceProvider: 'Zweryfikowany dostawca usług U-Space (CIS/USSP)',
        description:
          'Strefa testowa U-Space. Loty wyłącznie przy użyciu usług informacji o ruchu, identyfikacji sieciowej oraz autoryzacji lotu U-Space.',
        source: 'BUILTIN_DEMO',
      },
      [
        [18.93, 50.31],
        [19.12, 50.31],
        [19.12, 50.22],
        [18.93, 50.22],
      ]
    )
  );

  // DRA-I: Information zones
  zones.push(
    makePolyZone(
      {
        id: 'dra-i-gdansk-bay',
        code: 'DRA-I GDN-GNSS',
        name: 'Zatoka Gdańska – informacja nawigacyjna GNSS',
        type: 'DRA-I',
        lowerLimitAglM: 0,
        upperLimitAglM: 120,
        managerName: 'PAŻP / FIS Gdańsk',
        description:
          'Zgoda nie jest wymagana. Ostrzeżenie nawigacyjne: okresowe zakłócenia sygnału GNSS (jamming/spoofing) w rejonie Bałtyku oraz wzmożony ruch śmigłowców morskich.',
        source: 'BUILTIN_DEMO',
      },
      [
        [18.4, 54.68],
        [19.45, 54.68],
        [19.45, 54.34],
        [18.48, 54.34],
      ]
    ),
    makeCircleZone(
      {
        id: 'dra-i-leszno-glider',
        code: 'DRA-I EPLS',
        name: 'Rejon szybowcowy Leszno – ostrzeżenie',
        type: 'DRA-I',
        lowerLimitAglM: 0,
        upperLimitAglM: 120,
        managerName: 'CSS Leszno / FIS Poznań',
        description:
          'Zgoda nie jest wymagana. Wzmożony ruch szybowców i holówek na niskich wysokościach — zachowaj wzmożoną obserwację VLOS.',
        source: 'BUILTIN_DEMO',
      },
      51.835,
      16.522,
      8.5,
      28
    )
  );

  return zones;
}

export const POLAND_DEMO_ZONES: AirspaceZoneFeature[] = buildPolandDemoZones();

export const POLAND_DEMO_ZONES_FC: FeatureCollection<
  Polygon | MultiPolygon,
  AirspaceZoneProperties
> = {
  type: 'FeatureCollection',
  features: POLAND_DEMO_ZONES,
};
