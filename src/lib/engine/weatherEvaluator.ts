import type {
  DroneSpec,
  EvaluationStatus,
  FactorAssessment,
  HourlyWeatherSlot,
  HourlyWindowEvaluation,
  WeatherData,
} from '@/types/mission';

const COMPASS_PL = [
  'N (północny)',
  'NNE',
  'NE (północno-wschodni)',
  'ENE',
  'E (wschodni)',
  'ESE',
  'SE (południowo-wschodni)',
  'SSE',
  'S (południowy)',
  'SSW',
  'SW (południowo-zachodni)',
  'WSW',
  'W (zachodni)',
  'WNW',
  'NW (północno-zachodni)',
  'NNW',
];

const COMPASS_SHORT = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
];

export function degreesToCompassPl(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 22.5) % 16;
  return COMPASS_PL[idx];
}

export function degreesToCompassShort(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 22.5) % 16;
  return COMPASS_SHORT[idx];
}

export function getWindAtAltitude(
  altitudeAglM: number,
  wind10mMs: number,
  wind80mMs: number,
  wind120mMs: number
): number {
  if (altitudeAglM <= 10) return wind10mMs;
  if (altitudeAglM <= 80) {
    const t = (altitudeAglM - 10) / 70;
    return wind10mMs + t * (wind80mMs - wind10mMs);
  }
  const t = Math.min(1, (altitudeAglM - 80) / 40);
  return wind80mMs + t * (wind120mMs - wind80mMs);
}

export function isThunderstormCode(code: number): boolean {
  return code === 95 || code === 96 || code === 99;
}

export function isFogCode(code: number): boolean {
  return code === 45 || code === 48;
}

export function isPrecipitationCode(code: number): boolean {
  return (
    (code >= 51 && code <= 67) ||
    (code >= 71 && code <= 77) ||
    (code >= 80 && code <= 86) ||
    isThunderstormCode(code)
  );
}

export function describeWmoCodePl(code: number): string {
  if (code === 0) return 'Bezchmurnie';
  if (code <= 2) return 'Częściowe zachmurzenie';
  if (code === 3) return 'Pochmurno';
  if (code === 45 || code === 48) return 'Mgła / osadzająca się szadź';
  if (code >= 51 && code <= 55) return 'Mżawka';
  if (code === 56 || code === 57) return 'Marznąca mżawka';
  if (code >= 61 && code <= 65) return 'Deszcz';
  if (code === 66 || code === 67) return 'Marznący deszcz';
  if (code >= 71 && code <= 75) return 'Śnieg';
  if (code === 77) return 'Ziarna śnieżne';
  if (code >= 80 && code <= 82) return 'Przelotne opady deszczu';
  if (code === 85 || code === 86) return 'Przelotne opady śniegu';
  if (code === 95) return 'Burza z wyładowaniami';
  if (code === 96 || code === 99) return 'Burza z gradem';
  return `Kod pogodowy WMO ${code}`;
}

export function evaluateWeather(
  weather: WeatherData,
  drone: DroneSpec,
  plannedAltitudeAglM: number
): {
  factors: FactorAssessment[];
  hourlyWindows: HourlyWindowEvaluation[];
  nextGoodWindow: string | null;
} {
  const c = weather.current;
  const altWindMs = getWindAtAltitude(
    plannedAltitudeAglM,
    c.windSpeed10mMs,
    c.windSpeed80mMs,
    c.windSpeed120mMs
  );
  const maxMeasuredWind = Math.max(c.windSpeed10mMs, c.windGusts10mMs, altWindMs);
  const windRatio = maxMeasuredWind / Math.max(0.1, drone.maxWindSpeedMs);
  const compassFull = degreesToCompassPl(c.windDirection10mDeg);
  const compassShort = degreesToCompassShort(c.windDirection10mDeg);

  // 1. Wind factor
  let windStatus: EvaluationStatus = 'GO';
  let windSummary = `Wiatr w bezpiecznym zakresie (${c.windSpeed10mMs.toFixed(1)} m/s, porywy ${c.windGusts10mMs.toFixed(1)} m/s).`;
  if (maxMeasuredWind > drone.maxWindSpeedMs) {
    windStatus = 'NO_GO';
    windSummary = `NIEDOPUSZCZALNE: wiatr (${maxMeasuredWind.toFixed(1)} m/s) przekracza limit producenta BSP (${drone.maxWindSpeedMs.toFixed(1)} m/s).`;
  } else if (windRatio >= 0.8) {
    windStatus = 'CAUTION';
    windSummary = `Silny wiatr blisko limitu BSP (${Math.round(windRatio * 100)}% wartości maksymalnej producenta).`;
  }

  const windFactor: FactorAssessment = {
    id: 'wind',
    title: 'Siła i kierunek wiatru',
    status: windStatus,
    summary: windSummary,
    valueLabel: `${c.windSpeed10mMs.toFixed(1)} / porywy ${c.windGusts10mMs.toFixed(1)} m/s · ${compassShort}`,
    details: [
      `Wiatr 10 m AGL: ${c.windSpeed10mMs.toFixed(1)} m/s (kierunek ${compassFull}, ${Math.round(c.windDirection10mDeg)}°)`,
      `Porywy (10 m): ${c.windGusts10mMs.toFixed(1)} m/s`,
      `Szacowany wiatr na ${plannedAltitudeAglM} m AGL: ${altWindMs.toFixed(1)} m/s (80 m: ${c.windSpeed80mMs.toFixed(1)} m/s, 120 m: ${c.windSpeed120mMs.toFixed(1)} m/s)`,
      `Limit producenta BSP: ${drone.maxWindSpeedMs.toFixed(1)} m/s — przekroczenie jest niedopuszczalne`,
      `Dron leci względem powietrza: planuj lot pod wiatr na początku misji, aby wracać z wiatrem.`,
    ],
    recommendation:
      windStatus === 'NO_GO'
        ? 'Odwołaj lot lub obniż wysokość / poczekaj na spadek prędkości wiatru poniżej limitu BSP.'
        : windStatus === 'CAUTION'
          ? 'Skróć trasę, unikaj lotów z wiatrem od siebie i zachowaj większą rezerwę baterii na powrót.'
          : 'Uwzględnij kierunek wiatru na każdym etapie lotu (start, przelot, powrót RTH).',
    sourceLabel: weather.source === 'OPEN_METEO_LIVE' ? 'Open-Meteo live' : 'Dane zastępcze (fallback)',
    metrics: {
      wind10mMs: Number(c.windSpeed10mMs.toFixed(1)),
      gustsMs: Number(c.windGusts10mMs.toFixed(1)),
      altWindMs: Number(altWindMs.toFixed(1)),
      directionDeg: Math.round(c.windDirection10mDeg),
      directionShort: compassShort,
      limitMs: drone.maxWindSpeedMs,
      ratioPct: Math.round(windRatio * 100),
    },
  };

  // 2. Temperature factor
  let tempStatus: EvaluationStatus = 'GO';
  let tempSummary = `Temperatura (${c.temperatureC.toFixed(1)}°C) mieści się w zakresie pracy BSP.`;
  const tempDetails: string[] = [
    `Temperatura powietrza: ${c.temperatureC.toFixed(1)}°C (odczuwalna dla pilota: ${c.apparentTempC.toFixed(1)}°C)`,
    `Zakres producenta BSP: ${drone.minTempC}°C do ${drone.maxTempC}°C`,
  ];

  if (c.temperatureC < drone.minTempC || c.temperatureC > drone.maxTempC) {
    tempStatus = 'NO_GO';
    tempSummary = `NIEDOZWOLONE: temperatura (${c.temperatureC.toFixed(1)}°C) poza zakresem producenta (${drone.minTempC}..${drone.maxTempC}°C).`;
  } else if (
    c.temperatureC <= drone.minTempC + 3 ||
    c.temperatureC >= drone.maxTempC - 3 ||
    c.apparentTempC < 0 ||
    c.apparentTempC > 32
  ) {
    tempStatus = 'CAUTION';
    if (c.temperatureC <= drone.minTempC + 3) {
      tempSummary = `Niska temperatura blisko dolnego limitu BSP — spadek wydajności baterii LiPo.`;
    } else if (c.temperatureC >= drone.maxTempC - 3) {
      tempSummary = `Wysoka temperatura blisko górnego limitu BSP — ryzyko przegrzania elektroniki.`;
    } else {
      tempSummary = `Trudny komfort termiczny pilota (odczuwalna ${c.apparentTempC.toFixed(1)}°C).`;
    }
  }

  if (c.temperatureC < 10) {
    tempDetails.push(
      'Ogniwa LiPo w niskiej temperaturze tracą pojemność i szybciej obniżają napięcie — ogrzej baterie przed startem (min. 20°C).'
    );
  }
  if (c.apparentTempC < 0) {
    tempDetails.push(
      'Mróz / wind chill obniża sprawność dłoni pilota i skraca czas pracy telefonu/kontrolera — zaplanuj ochronę termiczną.'
    );
  } else if (c.apparentTempC > 30) {
    tempDetails.push(
      'Upał zmniejsza komfort pilota i może powodować ściemnianie/przegrzewanie ekranu aparatury.'
    );
  }

  const tempFactor: FactorAssessment = {
    id: 'temperature',
    title: 'Temperatura (BSP i pilot)',
    status: tempStatus,
    summary: tempSummary,
    valueLabel: `${c.temperatureC.toFixed(1)}°C (odcz. ${c.apparentTempC.toFixed(1)}°C)`,
    details: tempDetails,
    recommendation:
      tempStatus === 'NO_GO'
        ? 'Nie uruchamiaj lotu poza zakresem temperatur z instrukcji BSP.'
        : tempStatus === 'CAUTION'
          ? 'Skróć czas lotu, ogrzej baterie / chroń przed słońcem i zadbaj o komfort termiczny pilota.'
          : 'Warunki termiczne odpowiednie dla BSP i operatora.',
    sourceLabel: weather.source === 'OPEN_METEO_LIVE' ? 'Open-Meteo live' : 'Dane zastępcze',
    metrics: {
      tempC: Number(c.temperatureC.toFixed(1)),
      apparentTempC: Number(c.apparentTempC.toFixed(1)),
      minTempC: drone.minTempC,
      maxTempC: drone.maxTempC,
    },
  };

  // 3. Precipitation & Fog / Visibility factor
  const hasActivePrecip =
    c.precipitationMm > 0.1 ||
    c.rainMm > 0.1 ||
    c.snowfallMm > 0.05 ||
    isPrecipitationCode(c.weatherCode);
  const hasFog = isFogCode(c.weatherCode) || c.visibilityM < 1500;
  const lowVis = c.visibilityM < 3000;
  const icingRisk = c.temperatureC >= -5 && c.temperatureC <= 4 && c.relativeHumidityPct >= 85;
  const hasIpProtection = drone.ipRating !== 'NONE';

  let precipStatus: EvaluationStatus = 'GO';
  let precipSummary = `Brak opadów, dobra widzialność (${(c.visibilityM / 1000).toFixed(1)} km).`;
  const precipDetails: string[] = [
    `Zjawisko: ${describeWmoCodePl(c.weatherCode)}`,
    `Opad bieżący: ${c.precipitationMm.toFixed(1)} mm/h (deszcz: ${c.rainMm.toFixed(1)}, śnieg: ${c.snowfallMm.toFixed(1)})`,
    `Widzialność: ${(c.visibilityM / 1000).toFixed(1)} km | Wilgotność: ${Math.round(c.relativeHumidityPct)}% | Punkt rosy: ${c.dewPointC.toFixed(1)}°C`,
    `Odporność BSP: ${drone.ipRating === 'NONE' ? 'BRAK klasy IP (zakaz lotu w deszczu)' : drone.ipRating}`,
  ];

  if (hasActivePrecip && !hasIpProtection) {
    precipStatus = 'NO_GO';
    precipSummary = `Opady atmosferyczne przy braku odporności IP w BSP — lot niebezpieczny.`;
  } else if (hasFog) {
    precipStatus = 'NO_GO';
    precipSummary = `Mgła / bardzo słaba widzialność (${Math.round(c.visibilityM)} m) — ryzyko utraty kontaktu VLOS.`;
  } else {
    if (hasActivePrecip && hasIpProtection) {
      precipStatus = 'CAUTION';
      precipSummary = `Opady mimo klasy ${drone.ipRating} — zakłócona laminarność opływu śmigieł i gorszy komfort pilota.`;
    }
    if (lowVis && precipStatus === 'GO') {
      precipStatus = 'CAUTION';
      precipSummary = `Ograniczona widzialność (${(c.visibilityM / 1000).toFixed(1)} km) — ogranicz zasięg VLOS.`;
    }
    if (icingRisk) {
      if (precipStatus === 'GO') {
        precipStatus = 'CAUTION';
        precipSummary = `Ryzyko oblodzenia śmigieł i kondensacji (temp. ${c.temperatureC.toFixed(1)}°C, wilg. ${Math.round(c.relativeHumidityPct)}%).`;
      }
      precipDetails.push(
        'UWAGA: temperatura bliska 0°C i wysoka wilgotność grożą oblodzeniem śmigieł (utrata laminarności opływu i siły nośnej).'
      );
    }
  }

  const precipFactor: FactorAssessment = {
    id: 'precipitation_fog',
    title: 'Opady i mgła (VLOS / IP)',
    status: precipStatus,
    summary: precipSummary,
    valueLabel: `${c.precipitationMm.toFixed(1)} mm/h · ${(c.visibilityM / 1000).toFixed(1)} km`,
    details: precipDetails,
    recommendation:
      precipStatus === 'NO_GO'
        ? 'Przełóż lot do ustąpienia opadów i poprawy widzialności VLOS.'
        : precipStatus === 'CAUTION'
          ? 'Monitoruj śmigła pod kątem kropli/szronu, ogranicz dystans lotu i zadbaj o osłonę aparatury.'
          : 'Dobra widzialność i brak opadów sprzyjają lotom VLOS.',
    sourceLabel: weather.source === 'OPEN_METEO_LIVE' ? 'Open-Meteo live' : 'Dane zastępcze',
    metrics: {
      precipMm: Number(c.precipitationMm.toFixed(1)),
      visibilityM: Math.round(c.visibilityM),
      humidityPct: Math.round(c.relativeHumidityPct),
      icingRisk: icingRisk ? 1 : 0,
      ipRating: drone.ipRating,
    },
  };

  // 4. Thunderstorm factor
  const stormNow = isThunderstormCode(c.weatherCode);
  const next2hStorm = weather.hourly
    .slice(0, 2)
    .some((h) => isThunderstormCode(h.weatherCode));
  const next6hStorm = weather.hourly
    .slice(0, 6)
    .some((h) => isThunderstormCode(h.weatherCode));

  let stormStatus: EvaluationStatus = 'GO';
  let stormSummary = 'Brak burz i wyładowań w prognozie krótkoterminowej.';
  if (stormNow || next2hStorm) {
    stormStatus = 'NO_GO';
    stormSummary = stormNow
      ? 'BURZA W TOKU: wyładowania elektromagnetyczne — natychmiast odwołaj lot!'
      : 'Prognozowana burza w ciągu najbliższych 2 godzin — przełóż lot na inny termin.';
  } else if (next6hStorm || c.capeJKg >= 1000) {
    stormStatus = 'CAUTION';
    stormSummary = next6hStorm
      ? 'Możliwa burza w ciągu 3–6 godzin — skróć okno operacyjne.'
      : `Podwyższona niestabilność atmosfery (CAPE ${Math.round(c.capeJKg)} J/kg) — możliwy szybki rozwój komórek burzowych.`;
  }

  const stormFactor: FactorAssessment = {
    id: 'thunderstorm',
    title: 'Burza i wyładowania',
    status: stormStatus,
    summary: stormSummary,
    valueLabel: stormNow
      ? 'BURZA AKTYWNA'
      : next2hStorm
        ? 'Ryzyko < 2h'
        : next6hStorm
          ? 'Ryzyko 3–6h'
          : `Brak (CAPE ${Math.round(c.capeJKg)})`,
    details: [
      `Wyładowania mogą zakłócić elektronikę, kompas, GNSS lub uszkodzić BSP w locie.`,
      `Energia konwekcyjna CAPE: ${Math.round(c.capeJKg)} J/kg`,
      next2hStorm
        ? 'Prognoza godzinowa wskazuje kod burzowy WMO 95/96/99 w ciągu 2h.'
        : next6hStorm
          ? 'Prognoza godzinowa wskazuje ryzyko burzy w ciągu 6h.'
          : 'Brak kodów burzowych (WMO 95–99) w najbliższych 6 godzinach.',
    ],
    recommendation:
      stormStatus === 'NO_GO'
        ? 'W miarę możliwości przełóż lot na inny termin — nie startuj przed burzą ani w jej trakcie.'
        : stormStatus === 'CAUTION'
          ? 'Śledź radar burzowy i bądź gotowy do natychmiastowego lądowania przy zbliżaniu się chmur cumulonimbus.'
          : 'Brak zagrożeń burzowych — zachowaj standardową obserwację nieba.',
    sourceLabel: weather.source === 'OPEN_METEO_LIVE' ? 'Open-Meteo live' : 'Dane zastępcze',
    metrics: {
      capeJKg: Math.round(c.capeJKg),
      stormNow: stormNow ? 1 : 0,
      next2hStorm: next2hStorm ? 1 : 0,
    },
  };

  // 5. 24h Hourly Flight Window Evaluation
  const hourlyWindows: HourlyWindowEvaluation[] = weather.hourly
    .slice(0, 24)
    .map((slot) => evaluateHourlySlot(slot, drone, plannedAltitudeAglM));

  const nextGood = hourlyWindows.find((w) => w.status === 'GO');

  return {
    factors: [windFactor, tempFactor, precipFactor, stormFactor],
    hourlyWindows,
    nextGoodWindow: nextGood ? nextGood.hourLabel : null,
  };
}

function evaluateHourlySlot(
  slot: HourlyWeatherSlot,
  drone: DroneSpec,
  plannedAltitudeAglM: number
): HourlyWindowEvaluation {
  const reasons: string[] = [];
  let status: EvaluationStatus = 'GO';
  const elevate = (next: EvaluationStatus, reason: string) => {
    reasons.push(reason);
    if (next === 'NO_GO') status = 'NO_GO';
    else if (next === 'CAUTION' && status === 'GO') status = 'CAUTION';
  };

  const altWind = getWindAtAltitude(
    plannedAltitudeAglM,
    slot.windSpeed10mMs,
    slot.windSpeed80mMs,
    slot.windSpeed120mMs
  );
  const maxWind = Math.max(slot.windSpeed10mMs, slot.windGusts10mMs, altWind);
  if (maxWind > drone.maxWindSpeedMs) {
    elevate('NO_GO', `Wiatr ${maxWind.toFixed(1)} m/s > limit ${drone.maxWindSpeedMs} m/s`);
  } else if (maxWind >= drone.maxWindSpeedMs * 0.8) {
    elevate('CAUTION', `Silny wiatr ${maxWind.toFixed(1)} m/s`);
  }

  if (slot.temperatureC < drone.minTempC || slot.temperatureC > drone.maxTempC) {
    elevate('NO_GO', `Temp. ${slot.temperatureC.toFixed(0)}°C poza zakresem`);
  } else if (slot.apparentTempC < 0 || slot.apparentTempC > 32) {
    elevate('CAUTION', `Odcz. temp. ${slot.apparentTempC.toFixed(0)}°C`);
  }

  if (isThunderstormCode(slot.weatherCode)) {
    elevate('NO_GO', 'Burza');
  } else if (slot.capeJKg >= 1000) {
    elevate('CAUTION', 'CAPE wysokie');
  }

  const precip = slot.precipitationMm > 0.1 || isPrecipitationCode(slot.weatherCode);
  if (precip && drone.ipRating === 'NONE') {
    elevate('NO_GO', `Opad ${slot.precipitationMm.toFixed(1)} mm/h`);
  } else if (precip) {
    elevate('CAUTION', `Opad ${slot.precipitationMm.toFixed(1)} mm/h`);
  }

  if (isFogCode(slot.weatherCode) || slot.visibilityM < 1500) {
    elevate('NO_GO', `Mgła / widoczność ${(slot.visibilityM / 1000).toFixed(1)} km`);
  } else if (slot.visibilityM < 3000) {
    elevate('CAUTION', `Widoczność ${(slot.visibilityM / 1000).toFixed(1)} km`);
  }

  const d = new Date(slot.time);
  const hourLabel = Number.isNaN(d.getTime())
    ? slot.time.slice(11, 16)
    : `${String(d.getHours()).padStart(2, '0')}:00`;

  return {
    time: slot.time,
    hourLabel,
    status,
    windMs: Number(slot.windSpeed10mMs.toFixed(1)),
    gustMs: Number(slot.windGusts10mMs.toFixed(1)),
    tempC: Number(slot.temperatureC.toFixed(1)),
    precipMm: Number(slot.precipitationMm.toFixed(1)),
    visibilityM: Math.round(slot.visibilityM),
    weatherCode: slot.weatherCode,
    reasons,
  };
}
