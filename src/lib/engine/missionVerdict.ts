import { evaluateWeather } from './weatherEvaluator';
import { evaluateRfAndGnss } from './rfGnssEvaluator';
import { evaluateAirspaceAndPermissions } from './airspaceEvaluator';
import { evaluateMissionPlan } from './missionPlannerEvaluator';
import type {
  AirspaceZoneFeature,
  DroneSpec,
  EvaluationStatus,
  GnssRfData,
  KpIndexData,
  LatLng,
  MissionEvaluationResult,
  MissionPlan,
  PilotProfile,
  WeatherData,
} from '@/types/mission';

export interface EvaluateMissionInput {
  position: LatLng;
  drone: DroneSpec;
  pilot: PilotProfile;
  weather: WeatherData;
  kp: KpIndexData;
  gnss: GnssRfData;
  zones: AirspaceZoneFeature[];
  missionPlan: MissionPlan;
  elevationSamples: { lat: number; lng: number; elevationM: number }[];
}

export function evaluateMission(
  input: EvaluateMissionInput
): MissionEvaluationResult {
  const {
    position,
    drone,
    pilot,
    weather,
    kp,
    gnss,
    zones,
    missionPlan,
    elevationSamples,
  } = input;

  const {
    factors: weatherFactors,
    hourlyWindows,
    nextGoodWindow,
  } = evaluateWeather(weather, drone, pilot.plannedAltitudeAglM);

  const { activeZones, airspaceFactor, permissionsFactor } =
    evaluateAirspaceAndPermissions(position, drone, pilot, zones, missionPlan);

  const rfFactors = evaluateRfAndGnss(
    kp,
    gnss,
    position,
    activeZones,
    missionPlan.emiSources
  );

  const { evaluation: missionPlanEval, factor: missionPlanFactor } =
    evaluateMissionPlan(
      missionPlan,
      drone,
      pilot,
      weather,
      kp,
      activeZones,
      elevationSamples
    );

  const allFactors = [
    ...weatherFactors,
    ...rfFactors,
    airspaceFactor,
    permissionsFactor,
    missionPlanFactor,
  ];

  const blockers: string[] = [];
  const requiredActions: string[] = [];
  const warnings: string[] = [];

  for (const f of allFactors) {
    if (f.status === 'NO_GO') {
      blockers.push(`${f.title}: ${f.summary}`);
    } else if (f.status === 'CAUTION') {
      warnings.push(`${f.title}: ${f.summary}`);
    }
  }

  for (const az of activeZones) {
    if (az.actionRequired && az.status !== 'GO') {
      requiredActions.push(`[${az.zone.code}] ${az.actionRequired}`);
    }
  }

  let overallStatus: EvaluationStatus = 'GO';
  if (blockers.length > 0) overallStatus = 'NO_GO';
  else if (warnings.length > 0 || requiredActions.length > 0) {
    overallStatus = 'CAUTION';
  }

  const overallTitle =
    overallStatus === 'GO'
      ? 'GO — LOT DOPUSZCZALNY'
      : overallStatus === 'CAUTION'
        ? 'CAUTION — LOT WARUNKOWY / WYMAGA ZGODY'
        : 'NO-GO — LOT ZAKAZANY / NIEBEZPIECZNY';

  const overallSubtitle =
    overallStatus === 'GO'
      ? 'Bieżące warunki pogodowe, RF/GNSS, uprawnienia i strefy pozwalają na lot po obowiązkowym check-inie w DroneTower.'
      : overallStatus === 'CAUTION'
        ? 'Wykryto warunki wymagające zgody zarządzającego, dodatkowej ostrożności lub korekty planu misji.'
        : `Wykryto ${blockers.length} krytyczn${blockers.length === 1 ? 'y bloker' : blockers.length < 5 ? 'e blokery' : 'ych blokerów'} uniemożliwiających bezpieczny lub legalny start.`;

  return {
    overallStatus,
    overallTitle,
    overallSubtitle,
    blockers,
    requiredActions,
    warnings,
    factors: allFactors,
    activeZones,
    hourlyWindows,
    nextGoodWindow,
    missionPlanEval,
    evaluatedAt: weather.updatedAt || '',
  };
}
