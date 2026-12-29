import bearing from '@turf/bearing';
import distance from '@turf/distance';
import pointToLineDistance from '@turf/point-to-line-distance';
import { lineString, point } from '@turf/helpers';
import type {
  ActiveZoneEvaluation,
  ChecklistItem,
  DroneSpec,
  ElevationPoint,
  EvaluationStatus,
  FactorAssessment,
  KpIndexData,
  LatLng,
  MissionPlan,
  MissionPlanEvaluation,
  PilotProfile,
  RangeBudgetResult,
  WeatherData,
} from '@/types/mission';

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function buildRoutePoints(plan: MissionPlan): {
  lat: number;
  lng: number;
  altitudeAglM: number;
}[] {
  const pts: { lat: number; lng: number; altitudeAglM: number }[] = [
    {
      lat: plan.takeoff.lat,
      lng: plan.takeoff.lng,
      altitudeAglM: plan.waypoints[0]?.altitudeAglM ?? 0,
    },
  ];
  for (const wp of plan.waypoints) {
    pts.push({ lat: wp.lat, lng: wp.lng, altitudeAglM: wp.altitudeAglM });
  }
  if (!plan.landing.sameAsTakeoff && plan.waypoints.length > 0) {
    pts.push({
      lat: plan.landing.lat,
      lng: plan.landing.lng,
      altitudeAglM: plan.waypoints[plan.waypoints.length - 1]?.altitudeAglM ?? 0,
    });
  } else if (plan.waypoints.length > 0) {
    pts.push({
      lat: plan.takeoff.lat,
      lng: plan.takeoff.lng,
      altitudeAglM: plan.waypoints[plan.waypoints.length - 1]?.altitudeAglM ?? 0,
    });
  }
  return pts;
}

export function sampleRouteForElevation(
  plan: MissionPlan,
  defaultAltitudeAglM: number,
  maxSamples = 40
): { distanceM: number; lat: number; lng: number; plannedAglM: number }[] {
  const pts = buildRoutePoints(plan);
  if (pts.length < 2) {
    return [
      {
        distanceM: 0,
        lat: plan.takeoff.lat,
        lng: plan.takeoff.lng,
        plannedAglM: defaultAltitudeAglM,
      },
    ];
  }

  // Build cumulative distances
  const segments: {
    start: (typeof pts)[number];
    end: (typeof pts)[number];
    lengthM: number;
    cumStartM: number;
  }[] = [];
  let totalM = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distance(
      point([pts[i].lng, pts[i].lat]),
      point([pts[i + 1].lng, pts[i + 1].lat]),
      { units: 'meters' }
    );
    segments.push({
      start: pts[i],
      end: pts[i + 1],
      lengthM: d,
      cumStartM: totalM,
    });
    totalM += d;
  }

  if (totalM < 1) {
    return [
      {
        distanceM: 0,
        lat: plan.takeoff.lat,
        lng: plan.takeoff.lng,
        plannedAglM: defaultAltitudeAglM,
      },
    ];
  }

  const samples: {
    distanceM: number;
    lat: number;
    lng: number;
    plannedAglM: number;
  }[] = [];
  const count = Math.min(maxSamples, Math.max(8, pts.length * 4));
  for (let i = 0; i <= count; i++) {
    const targetD = (i / count) * totalM;
    const seg =
      segments.find(
        (s) => targetD >= s.cumStartM && targetD <= s.cumStartM + s.lengthM
      ) ?? segments[segments.length - 1];
    const t =
      seg.lengthM > 0 ? Math.min(1, Math.max(0, (targetD - seg.cumStartM) / seg.lengthM)) : 0;
    const plannedAgl =
      seg.start.altitudeAglM > 0 || seg.end.altitudeAglM > 0
        ? (seg.start.altitudeAglM || defaultAltitudeAglM) +
          t * ((seg.end.altitudeAglM || defaultAltitudeAglM) - (seg.start.altitudeAglM || defaultAltitudeAglM))
        : defaultAltitudeAglM;
    samples.push({
      distanceM: targetD,
      lat: seg.start.lat + t * (seg.end.lat - seg.start.lat),
      lng: seg.start.lng + t * (seg.end.lng - seg.start.lng),
      plannedAglM: plannedAgl,
    });
  }
  return samples;
}

export function evaluateRangeBudget(
  plan: MissionPlan,
  drone: DroneSpec,
  weather: WeatherData
): RangeBudgetResult {
  const c = weather.current;
  // Cold battery derating (LiPo)
  let batteryDeratingPct = 0;
  if (c.temperatureC < 15) {
    batteryDeratingPct = Math.min(35, Math.max(0, (15 - c.temperatureC) * 1.4));
  } else if (c.temperatureC > 35) {
    batteryDeratingPct = Math.min(15, (c.temperatureC - 35) * 1.5);
  }

  // Reserve for safe RTH
  const reservePct = 25;

  // Wind penalty against cruise airspeed (approx 65% of max speed, min 6 m/s)
  const cruiseSpeedMs = Math.max(6, drone.maxFlightSpeedMs * 0.65);
  const effectiveWindMs = Math.max(c.windSpeed10mMs, c.windGusts10mMs * 0.75);
  const headwindPenaltyPct = Math.min(
    65,
    Math.round((effectiveWindMs / cruiseSpeedMs) * 45)
  );

  // Theoretical one-way safe link/energy range adjusted for weather & RTH
  const energyRangeM =
    (drone.maxFlightTimeMin * 60 * cruiseSpeedMs * ((100 - batteryDeratingPct - reservePct) / 100)) /
    2;
  const linkWeatherFactor =
    1 - (headwindPenaltyPct * 0.55) / 100 - (c.precipitationMm > 0.2 ? 0.15 : 0);
  const rawAdjustedMaxRange = Math.min(
    drone.maxRangeMeters * linkWeatherFactor,
    energyRangeM * (1 - headwindPenaltyPct / 150)
  );
  const weatherAdjustedMaxRangeM = Math.max(150, Math.round(rawAdjustedMaxRange));

  // Compute route legs and wind-weighted energy consumption
  const pts = buildRoutePoints(plan);
  let routeTotalDistanceM = 0;
  let maxDistanceFromTakeoffM = 0;
  let equivalentStillAirDistanceM = 0;

  // Wind vector blows TOWARDS (windDirection + 180)
  const windToDeg = (c.windDirection10mDeg + 180) % 360;

  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = point([pts[i].lng, pts[i].lat]);
    const p2 = point([pts[i + 1].lng, pts[i + 1].lat]);
    const segLen = distance(p1, p2, { units: 'meters' });
    routeTotalDistanceM += segLen;

    const legBearing = bearing(p1, p2);
    const angleDiff = degToRad(windToDeg - legBearing);
    const tailwindComp = effectiveWindMs * Math.cos(angleDiff);
    const groundSpeed = Math.max(1.5, cruiseSpeedMs + tailwindComp);
    const airDistance = segLen * (cruiseSpeedMs / groundSpeed);
    equivalentStillAirDistanceM += airDistance;
  }

  for (const wp of plan.waypoints) {
    const d = distance(
      point([plan.takeoff.lng, plan.takeoff.lat]),
      point([wp.lng, wp.lat]),
      { units: 'meters' }
    );
    if (d > maxDistanceFromTakeoffM) maxDistanceFromTakeoffM = d;
  }

  const returnLegDistanceM =
    plan.waypoints.length > 0
      ? distance(
          point([
            plan.waypoints[plan.waypoints.length - 1].lng,
            plan.waypoints[plan.waypoints.length - 1].lat,
          ]),
          point([
            plan.landing.sameAsTakeoff ? plan.takeoff.lng : plan.landing.lng,
            plan.landing.sameAsTakeoff ? plan.takeoff.lat : plan.landing.lat,
          ]),
          { units: 'meters' }
        )
      : 0;

  const totalStillAirRangeM = Math.max(
    300,
    drone.maxFlightTimeMin * 60 * cruiseSpeedMs * ((100 - batteryDeratingPct) / 100)
  );
  const estimatedBatteryUsedPct =
    plan.waypoints.length > 0
      ? Math.round((equivalentStillAirDistanceM / totalStillAirRangeM) * 100)
      : 0;

  let status: EvaluationStatus = 'GO';
  let message =
    plan.waypoints.length === 0
      ? `Efektywny bezpieczny zasięg przy bieżącej pogodzie: ${(weatherAdjustedMaxRangeM / 1000).toFixed(2)} km (z rezerwą RTH ${reservePct}%).`
      : `Trasa (${Math.round(routeTotalDistanceM)} m) mieści się w budżecie energii (szac. zużycie ~${estimatedBatteryUsedPct}%, rezerwa RTH ${reservePct}%).`;

  if (
    maxDistanceFromTakeoffM > weatherAdjustedMaxRangeM ||
    estimatedBatteryUsedPct > 100
  ) {
    status = 'NO_GO';
    message = `Przekroczony bezpieczny zasięg/energia powrotu! Trasa wymaga ~${estimatedBatteryUsedPct}% baterii lub oddala się na ${Math.round(maxDistanceFromTakeoffM)} m (limit pog.: ${weatherAdjustedMaxRangeM} m).`;
  } else if (
    estimatedBatteryUsedPct > 100 - reservePct ||
    maxDistanceFromTakeoffM > weatherAdjustedMaxRangeM * 0.85
  ) {
    status = 'CAUTION';
    message = `Mała rezerwa baterii na powrót (szac. zużycie ~${estimatedBatteryUsedPct}% przy zalecanej rezerwie ${reservePct}%).`;
  }

  return {
    catalogMaxRangeM: drone.maxRangeMeters,
    weatherAdjustedMaxRangeM,
    routeTotalDistanceM: Math.round(routeTotalDistanceM),
    returnLegDistanceM: Math.round(returnLegDistanceM),
    maxDistanceFromTakeoffM: Math.round(maxDistanceFromTakeoffM),
    estimatedFlightDistanceWithReturnM: Math.round(equivalentStillAirDistanceM),
    batteryDeratingPct: Math.round(batteryDeratingPct),
    headwindPenaltyPct,
    reservePct,
    estimatedBatteryUsedPct,
    status,
    message,
  };
}

export function evaluateMissionPlan(
  plan: MissionPlan,
  drone: DroneSpec,
  pilot: PilotProfile,
  weather: WeatherData,
  kp: KpIndexData,
  activeZones: ActiveZoneEvaluation[],
  elevationSamples: { lat: number; lng: number; elevationM: number }[]
): { evaluation: MissionPlanEvaluation; factor: FactorAssessment } {
  const rangeBudget = evaluateRangeBudget(plan, drone, weather);

  // 1. Surface warnings
  const surfaceWarnings: string[] = [];
  if (plan.takeoff.surface === 'SAND_DUST') {
    surfaceWarnings.push(
      'Start z nawierzchni piaszczystej/zakurzonej: unoszący się piach i kurz mogą zanieczyścić i uszkodzić silniki w locie! Użyj maty startowej lub przenieś start na utwardzone podłoże.'
    );
  }
  if (!plan.landing.sameAsTakeoff && plan.landing.surface === 'SAND_DUST') {
    surfaceWarnings.push(
      'Lądowanie na nawierzchni piaszczystej/zakurzonej — ryzyko zassania pyłu do silników. Zalecana mata lądowiska.'
    );
  }

  // 2. Strategic zone intersections
  const strategicIntersections = activeZones
    .filter((z) => z.zone.isStrategic || z.zone.type === 'DRA-P')
    .map((z) => `${z.zone.code}: ${z.zone.name}`);

  // 3. Elevation profile vs 120 m AGL rule
  const sampled = sampleRouteForElevation(plan, pilot.plannedAltitudeAglM);
  const takeoffGroundM = elevationSamples[0]?.elevationM ?? 100;
  const elevationProfile: ElevationPoint[] = sampled.map((s, idx) => {
    const sampleMatch =
      elevationSamples[Math.min(idx, Math.max(0, elevationSamples.length - 1))];
    const groundM = sampleMatch?.elevationM ?? takeoffGroundM;
    const flightAmslM = takeoffGroundM + s.plannedAglM;
    const effectiveAglM = flightAmslM - groundM;
    return {
      distanceM: Math.round(s.distanceM),
      lat: s.lat,
      lng: s.lng,
      groundElevationM: Math.round(groundM),
      flightAltitudeAmslM: Math.round(flightAmslM),
      effectiveAglM: Math.round(effectiveAglM),
      exceeds120m: pilot.competency !== 'SPECIFIC' && effectiveAglM > 120,
      terrainCollision: effectiveAglM < 3,
    };
  });

  const maxEffectiveAglM =
    elevationProfile.length > 0
      ? Math.max(...elevationProfile.map((p) => p.effectiveAglM))
      : pilot.plannedAltitudeAglM;
  const minEffectiveAglM =
    elevationProfile.length > 0
      ? Math.min(...elevationProfile.map((p) => p.effectiveAglM))
      : pilot.plannedAltitudeAglM;
  const hasElevationViolation = elevationProfile.some(
    (p) => p.exceeds120m || p.terrainCollision
  );

  // 4. VLOS & obstacle line-of-sight analysis
  const vlosBlockedBy: string[] = [];
  const pilotPos: LatLng = { lat: plan.takeoff.lat, lng: plan.takeoff.lng };
  const observers: { pos: LatLng; name: string }[] = [
    { pos: pilotPos, name: 'pilota' },
  ];
  if (plan.observer.enabled && plan.observer.position) {
    observers.push({ pos: plan.observer.position, name: 'obserwatora' });
  }

  for (const wp of plan.waypoints) {
    const wpPt = point([wp.lng, wp.lat]);
    const distFromPilot = distance(point([pilotPos.lng, pilotPos.lat]), wpPt, {
      units: 'meters',
    });
    if (distFromPilot > 500) {
      vlosBlockedBy.push(
        `Punkt ${wp.label ?? ''}: odległość ${Math.round(distFromPilot)} m utrudnia utrzymanie kontaktu wzrokowego VLOS.`
      );
    }

    // Check if any obstacle stands directly between pilot/observer and waypoint & is tall enough
    for (const obs of plan.obstacles) {
      const obsPt = point([obs.lng, obs.lat]);
      const anyClear = observers.some((observer) => {
        const line = lineString([
          [observer.pos.lng, observer.pos.lat],
          [wp.lng, wp.lat],
        ]);
        const dToLine = pointToLineDistance(obsPt, line, { units: 'meters' });
        const dObsFromViewer = distance(
          point([observer.pos.lng, observer.pos.lat]),
          obsPt,
          { units: 'meters' }
        );
        const dWpFromViewer = distance(
          point([observer.pos.lng, observer.pos.lat]),
          wpPt,
          { units: 'meters' }
        );
        if (dToLine > 35 || dObsFromViewer >= dWpFromViewer || dObsFromViewer < 5) {
          return true;
        }
        // Simple geometric LOS height at obstacle
        const sightHeight = (dObsFromViewer / Math.max(1, dWpFromViewer)) * wp.altitudeAglM;
        return obs.heightM <= sightHeight + 1;
      });
      if (!anyClear) {
        vlosBlockedBy.push(
          `Przeszkoda „${obs.label}” (${obs.heightM} m) może zasłaniać widok BSP w kierunku ${wp.label ?? 'punktu trasy'}.`
        );
      }
    }
  }

  // 5. Uninvolved people analysis
  const crowdAlerts: string[] = [];
  let hasCrowdBlocker = false;
  const routePts = buildRoutePoints(plan);
  const routeLine =
    routePts.length >= 2
      ? lineString(routePts.map((p) => [p.lng, p.lat]))
      : null;

  for (const cz of plan.crowdZones) {
    const czPt = point([cz.lng, cz.lat]);
    const distM = routeLine
      ? pointToLineDistance(czPt, routeLine, { units: 'meters' })
      : distance(czPt, point([plan.takeoff.lng, plan.takeoff.lat]), {
          units: 'meters',
        });
    if (distM <= cz.radiusM) {
      if (cz.type === 'CROWD_GATHERING') {
        hasCrowdBlocker = true;
        crowdAlerts.push(
          `BLOKADA: trasa przecina zgromadzenie osób „${cz.label}” (lot nad zgromadzeniami jest ZAKAZANY w kategorii otwartej).`
        );
      } else {
        crowdAlerts.push(
          `UWAGA: trasa przechodzi przez strefę możliwych osób postronnych „${cz.label}”. W razie ich pojawienia omiń je natychmiast, zachowując bezpieczny dystans.`
        );
      }
    } else if (
      (drone.ueClass === 'C3' || drone.ueClass === 'C4' || drone.ueClass === 'LEGACY_25KG') &&
      distM < 150
    ) {
      crowdAlerts.push(
        `Klasa ${drone.ueClass} (A3): strefa osób „${cz.label}” znajduje się w odległości ${Math.round(distM)} m (< wymagane 150 m).`
      );
    }
  }

  // 6. EMI sources proximity along route & takeoff
  const emiAlerts: string[] = [];
  let hasEmiBlocker = false;
  for (const src of plan.emiSources) {
    let minD = Infinity;
    if (src.lineCoords && src.lineCoords.length >= 2) {
      for (const [lat, lng] of src.lineCoords) {
        const pt = point([lng, lat]);
        const d = routeLine
          ? pointToLineDistance(pt, routeLine, { units: 'meters' })
          : distance(pt, point([plan.takeoff.lng, plan.takeoff.lat]), {
              units: 'meters',
            });
        if (d < minD) minD = d;
      }
    } else {
      const pt = point([src.lng, src.lat]);
      minD = routeLine
        ? pointToLineDistance(pt, routeLine, { units: 'meters' })
        : distance(pt, point([plan.takeoff.lng, plan.takeoff.lat]), {
            units: 'meters',
          });
    }
    if (minD < 20) {
      hasEmiBlocker = true;
      emiAlerts.push(
        `Krytyczna bliskość źródła EMI „${src.label}” (${Math.round(minD)} m od trasy/startu) — ryzyko kolizji i silnych zakłóceń kompasu/RC.`
      );
    } else if (minD < 60) {
      emiAlerts.push(
        `Bliskość źródła EMI „${src.label}” (${Math.round(minD)} m) — obserwuj zakłócenia kompasu i sygnału RC.`
      );
    }
  }

  // 7. Observer protocol check
  let observerWarning: string | undefined;
  if (plan.observer.enabled) {
    if (!plan.observer.channelDetail.trim() && plan.observer.channel !== 'VOICE_DIRECT') {
      observerWarning =
        'Uzupełnij szczegóły łączności z obserwatorem (np. kanał PMR lub numer telefonu).';
    } else if (plan.observer.emergencyCommands.length === 0) {
      observerWarning = 'Zdefiniuj krótkie komendy awaryjne dla komunikacji z obserwatorem.';
    }
  }

  // 8. Build Pre-Flight Checklist (all 8 user-specified elements)
  const checklist: ChecklistItem[] = [
    {
      id: 'route_zones',
      category: 'Trasa i strefy',
      title: 'Trasa naniesiona na mapę + sprawdzenie stref i obiektów strategicznych',
      description:
        'Zweryfikuj całą trasę lotu pod kątem stref geograficznych DRA oraz obiektów strategicznych/chronionych.',
      autoStatus:
        activeZones.some((z) => z.status === 'NO_GO')
          ? 'BLOCK'
          : activeZones.length > 0
            ? 'WARN'
            : plan.waypoints.length > 0
              ? 'OK'
              : 'MANUAL',
      autoMessage:
        activeZones.some((z) => z.status === 'NO_GO')
          ? 'Trasa lub start narusza strefę zakazaną / CTR!'
          : strategicIntersections.length > 0
            ? `Wykryto obiekty strategiczne: ${strategicIntersections.join(', ')}`
            : plan.waypoints.length > 0
              ? `Zaplanowano ${plan.waypoints.length} pkt trasy (${rangeBudget.routeTotalDistanceM} m).`
              : 'Brak punktów trasy — sprawdź tylko punkt startu lub dodaj waypointy.',
      manualRequired: true,
      checked: Boolean(plan.manualChecks['route_zones']),
    },
    {
      id: 'takeoff_landing',
      category: 'Start i lądowanie',
      title: 'Utwardzone, niepiaszczyste miejsca startu i lądowania',
      description:
        'Unikaj piasku i kurzu, które mogą zanieczyścić silniki BSP i doprowadzić do awarii w locie.',
      autoStatus: surfaceWarnings.length > 0 ? 'WARN' : 'OK',
      autoMessage:
        surfaceWarnings.length > 0
          ? surfaceWarnings[0]
          : `Nawierzchnia OK (${plan.takeoff.surface === 'LAUNCH_PAD' ? 'mata startowa' : plan.takeoff.surface === 'PAVED' ? 'utwardzona' : 'trawa'}).`,
      manualRequired: true,
      checked: Boolean(plan.manualChecks['takeoff_landing']),
    },
    {
      id: 'range_battery',
      category: 'Zasięg i energia',
      title: 'Maksymalny zasięg BSP i energia na powrót (RTH)',
      description:
        'Zasięg zależy od wiatru i temperatury. Upewnij się, że baterii wystarczy na całą trasę i bezpieczny powrót.',
      autoStatus:
        rangeBudget.status === 'NO_GO'
          ? 'BLOCK'
          : rangeBudget.status === 'CAUTION'
            ? 'WARN'
            : 'OK',
      autoMessage: rangeBudget.message,
      manualRequired: true,
      checked: Boolean(plan.manualChecks['range_battery']),
    },
    {
      id: 'terrain_120m',
      category: 'Rzeźba terenu',
      title: 'Zmiany wysokości terenu (limit 120 m od najbliższego punktu na ziemi)',
      description:
        'Na pofałdowanym terenie spadek gruntu zwiększa rzeczywistą wysokość AGL ponad dozwolone 120 m.',
      autoStatus: hasElevationViolation ? 'BLOCK' : 'OK',
      autoMessage: hasElevationViolation
        ? `Naruszenie profilu terenu: min. ${minEffectiveAglM} m / maks. ${maxEffectiveAglM} m AGL!`
        : `Profil w normie: min. ${minEffectiveAglM} m / maks. ${maxEffectiveAglM} m AGL.`,
      manualRequired: true,
      checked: Boolean(plan.manualChecks['terrain_120m']),
    },
    {
      id: 'vlos_obstacles',
      category: 'Widoczność VLOS',
      title: 'Przeszkody ograniczające widoczność BSP przez pilota',
      description:
        'Utrata kontaktu wzrokowego (VLOS) czyni lot niebezpiecznym i niezgodnym z kategorią otwartą.',
      autoStatus: vlosBlockedBy.length > 0 ? 'WARN' : 'OK',
      autoMessage:
        vlosBlockedBy.length > 0
          ? vlosBlockedBy[0]
          : 'Brak zaznaczonych przeszkód zasłaniających linię wzroku.',
      manualRequired: true,
      checked: Boolean(plan.manualChecks['vlos_obstacles']),
    },
    {
      id: 'uninvolved_people',
      category: 'Osoby postronne',
      title: 'Analiza obecności osób postronnych na trasie lotu',
      description:
        'W razie pojawienia się osób postronnych musisz je jak najszybciej ominąć, zachowując bezpieczny dystans.',
      autoStatus: hasCrowdBlocker ? 'BLOCK' : crowdAlerts.length > 0 ? 'WARN' : 'OK',
      autoMessage:
        crowdAlerts.length > 0
          ? crowdAlerts[0]
          : 'Brak oznaczonych skupisk osób na trasie — zachowaj czujność w locie.',
      manualRequired: true,
      checked: Boolean(plan.manualChecks['uninvolved_people']),
    },
    {
      id: 'emi_kp',
      category: 'Zakłócenia EMI / Kp',
      title: 'Źródła zakłóceń elektromagnetycznych (BTS, linie WN, stal) i burze magnetyczne',
      description:
        'Maszty antenowe, linie energetyczne, Wi-Fi i burze geomagnetyczne mogą zakłócić kompas i łączność.',
      autoStatus:
        hasEmiBlocker || kp.currentKp >= 5
          ? 'BLOCK'
          : emiAlerts.length > 0 || kp.maxKpNext24h >= 5
            ? 'WARN'
            : 'OK',
      autoMessage:
        emiAlerts.length > 0
          ? emiAlerts[0]
          : kp.maxKpNext24h >= 5
            ? `Prognozowana burza geomagnetyczna (Kp maks. ${kp.maxKpNext24h.toFixed(1)} w 24h)!`
            : `Brak bliskich źródeł EMI (${plan.emiSources.length} wczytanych), Kp ${kp.currentKp.toFixed(1)}.`,
      manualRequired: true,
      checked: Boolean(plan.manualChecks['emi_kp']),
    },
    {
      id: 'observer_comms',
      category: 'Obserwator',
      title: 'Zasady i sposób komunikacji z obserwatorem',
      description:
        'Jeżeli obserwator bierze udział w misji, ustal kanał łączności i jednoznaczne komendy awaryjne.',
      autoStatus: !plan.observer.enabled
        ? 'OK'
        : observerWarning
          ? 'WARN'
          : 'OK',
      autoMessage: !plan.observer.enabled
        ? 'Lot bez obserwatora (pilot samodzielnie utrzymuje VLOS).'
        : observerWarning ??
          `Kanał: ${plan.observer.channel} ${plan.observer.channelDetail ? `(${plan.observer.channelDetail})` : ''} · Komendy: ${plan.observer.emergencyCommands.join(', ')}`,
      manualRequired: plan.observer.enabled,
      checked: Boolean(plan.manualChecks['observer_comms']),
    },
  ];

  // Overall mission plan status
  let status: EvaluationStatus = 'GO';
  if (
    rangeBudget.status === 'NO_GO' ||
    hasElevationViolation ||
    hasCrowdBlocker ||
    hasEmiBlocker
  ) {
    status = 'NO_GO';
  } else if (
    rangeBudget.status === 'CAUTION' ||
    surfaceWarnings.length > 0 ||
    vlosBlockedBy.length > 0 ||
    crowdAlerts.length > 0 ||
    emiAlerts.length > 0 ||
    Boolean(observerWarning)
  ) {
    status = 'CAUTION';
  }

  const allDetails = [
    ...surfaceWarnings,
    ...crowdAlerts,
    ...emiAlerts,
    ...vlosBlockedBy,
    rangeBudget.message,
  ];
  if (hasElevationViolation) {
    allDetails.unshift(
      `Profil terenu narusza bezpieczny zakres AGL (min. ${minEffectiveAglM} m / maks. ${maxEffectiveAglM} m, limit 120 m).`
    );
  }
  if (observerWarning) allDetails.push(observerWarning);

  const factor: FactorAssessment = {
    id: 'mission_plan',
    title: 'Planowanie misji i check-lista',
    status,
    summary:
      status === 'NO_GO'
        ? 'Wykryto krytyczne kolizje lub przekroczenia w zaplanowanej trasie misji!'
        : status === 'CAUTION'
          ? 'Plan misji zawiera ostrzeżenia wymagające uwagi przed startem.'
          : 'Plan misji poprawny (trasa, zasięg, teren, VLOS i nawierzchnia w normie).',
    valueLabel:
      plan.waypoints.length > 0
        ? `${plan.waypoints.length} pkt · ${rangeBudget.routeTotalDistanceM} m`
        : 'Punkt startu',
    details: allDetails,
    sourceLabel: 'Open-Meteo Elevation + OSM EMI + analiza geometryczna',
  };

  return {
    evaluation: {
      status,
      routeDistanceM: rangeBudget.routeTotalDistanceM,
      maxDistanceFromPilotM: rangeBudget.maxDistanceFromTakeoffM,
      rangeBudget,
      elevationProfile,
      maxEffectiveAglM,
      minEffectiveAglM,
      vlosBlockedBy,
      crowdAlerts,
      emiAlerts,
      strategicIntersections,
      surfaceWarnings,
      observerWarning,
      checklist,
    },
    factor,
  };
}
