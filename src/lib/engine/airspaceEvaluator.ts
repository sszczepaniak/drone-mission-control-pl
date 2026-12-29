import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import booleanIntersects from '@turf/boolean-intersects';
import { lineString, point } from '@turf/helpers';
import { DRA_ZONE_META } from '@/data/polandZones';
import { UE_CLASS_RULES } from '@/data/drones';
import type {
  ActiveZoneEvaluation,
  AirspaceZoneFeature,
  DroneSpec,
  EvaluationStatus,
  FactorAssessment,
  LatLng,
  MissionPlan,
  PilotCompetency,
  PilotProfile,
} from '@/types/mission';

function competencyRank(c: PilotCompetency): number {
  switch (c) {
    case 'NONE':
      return 0;
    case 'A1_A3':
      return 1;
    case 'A2':
      return 2;
    case 'SPECIFIC':
      return 3;
  }
}

export function evaluateAirspaceAndPermissions(
  position: LatLng,
  drone: DroneSpec,
  pilot: PilotProfile,
  zones: AirspaceZoneFeature[],
  missionPlan: MissionPlan
): {
  activeZones: ActiveZoneEvaluation[];
  airspaceFactor: FactorAssessment;
  permissionsFactor: FactorAssessment;
} {
  const isUnder900g = drone.mtomGrams < 900;
  const maxPlannedAgl = Math.max(
    pilot.plannedAltitudeAglM,
    ...missionPlan.waypoints.map((w) => w.altitudeAglM)
  );
  const classRule = UE_CLASS_RULES[drone.ueClass];

  // --- 1. Permissions & UE Class Evaluation ---
  let permStatus: EvaluationStatus = 'GO';
  const permDetails: string[] = [
    `Klasa UE: ${classRule.label} | Masa MTOM: ${drone.mtomGrams} g (${isUnder900g ? '< 900 g' : '900 g – 25 kg'})`,
    `Podstawowe zasady: ${classRule.basicRules}`,
  ];
  let permSummary = 'Uprawnienia pilota i rejestracja operatora zgodne z wybraną klasą BSP.';

  const requiresRegistration =
    classRule.requiresAlwaysRegistration || drone.hasCameraOrSensor;
  if (requiresRegistration && !pilot.isRegisteredOperator) {
    permStatus = 'NO_GO';
    permSummary = 'Brak wymaganej rejestracji operatora BSP!';
    permDetails.push(
      `Rejestracja WYMAGANA: ${classRule.registrationLabel}. Przed lotem uzyskaj numer operatora w ULC (drony.ulc.gov.pl).`
    );
  } else if (requiresRegistration) {
    permDetails.push('Rejestracja operatora: potwierdzona (oznacz BSP numerem operatora).');
  } else {
    permDetails.push('Rejestracja operatora: niewymagana (BSP < 250 g bez kamery/czujnika danych osobowych).');
  }

  // Mass sanity check vs UE class
  if (drone.mtomGrams > classRule.maxMtomGrams) {
    if (permStatus === 'GO') permStatus = 'CAUTION';
    permDetails.push(
      `UWAGA: wpisana masa (${drone.mtomGrams} g) przekracza typowy limit klasy ${drone.ueClass} (${classRule.maxMtomGrams} g). Zweryfikuj klasę UE drona.`
    );
  }

  // Competency check
  const pilotRank = competencyRank(pilot.competency);
  const minRank = competencyRank(classRule.minCompetency);
  if (pilotRank < minRank) {
    permStatus = 'NO_GO';
    permSummary = `Brak wymaganych kompetencji pilota (wymagane min. ${classRule.minCompetency.replace('_', '/')}).`;
    permDetails.push(`Wymagane szkolenie i egzamin: ${classRule.examLabel}.`);
  } else if (drone.ueClass === 'C2' && pilot.competency === 'A1_A3') {
    if (permStatus === 'GO') permStatus = 'CAUTION';
    permSummary =
      'Dla klasy C2 bez certyfikatu A2 lot dozwolony wyłącznie na zasadach podkategorii A3 (min. 150 m od zabudowy).';
    permDetails.push('Brak certyfikatu A2 — obowiązują ograniczenia A3 (z dala od ludzi, ≥ 150 m od terenów zurbanizowanych).');
  } else {
    permDetails.push(`Kompetencje pilota (${pilot.competency.replace('_', '/')}) spełniają wymóg klasy ${drone.ueClass}.`);
  }

  // Open category 120 m AGL ceiling
  if (pilot.competency !== 'SPECIFIC' && maxPlannedAgl > 120) {
    permStatus = 'NO_GO';
    permSummary = `Przekroczony limit wysokości kategorii otwartej (planowane ${maxPlannedAgl} m > 120 m AGL)!`;
    permDetails.push('W kategorii otwartej (A1/A2/A3) maksymalna wysokość lotu wynosi 120 m od najbliższego punktu na ziemi.');
  }

  // C3/C4 urban distance reminder
  if (classRule.urbanDistanceM >= 150 && pilot.competency !== 'SPECIFIC') {
    permDetails.push('Pamiętaj: min. 150 m od terenów mieszkaniowych, komercyjnych, przemysłowych i rekreacyjnych.');
  }

  const permissionsFactor: FactorAssessment = {
    id: 'permissions',
    title: 'Klasa BSP i uprawnienia pilota',
    status: permStatus,
    summary: permSummary,
    valueLabel: `${drone.ueClass} · ${pilot.competency.replace('_', '/')} · ${maxPlannedAgl} m AGL`,
    details: permDetails,
    recommendation:
      permStatus === 'NO_GO'
        ? 'Uzupełnij rejestrację/kompetencje lub obniż planowaną wysokość lotu do maks. 120 m AGL.'
        : permStatus === 'CAUTION'
          ? 'Przestrzegaj dodatkowych ograniczeń odległości i sprawdź masę startową BSP.'
          : 'Formalności kategorii otwartej spełnione — nie zapomnij o OC (obowiązkowe dla większych BSP/zgodnie z przepisami krajowymi).',
    sourceLabel: 'Przepisy UE 2019/947 & 2019/945 (ULC)',
  };

  // --- 2. Spatial Zone Intersections (with fast bbox pre-filter) ---
  const takeoffPt = point([position.lng, position.lat]);
  const routeCoords: [number, number][] = [
    [missionPlan.takeoff.lng, missionPlan.takeoff.lat],
    ...missionPlan.waypoints.map((w): [number, number] => [w.lng, w.lat]),
  ];
  if (!missionPlan.landing.sameAsTakeoff && routeCoords.length >= 2) {
    routeCoords.push([missionPlan.landing.lng, missionPlan.landing.lat]);
  } else if (routeCoords.length >= 2) {
    routeCoords.push([missionPlan.takeoff.lng, missionPlan.takeoff.lat]);
  }
  const routeLine = routeCoords.length >= 2 ? lineString(routeCoords) : null;

  // Query bounding box covering takeoff point + full route
  let qMinLng = position.lng;
  let qMaxLng = position.lng;
  let qMinLat = position.lat;
  let qMaxLat = position.lat;
  for (const [lng, lat] of routeCoords) {
    if (lng < qMinLng) qMinLng = lng;
    if (lng > qMaxLng) qMaxLng = lng;
    if (lat < qMinLat) qMinLat = lat;
    if (lat > qMaxLat) qMaxLat = lat;
  }

  const activeZones: ActiveZoneEvaluation[] = [];

  for (const feature of zones) {
    const props = feature.properties;
    // Skip zones strictly above planned altitude (with 5m margin)
    if (props.lowerLimitAglM > maxPlannedAgl + 5) continue;

    // Fast O(1) bounding-box rejection before Turf intersection math
    const bb = feature.bbox;
    if (bb) {
      if (bb[2] < qMinLng || bb[0] > qMaxLng || bb[3] < qMinLat || bb[1] > qMaxLat) {
        continue;
      }
    }

    let matchKind: ActiveZoneEvaluation['matchKind'] | null = null;
    try {
      if (booleanPointInPolygon(takeoffPt, feature)) {
        matchKind = 'TAKEOFF_POINT';
      } else if (routeLine && booleanIntersects(routeLine, feature)) {
        matchKind = 'ROUTE_INTERSECTION';
      }
    } catch {
      continue;
    }

    if (!matchKind) continue;

    const evaluated = evaluateSingleZone(
      props,
      matchKind,
      drone,
      pilot,
      maxPlannedAgl
    );
    activeZones.push(evaluated);
  }

  // Sort by severity descending
  activeZones.sort(
    (a, b) =>
      DRA_ZONE_META[b.zone.type].severityOrder -
      DRA_ZONE_META[a.zone.type].severityOrder
  );

  // Aggregate airspace status
  let airStatus: EvaluationStatus = 'GO';
  for (const az of activeZones) {
    if (az.status === 'NO_GO') {
      airStatus = 'NO_GO';
      break;
    }
    if (az.status === 'CAUTION') airStatus = 'CAUTION';
  }

  let airSummary =
    'Brak ograniczających stref geograficznych w punkcie startu i na trasie (obowiązuje check-in DroneTower).';
  if (activeZones.length > 0) {
    const codes = activeZones.map((z) => z.zone.code).join(', ');
    if (airStatus === 'NO_GO') {
      airSummary = `ZAKAZ LOTU w aktywnych strefach: ${codes}.`;
    } else if (airStatus === 'CAUTION') {
      airSummary = `Aktywne strefy wymagające zgody lub warunków: ${codes}.`;
    } else {
      airSummary = `Aktywne strefy informacyjne / z wyłączeniem zgody: ${codes}.`;
    }
  }

  const airDetails =
    activeZones.length > 0
      ? activeZones.map(
          (az) =>
            `[${az.zone.type}${az.matchKind === 'ROUTE_INTERSECTION' ? ' · NA TRASIE' : ''}] ${az.zone.name}: ${az.appliedRule}`
        )
      : [
          'Punkt startu i zaplanowana trasa nie przecinają żadnej strefy DRA w załadowanym zbiorze danych.',
          'Zawsze potwierdź aktualny stan stref i NOTAM w oficjalnej aplikacji PAŻP DroneTower przed startem.',
        ];

  const airspaceFactor: FactorAssessment = {
    id: 'airspace',
    title: 'Strefy geograficzne PAŻP',
    status: airStatus,
    summary: airSummary,
    valueLabel:
      activeZones.length === 0
        ? 'Poza strefami DRA'
        : `${activeZones.length} stref${activeZones.length === 1 ? 'a' : activeZones.length < 5 ? 'y' : ''}: ${activeZones[0].zone.type}`,
    details: airDetails,
    recommendation:
      airStatus === 'NO_GO'
        ? 'Zmień lokalizację lub trasę lotu, albo złóż wniosek o specjalne zezwolenie / kategorię szczególną.'
        : airStatus === 'CAUTION'
          ? 'Uzyskaj wymaganą zgodę zarządzającego strefą i zgłoś check-in w aplikacji DroneTower.'
          : 'Wykonaj obowiązkowy check-in w DroneTower przed startem.',
    sourceLabel: zones.some((z) => z.properties.source === 'PANSA_LIVE')
      ? 'PAŻP API live'
      : zones.some((z) => z.properties.source === 'PANSA_KML')
        ? zones.some((z) => z.properties.source === 'IMPORTED')
          ? 'PAŻP DroneMap KML + import własny'
          : `PAŻP DroneMap KML (${zones.length} stref)`
        : zones.some((z) => z.properties.source === 'IMPORTED')
          ? 'Baza demo PL + import GeoJSON/KML'
          : 'Baza demonstracyjna PL (zweryfikuj w DroneTower)',
  };

  return { activeZones, airspaceFactor, permissionsFactor };
}

function evaluateSingleZone(
  zone: AirspaceZoneFeature['properties'],
  matchKind: ActiveZoneEvaluation['matchKind'],
  drone: DroneSpec,
  pilot: PilotProfile,
  maxPlannedAgl: number
): ActiveZoneEvaluation {
  const isUnder900g = drone.mtomGrams < 900;
  const hasOpenCompetency =
    pilot.competency === 'A1_A3' ||
    pilot.competency === 'A2' ||
    pilot.competency === 'SPECIFIC';

  switch (zone.type) {
    case 'DRA-P': {
      if (pilot.isAuthorizedStateService) {
        return {
          zone,
          matchKind,
          status: 'CAUTION',
          appliedRule:
            'Wyjątek dla uprawnionych służb państwowych — lot wyłącznie na warunkach określonych przez Agencję (PAŻP).',
          actionRequired: `Koordynacja z ${zone.managerName}.`,
        };
      }
      return {
        zone,
        matchKind,
        status: 'NO_GO',
        appliedRule:
          'Strefa zakazana (DRA-P). Operacje cywilne BSP nie mogą być wykonywane.',
        actionRequired: 'Zmień miejsce lub trasę lotu poza granice strefy DRA-P.',
      };
    }

    case 'DRA-RL': {
      if (zone.isCtr && pilot.competency !== 'SPECIFIC') {
        return {
          zone,
          matchKind,
          status: 'NO_GO',
          appliedRule:
            'DRA-RL CTR: loty w kategorii otwartej (A1/A3 lub A2) są NIEMOŻLIWE do wykonania.',
          actionRequired: `Przenieś lot poza strefę CTR lub realizuj w kategorii szczególnej za zgodą ${zone.managerName}.`,
        };
      }
      return {
        zone,
        matchKind,
        status: 'CAUTION',
        appliedRule:
          'Niskie prawdopodobieństwo uzyskania zgody. Lot wyłącznie za zgodą i na warunkach Zarządzającego strefą.',
        actionRequired: `Uzyskaj pisemną/systemową zgodę od: ${zone.managerName}.`,
      };
    }

    case 'DRA-RM': {
      if (isUnder900g) {
        if (hasOpenCompetency && maxPlannedAgl <= 30) {
          return {
            zone,
            matchKind,
            status: 'GO',
            appliedRule:
              'BSP < 900 g + kompetencja A1/A3 lub A2 + wysokość ≤ 30 m AGL: zgoda Zarządzającego NIE jest wymagana.',
            actionRequired: 'Zachowaj limit maks. 30 m AGL i wykonaj check-in w DroneTower.',
          };
        }
        if (maxPlannedAgl > 30) {
          return {
            zone,
            matchKind,
            status: 'CAUTION',
            appliedRule: `BSP < 900 g, ale planowana wysokość (${maxPlannedAgl} m) przekracza 30 m AGL — wymagana zgoda Zarządzającego.`,
            actionRequired: `Obniż lot do ≤ 30 m AGL lub uzyskaj zgodę ${zone.managerName}.`,
          };
        }
        return {
          zone,
          matchKind,
          status: 'CAUTION',
          appliedRule:
            'Wyłączenie zgody do 30 m AGL w DRA-RM przysługuje pilotowi z kompetencją kategorii otwartej (A1/A3 lub A2).',
          actionRequired: `Ukończ szkolenie A1/A3 lub uzyskaj zgodę ${zone.managerName}.`,
        };
      }
      return {
        zone,
        matchKind,
        status: 'CAUTION',
        appliedRule:
          'BSP ≥ 900 g (< 25 kg) w kategorii otwartej (A1/A3 lub A2): lot TYLKO za zgodą Zarządzającego strefą.',
        actionRequired: `Złóż wniosek o zgodę do ${zone.managerName} (PansaUTM / DroneTower).`,
      };
    }

    case 'DRA-RH':
      return {
        zone,
        matchKind,
        status: 'CAUTION',
        appliedRule:
          'Wysokie prawdopodobieństwo zgody. Loty do 25 kg możliwe na warunkach określonych przez Zarządzającego strefą.',
        actionRequired: `Sprawdź warunki i wykonaj zgłoszenie/check-in (${zone.managerName}).`,
      };

    case 'DRA-R':
      return {
        zone,
        matchKind,
        status: 'CAUTION',
        appliedRule:
          'Strefa ograniczona — lot wyłącznie za zgodą i na warunkach Agencji lub podmiotu zarządzającego.',
        actionRequired: `Skontaktuj się z zarządzającym: ${zone.managerName}.`,
      };

    case 'DRA-T':
      return {
        zone,
        matchKind,
        status: 'CAUTION',
        appliedRule:
          zone.technicalRequirements ??
          'Wymagane spełnienie wymogów technicznych określonych przez PAŻP (+ ew. zgoda).',
        actionRequired: 'Potwierdź spełnienie wymogów technicznych PAŻP przed startem.',
      };

    case 'DRA-U':
      return {
        zone,
        matchKind,
        status: 'CAUTION',
        appliedRule: `Strefa U-Space — lot wyłącznie przy użyciu zweryfikowanych usług (${zone.uspaceProvider ?? 'USSP/PAŻP'}).`,
        actionRequired: 'Uzyskaj autoryzację lotu w systemie usług U-Space.',
      };

    case 'DRA-I':
      return {
        zone,
        matchKind,
        status: 'GO',
        appliedRule: `Zgoda nie jest wymagana. Informacja / ostrzeżenie: ${zone.description}`,
      };
  }
}
