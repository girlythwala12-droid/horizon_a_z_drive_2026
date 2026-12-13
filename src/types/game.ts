export type CarCategory =
  | 'supercar'
  | 'muscle'
  | 'suv'
  | 'truck'
  | 'tuner'
  | 'hatch'
  | 'van'
  | 'sedan'
  | 'hypercar'
  | 'offroad';

export type RearDoorStyle = 'trunk' | 'hatchback' | 'tailgate' | 'decklid';

export type CarRegion = 'global' | 'sa' | 'usa';
export type CarBodyStyle =
  | 'standard'
  | 'jeep'
  | 'pickup'
  | 'cybertruck'
  | 'luxury'
  | 'supercar'
  | 'van';

export interface CarSpec {
  id: string;
  letter: string;
  name: string;
  brand: string;
  category: CarCategory;
  region: CarRegion;
  bodyStyle?: CarBodyStyle;
  defaultColor: string;
  topSpeedKmh: number;
  accel: number; // 0-100 scale
  handling: number; // 0-100 scale
  price: number;
  description: string;
  dimensions: {
    length: number;
    width: number;
    bodyHeight: number;
    cabinHeight: number;
    cabinLengthRatio: number;
    hoodLengthRatio: number;
    wheelRadius: number;
    wheelWidth: number;
    groundClearance: number;
    rearStyle: RearDoorStyle;
  };
}

export type FinishType = 'gloss' | 'matte' | 'metallic' | 'chrome';
export type RimStyle =
  | 'sport5'
  | 'mesh'
  | 'deepdish'
  | 'beadlock'
  | 'forged'
  | 'te37'
  | 'star_chrome'
  | 'wire_luxury';
export type TireStyle =
  | 'street'
  | 'semislick'
  | 'drag_slick'
  | 'offroad'
  | 'monster'
  | 'whitewall'
  | 'stretched';
export type BumperStyle = 'stock' | 'street' | 'gt_aero' | 'baja';
export type TurboStyle =
  | 'none'
  | 'single_big'
  | 'twin_intercooler'
  | 'blower'
  | 'quad_carbon'
  | 'nitro_biturbo';
export type EngineType =
  | 'i4_turbo'
  | 'v6_twin'
  | 'v8_muscle'
  | 'v10_screamer'
  | 'v12_hyper'
  | 'v16_quad';
export type SpoilerStyle = 'none' | 'ducktail' | 'gt_wing' | 'roof_rack';
export type RideHeight = 'slammed' | 'track' | 'stock' | 'lifted';
export type InteriorTheme = 'obsidian' | 'cognac' | 'crimson' | 'cream' | 'emerald' | 'cobalt';
export type SteeringWheelStyle = 'sport_d' | 'luxury_wood' | 'gt_carbon' | 'drift_deep';
export type ExhaustStyle = 'dual' | 'quad_ti' | 'center_hyper' | 'side_pipes';
export type CaliperColor = 'red' | 'yellow' | 'cyan' | 'silver' | 'gold';

export interface CustomizationConfig {
  color: string;
  finish: FinishType;
  rimStyle: RimStyle;
  rimColor: string;
  tireStyle: TireStyle;
  bumperStyle: BumperStyle;
  turboStyle: TurboStyle;
  engineType: EngineType;
  spoilerStyle: SpoilerStyle;
  rideHeight: RideHeight;
  interiorTheme?: InteriorTheme;
  steeringWheelStyle?: SteeringWheelStyle;
  exhaustStyle?: ExhaustStyle;
  caliperColor?: CaliperColor;
}

export interface DoorState {
  left: boolean;
  right: boolean;
  trunk: boolean;
  hood: boolean;
}

export type HeadlightMode = 'off' | 'low' | 'high';
export type IndicatorMode = 'off' | 'left' | 'right' | 'hazard';

export interface VehicleLightState {
  headlights: HeadlightMode;
  indicators: IndicatorMode;
}

export type PlaceType = 'business' | 'house' | 'parking' | 'garage' | 'landmark';

export interface DistrictZone {
  id: string;
  name: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  tint: string;
}

export interface WorldPlace {
  id: string;
  name: string;
  type: PlaceType;
  subtitle: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  rotY: number;
  price: number;
  incomePerMin?: number;
  accentColor: string;
  padX: number;
  padZ: number;
}

export interface RoadSegment {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  lanes: number;
  name: string;
}

export interface ParkingBay {
  id: string;
  lotId: string;
  x: number;
  z: number;
  rotY: number;
  occupied: boolean;
  npcColor?: string;
  npcLetter?: string;
}

export interface BuildingBlock {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  color: string;
  style: 'tower' | 'midrise' | 'shop' | 'warehouse';
}

export type TransmissionMode = 'automatic' | 'manual';
export type SteeringMode = 'wheel' | 'tilt';
export type CameraView = 'chase' | 'far' | 'interior' | 'hood' | 'orbit';
export type PlayMode = 'single' | 'multiplayer';
export type TimeOfDay = 'day' | 'sunset';
export type SceneLocationMode = 'outside_garage' | 'city';
export type PlayerControlMode = 'driving' | 'walking';
export type WalkCameraMode = 'third_person' | 'shoulder' | 'first_person';

export interface GameSettings {
  transmission: TransmissionMode;
  steeringMode: SteeringMode;
  cameraView: CameraView;
  soundEnabled: boolean;
  timeOfDay: TimeOfDay;
}

export interface TelemetryState {
  speedKmh: number;
  rpm: number;
  gearLabel: string; // P, R, N, D or R, N, 1..6
  gearIndex: number;
  clutch: number; // 0..1
  brake: number; // 0..1
  throttle: number; // 0..1
  handbrake: boolean;
  steerAngle: number; // -1..1
  turboBoost: number; // 0..1.5 bar
  isParkedCleanly: boolean;
  nearbyPlace: WorldPlace | null;
  insidePlace: WorldPlace | null;
  nearbyCarId: string | null;
  nearbyCarLabel: string | null;
  playerMode: PlayerControlMode;
  policeChasing: boolean;
  policeReason: string | null;
  playerX: number;
  playerZ: number;
  playerRotY: number;
  walkSpeedMps?: number;
  walkSprint?: boolean;
  walkCrouch?: boolean;
  walkAirborne?: boolean;
  walkDashReady?: boolean;
  isDrifting?: boolean;
  driftAngleDeg?: number;
  exhaustFlame?: boolean;
}

export interface ChatMessage {
  msgId: string;
  id: string;
  name: string;
  text: string;
  ts: number;
}

export interface RemotePlayerData {
  id: string;
  name: string;
  room: string;
  chatOnly?: boolean;
  playerMode?: PlayerControlMode;
  x: number;
  y: number;
  z: number;
  rotY: number;
  speed: number;
  steer: number;
  carLetter: string;
  color: string;
  finish: FinishType;
  rimStyle: RimStyle;
  rimColor?: string;
  tireStyle: TireStyle;
  bumperStyle: BumperStyle;
  turboStyle: TurboStyle;
  engineType?: EngineType;
  spoilerStyle: SpoilerStyle;
  rideHeight?: RideHeight;
  interiorTheme?: InteriorTheme;
  steeringWheelStyle?: SteeringWheelStyle;
  exhaustStyle?: ExhaustStyle;
  caliperColor?: CaliperColor;
  doors: DoorState;
  lights?: VehicleLightState;
}

