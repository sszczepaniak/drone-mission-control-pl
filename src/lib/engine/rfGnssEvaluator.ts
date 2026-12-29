import distance from '@turf/distance';
import { point } from '@turf/helpers';
import type {
  ActiveZoneEvaluation,
  EmiSource,
  EvaluationStatus,
  FactorAssessment,
  GnssRfData,
  KpIndexData,
  LatLng,
} from '@/types/mission';

function isInBalticEastPolandSpoofingCorridor(pos: LatLng): boolean {
  // Known elevated GNSS interference/spoofing region (northern/eastern Poland & Baltic coast)
  return (pos.lat >= 53.75 && pos.lng >= 17.8) || (pos.lng >= 22.8 && pos.lat >= 50.5);
}

export function evaluateRfAndGnss(
  kp: KpIndexData,
  gnss: GnssRfData,
  position: LatLng,
  activeZones: ActiveZoneEvaluation[],
  emiSources: EmiSource[]
): FactorAssessment[] {
  // 1. KP Index
  let kpStatus: EvaluationStatus = 'GO';
  let kpSummary = `Niska aktywność geomagnetyczna (Kp ${kp.currentKp.toFixed(1)}) — małe ryzyko zakłóceń GNSS i łączności.`;
  if (kp.currentKp >= 5) {
    kpStatus = 'NO_GO';
    kpSummary = `Burza geomagnetyczna (Kp ${kp.currentKp.toFixed(1)}, ${kp.gScale}) — wysokie ryzyko zakłóceń GNSS i kompasu!`;
  } else if (kp.currentKp >= 4) {
    kpStatus = 'CAUTION';
    kpSummary = `Podwyższona aktywność słoneczna (Kp ${kp.currentKp.toFixed(1)}) — możliwe niestabilności sygnału GNSS.`;
  }

  const upcomingStorm = kp.maxKpNext24h >= 5;
  const kpDetails: string[] = [
    `Bieżący indeks Kp: ${kp.currentKp.toFixed(1)} (${kp.gScale})`,
    `Maksymalna prognoza Kp (24h): ${kp.maxKpNext24h.toFixed(1)}`,
    'Kp 0–3: warunki spokojne | Kp 4: podwyższone ryzyko | Kp ≥ 5: burza geomagnetyczna (G1+)',
  ];
  if (upcomingStorm && kp.currentKp < 5) {
    kpDetails.push(
      `UWAGA: w ciągu najbliższych 24h prognozowana burza magnetyczna (Kp ${kp.maxKpNext24h.toFixed(1)})!`
    );
    if (kpStatus === 'GO') kpStatus = 'CAUTION';
  }

  const kpFactor: FactorAssessment = {
    id: 'kp',
    title: 'KP Index (aktywność słoneczna)',
    status: kpStatus,
    summary: kpSummary,
    valueLabel: `Kp ${kp.currentKp.toFixed(1)} · maks. 24h: ${kp.maxKpNext24h.toFixed(1)}`,
    details: kpDetails,
    recommendation:
      kpStatus === 'NO_GO'
        ? 'Unikaj lotów wymagających precyzyjnego GNSS; rozważ przełożenie misji lub lot w trybie ATTI wyłącznie dla doświadczonych pilotów.'
        : kpStatus === 'CAUTION'
          ? 'Monitoruj liczbę satelitów i HDOP, nie polegaj wyłącznie na automatycznym RTH.'
          : 'Aktywność geomagnetyczna w normie.',
    sourceLabel: kp.source === 'NOAA_SWPC_LIVE' ? 'NOAA SWPC live' : 'Dane zastępcze',
    metrics: {
      currentKp: Number(kp.currentKp.toFixed(1)),
      maxKp24h: Number(kp.maxKpNext24h.toFixed(1)),
    },
  };

  // 2. GNSS Jamming
  let jamStatus: EvaluationStatus = 'GO';
  let jamSummary = 'Brak wykrytych istotnych zakłóceń GNSS w komórce H3.';
  if (gnss.targetLevel === 'HIGH') {
    jamStatus = 'NO_GO';
    jamSummary = `SILNY JAMMING GNSS (${gnss.targetScore?.toFixed(1) ?? '>10'}% zdegradowanych odczytów ADS-B) — wysokie ryzyko utraty pozycji!`;
  } else if (gnss.targetLevel === 'MEDIUM') {
    jamStatus = 'CAUTION';
    jamSummary = `Umiarkowane zakłócenia GNSS (${gnss.targetScore?.toFixed(1) ?? '2–10'}% odczytów) — zachowaj wzmożoną ostrożność.`;
  } else if (gnss.targetLevel === 'UNKNOWN') {
    jamStatus = 'CAUTION';
    jamSummary = 'Brak wystarczających danych ADS-B dla tej komórki H3 — zweryfikuj liczbę satelitów przed startem.';
  }

  const jamFactor: FactorAssessment = {
    id: 'gnss_jamming',
    title: 'Jamming GNSS',
    status: jamStatus,
    summary: jamSummary,
    valueLabel:
      gnss.targetScore !== null
        ? `${gnss.targetLevel} (${gnss.targetScore.toFixed(1)}%)`
        : 'BRAK DANYCH',
    details: [
      `Komórka H3 (res 4): ${gnss.targetH3}`,
      `Próbka statków powietrznych: ${gnss.totalAircraft} (zdegradowane: ${gnss.badAircraft})`,
      `Data danych: ${gnss.datasetDate} (aktualizacja dobowa z ADS-B / GPSJam.org)`,
      'Celowe zakłócanie GNSS powoduje częściową lub całkowitą utratę satelitów i dryf drona.',
    ],
    recommendation:
      jamStatus === 'NO_GO'
        ? 'Nie polegaj na GNSS/RTH w tym rejonie — rozważ odwołanie misji komercyjnej lub lot poza strefą zakłóceń.'
        : 'Po uruchomieniu BSP odczekaj na stabilny FIX, sprawdź HDOP oraz zachowaj pełną gotowość do ręcznego sterowania (ATTI).',
    sourceLabel:
      gnss.source === 'GPSJAM_LIVE' ? `GPSJam.org (${gnss.datasetDate})` : 'Model regionalny (brak połączenia GPSJam)',
    metrics: {
      level: gnss.targetLevel,
      score: gnss.targetScore,
      totalAircraft: gnss.totalAircraft,
      badAircraft: gnss.badAircraft,
    },
  };

  // 3. GNSS Spoofing
  const inCorridor = isInBalticEastPolandSpoofingCorridor(position);
  let spoofStatus: EvaluationStatus = 'GO';
  let spoofSummary = 'Niskie ryzyko spoofingu GNSS — brak korelacji z aktywnymi strefami zakłóceń.';
  if (gnss.targetLevel === 'HIGH' && inCorridor) {
    spoofStatus = 'CAUTION';
    spoofSummary = 'PODWYŻSZONE / WYSOKIE ryzyko spoofingu GNSS w korytarzu północno-wschodnim / bałtyckim.';
  } else if (gnss.targetLevel === 'MEDIUM' || gnss.targetLevel === 'HIGH' || inCorridor) {
    spoofStatus = 'CAUTION';
    spoofSummary = inCorridor
      ? 'Lokalizacja w regionie okresowych anomalii spoofingu GNSS (Bałtyk / granica NE).'
      : 'Wykryty jamming GNSS zwiększa prawdopodobieństwo towarzyszącego spoofingu.';
  }

  const spoofFactor: FactorAssessment = {
    id: 'gnss_spoofing',
    title: 'Spoofing GNSS',
    status: spoofStatus,
    summary: spoofSummary,
    valueLabel:
      gnss.targetLevel === 'HIGH' && inCorridor
        ? 'WYSOKIE RYZYKO'
        : spoofStatus === 'CAUTION'
          ? 'PODWYŻSZONE'
          : 'NISKIE',
    details: [
      'Spoofing polega na nadawaniu fałszywego sygnału GNSS udającego satelity — dron może wyświetlać nieprawdziwą pozycję lub odlecieć w niewłaściwym kierunku.',
      'Źródło: ocena korelacyjna z danych GPSJam.org i korytarzy zakłóceń (brak darmowego otwartego API live dla spoofingu).',
      'Kluczowa weryfikacja: porównaj pozycję drona na mapie aplikacji z rzeczywistym miejscem startu przed uzbrojeniem silników.',
    ],
    recommendation:
      spoofStatus === 'CAUTION'
        ? 'Przed startem zweryfikuj zgodność Home Point z realnym terenem. Przy skoku pozycji na mapie natychmiast przejdź na sterowanie ręczne.'
        : 'Zawsze potwierdzaj poprawny Home Point przed startem.',
    sourceLabel: 'Analiza korelacyjna + strefy ryzyka (brak darmowego API live)',
  };

  // 4. RC Link Jamming & local EMI
  const nearStrategicOrMilitary = activeZones.some(
    (z) => z.zone.type === 'DRA-P' || z.zone.isStrategic
  );
  const takeoffPt = point([position.lng, position.lat]);
  let closeEmiCount = 0;
  let closestEmiM = Infinity;
  for (const src of emiSources) {
    if (src.lineCoords && src.lineCoords.length >= 2) {
      // approximate closest vertex for fast check (exact line distance in planner evaluator)
      for (const [lat, lng] of src.lineCoords) {
        const d = distance(takeoffPt, point([lng, lat]), { units: 'meters' });
        if (d < closestEmiM) closestEmiM = d;
        if (d <= 150) {
          closeEmiCount++;
          break;
        }
      }
    } else {
      const d = distance(takeoffPt, point([src.lng, src.lat]), { units: 'meters' });
      if (d < closestEmiM) closestEmiM = d;
      if (d <= 150) closeEmiCount++;
    }
  }

  let rcStatus: EvaluationStatus = 'GO';
  let rcSummary = 'Brak zgłoszonych źródeł celowego zakłócania łącza RC w pobliżu.';
  const rcDetails: string[] = [
    'Jamming transmisji RC link zakłóca łączność między kontrolerem a dronem, mogąc wywołać utratę kontroli lub uruchomienie Failsafe.',
    'Brak publicznego ogólnopolskiego API live dla celowego jammingu RC — ocena bazuje na bliskości obiektów strategicznych oraz źródeł EMI.',
  ];
  if (nearStrategicOrMilitary) {
    rcStatus = 'CAUTION';
    rcSummary = 'Bliskość strefy DRA-P / obiektu strategicznego — możliwe systemy antydronowe (C-UAS) i zakłócanie RC!';
    rcDetails.push('Obiekty rządowe, wojskowe i infrastruktura krytyczna mogą być chronione systemami zakłócającymi łącze RC/GNSS.');
  } else if (closeEmiCount > 0) {
    rcStatus = 'CAUTION';
    rcSummary = `W promieniu 150 m wykryto ${closeEmiCount} źródeł EMI (najbliższe: ${Math.round(closestEmiM)} m) — możliwe osłabienie zasięgu RC.`;
    rcDetails.push(`Źródła EMI (maszty BTS, linie energetyczne, konstrukcje stalowe) mogą generować zakłócenia w pasmach 2.4/5.8 GHz.`);
  }

  const rcFactor: FactorAssessment = {
    id: 'rc_jamming',
    title: 'Jamming transmisji (RC link)',
    status: rcStatus,
    summary: rcSummary,
    valueLabel: nearStrategicOrMilitary
      ? 'RYZYKO C-UAS'
      : closeEmiCount > 0
        ? `EMI (${closeEmiCount} w 150 m)`
        : 'NISKIE',
    details: rcDetails,
    recommendation:
      rcStatus === 'CAUTION'
        ? 'Skonfiguruj i przetestuj Failsafe RTH (wysokość powrotu > przeszkody), zachowuj nieprzerwaną widoczność VLOS i obserwuj siłę sygnału RC.'
        : 'Ustaw wysokość RTH powyżej najwyższych przeszkód w okolicy.',
    sourceLabel: 'Strefy strategiczne + EMI (OSM/ręczne)',
  };

  return [kpFactor, jamFactor, spoofFactor, rcFactor];
}
