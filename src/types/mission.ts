import type { Feature, Polygon, MultiPolygon, LineString } from 'geojson';

export type UeClass =
  | 'C0'
  | 'C1'
  | 'C2'
  | 'C3'
  | 'C4'
  | 'LEGACY_SUB250'
  | 'LEGACY_25KG';

export type PilotCompetency = 'NONE' | 'A1_A3' | 'A2' | 'SPECIFIC';

export type IpRating = 'NONE' | 'IP43' | 'IP45' | 'IP54' | 'IP55';

export type SurfaceType = 'PAVED' | 'LAUNCH_PAD' | 'GRASS' | 'SAND_DUST';

export type EvaluationStatus = 'GO' | 'CAUTION' | 'NO_GO';

export type DraZoneType =
  | 'DRA-P'
  | 'DRA-R'
  | 'DRA-RH'
  | 'DRA-RM'
  | 'DRA-RL'
  | 'DRA-T'
  | 'DRA-U'
  | 'DRA-I';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface DroneSpec {
  id: string;
  name: string;
  manufacturer: string;
  ueClass: UeClass;
  mtomGrams: number;
  maxWindSpeedMs: number;
  maxFlightSpeedMs: number;
  minTempC: number;
  maxTempC: number;
  ipRating: IpRating;
  hasCameraOrSensor: boolean;
  maxRangeMeters: number;
  maxFlightTimeMin: number;
  maxDimensionMeters: number;
  isPreset?: boolean;
}

export interface UeClassRuleMeta {
  ueClass: UeClass;
  label: string;
  subcategory: string;
  massLimit: string;
  maxSpeedLabel: string;
  registrationLabel: string;
  examLabel: string;
  basicRules: string;
  requiresAlwaysRegistration: boolean;
  minCompetency: PilotCompetency;
  recommendedCompetency: PilotCompetency;
  urbanDistanceM: number;
  maxMtomGrams: number;
  isLegacy?: boolean;
}

export interface PilotProfile {
  competency: PilotCompetency;
  isRegisteredOperator: boolean;
  isAuthorizedStateService: boolean;
  plannedAltitudeAglM: number;
  operationRadiusM: number;
}

export interface AirspaceZoneProperties {
  id: string;
  code: string;
  name: string;
  type: DraZoneType;
  pansaSubtype?: string;
  altitudeLabel?: string;
  isCtr?: boolean;
  isStrategic?: boolean;
  lowerLimitAglM: number;
  upperLimitAglM: number;
  managerName: string;
  managerContact?: string;
  description: string;
  technicalRequirements?: string;
  uspaceProvider?: string;
  source: 'BUILTIN_DEMO' | 'IMPORTED' | 'PANSA_KML' | 'PANSA_LIVE';
}

export type AirspaceZoneFeature = Feature<
  Polygon | MultiPolygon,
  AirspaceZoneProperties
> & {
  bbox?: [number, number, number, number];
};

export interface DraZoneMeta {
  type: DraZoneType;
  fullName: string;
  shortDesc: string;
  rulesUnder900g: string;
  rules900gTo25kg: string;
  color: string;
  fillColor: string;
  fillOpacity: number;
  defaultStatus: EvaluationStatus;
  severityOrder: number;
}

export interface HourlyWeatherSlot {
  time: string; // ISO
  temperatureC: number;
  apparentTempC: number;
  relativeHumidityPct: number;
  windSpeed10mMs: number;
  windGusts10mMs: number;
  windDirection10mDeg: number;
  windSpeed80mMs: number;
  windDirection80mDeg: number;
  windSpeed120mMs: number;
  precipitationMm: number;
  precipitationProbPct: number;
  visibilityM: number;
  weatherCode: number;
  capeJKg: number;
}

export interface WeatherData {
  source: 'OPEN_METEO_LIVE' | 'FALLBACK';
  updatedAt: string;
  lat: number;
  lng: number;
  current: {
    temperatureC: number;
    apparentTempC: number;
    relativeHumidityPct: number;
    dewPointC: number;
    windSpeed10mMs: number;
    windGusts10mMs: number;
    windDirection10mDeg: number;
    windSpeed80mMs: number;
    windDirection80mDeg: number;
    windSpeed120mMs: number;
    precipitationMm: number;
    rainMm: number;
    snowfallMm: number;
    visibilityM: number;
    weatherCode: number;
    capeJKg: number;
  };
  hourly: HourlyWeatherSlot[];
  note?: string;
}

export interface KpForecastPoint {
  timeTag: string;
  kp: number;
  observed: 'observed' | 'estimated' | 'predicted';
}

export interface KpIndexData {
  source: 'NOAA_SWPC_LIVE' | 'FALLBACK';
  updatedAt: string;
  currentKp: number;
  maxKpNext24h: number;
  gScale: string;
  forecast: KpForecastPoint[];
  note?: string;
}

export type GnssRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';

export interface GnssHexCell {
  h3: string;
  total: number;
  bad: number;
  score: number;
  level: GnssRiskLevel;
  center: LatLng;
  boundary: [number, number][]; // [lat, lng]
}

export interface GnssRfData {
  source: 'GPSJAM_LIVE' | 'FALLBACK_MODEL';
  datasetDate: string;
  updatedAt: string;
  targetH3: string;
  targetScore: number | null;
  targetLevel: GnssRiskLevel;
  totalAircraft: number;
  badAircraft: number;
  nearbyCells: GnssHexCell[];
  polandCells: GnssHexCell[];
  note?: string;
}

export interface Waypoint {
  id: string;
  lat: number;
  lng: number;
  altitudeAglM: number;
  label?: string;
}

export interface VlosObstacle {
  id: string;
  lat: number;
  lng: number;
  heightM: number;
  type: 'BUILDING' | 'TREES' | 'HILL' | 'CRANE' | 'OTHER';
  label: string;
}

export interface CrowdZone {
  id: string;
  lat: number;
  lng: number;
  radiusM: number;
  type: 'CROWD_GATHERING' | 'POSSIBLE_PEDESTRIANS';
  label: string;
}

export type EmiSourceType =
  | 'BTS_MAST'
  | 'POWER_LINE'
  | 'POWER_TOWER'
  | 'STEEL_STRUCTURE'
  | 'WIFI_HUB'
  | 'RADAR_OTHER';

export interface EmiSource {
  id: string;
  type: EmiSourceType;
  label: string;
  lat: number;
  lng: number;
  radiusM?: number;
  lineCoords?: [number, number][]; // [lat, lng] for power lines
  voltage?: string;
  source: 'OSM_OVERPASS' | 'MANUAL';
}

export interface ObserverProtocol {
  enabled: boolean;
  position: LatLng | null;
  name: string;
  channel: 'VOICE_DIRECT' | 'PMR_RADIO' | 'INTERCOM' | 'PHONE_HEADSET';
  channelDetail: string;
  emergencyCommands: string[];
}

export interface MissionPlan {
  name: string;
  takeoff: {
    lat: number;
    lng: number;
    surface: SurfaceType;
    notes: string;
  };
  landing: {
    sameAsTakeoff: boolean;
    lat: number;
    lng: number;
    surface: SurfaceType;
  };
  waypoints: Waypoint[];
  obstacles: VlosObstacle[];
  crowdZones: CrowdZone[];
  emiSources: EmiSource[];
  observer: ObserverProtocol;
  manualChecks: Record<string, boolean>;
}

export interface ElevationPoint {
  distanceM: number;
  lat: number;
  lng: number;
  groundElevationM: number;
  flightAltitudeAmslM: number;
  effectiveAglM: number;
  exceeds120m: boolean;
  terrainCollision: boolean;
}

export interface ElevationResponse {
  source: 'OPEN_METEO_ELEVATION' | 'FALLBACK';
  points: { lat: number; lng: number; elevationM: number }[];
  note?: string;
}

export interface FactorAssessment {
  id:
    | 'wind'
    | 'temperature'
    | 'kp'
    | 'precipitation_fog'
    | 'thunderstorm'
    | 'gnss_jamming'
    | 'gnss_spoofing'
    | 'rc_jamming'
    | 'airspace'
    | 'permissions'
    | 'mission_plan';
  title: string;
  status: EvaluationStatus;
  summary: string;
  valueLabel: string;
  details: string[];
  recommendation?: string;
  sourceLabel?: string;
  metrics?: Record<string, string | number | null>;
}

export interface ActiveZoneEvaluation {
  zone: AirspaceZoneProperties;
  matchKind: 'TAKEOFF_POINT' | 'ROUTE_INTERSECTION' | 'OPERATION_RADIUS';
  status: EvaluationStatus;
  appliedRule: string;
  actionRequired?: string;
}

export interface HourlyWindowEvaluation {
  time: string;
  hourLabel: string;
  status: EvaluationStatus;
  windMs: number;
  gustMs: number;
  tempC: number;
  precipMm: number;
  visibilityM: number;
  weatherCode: number;
  reasons: string[];
}

export interface ChecklistItem {
  id: string;
  category: string;
  title: string;
  description: string;
  autoStatus: 'OK' | 'WARN' | 'BLOCK' | 'MANUAL';
  autoMessage: string;
  manualRequired: boolean;
  checked: boolean;
}

export interface RangeBudgetResult {
  catalogMaxRangeM: number;
  weatherAdjustedMaxRangeM: number;
  routeTotalDistanceM: number;
  returnLegDistanceM: number;
  maxDistanceFromTakeoffM: number;
  estimatedFlightDistanceWithReturnM: number;
  batteryDeratingPct: number;
  headwindPenaltyPct: number;
  reservePct: number;
  estimatedBatteryUsedPct: number;
  status: EvaluationStatus;
  message: string;
}

export interface MissionPlanEvaluation {
  status: EvaluationStatus;
  routeDistanceM: number;
  maxDistanceFromPilotM: number;
  rangeBudget: RangeBudgetResult;
  elevationProfile: ElevationPoint[];
  maxEffectiveAglM: number;
  minEffectiveAglM: number;
  vlosBlockedBy: string[];
  crowdAlerts: string[];
  emiAlerts: string[];
  strategicIntersections: string[];
  surfaceWarnings: string[];
  observerWarning?: string;
  checklist: ChecklistItem[];
}

export interface MissionEvaluationResult {
  overallStatus: EvaluationStatus;
  overallTitle: string;
  overallSubtitle: string;
  blockers: string[];
  requiredActions: string[];
  warnings: string[];
  factors: FactorAssessment[];
  activeZones: ActiveZoneEvaluation[];
  hourlyWindows: HourlyWindowEvaluation[];
  nextGoodWindow: string | null;
  missionPlanEval: MissionPlanEvaluation;
  evaluatedAt: string;
}

export type RouteLineString = Feature<LineString>;

export interface GeocodeResult {
  displayName: string;
  lat: number;
  lng: number;
  type: string;
  source: 'COORDINATES' | 'NOMINATIM' | 'PRESET';
}

export interface QuickLocationPreset {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  badge?: string;
}
