export interface SeatState {
  headAngle: number;
  neckAngle: number;
  waistAngle: number;
  legAngle: number;
  ventilation: number;
  heating: number;
  massage: number;
}

export type Side = 'left' | 'right' | 'middle' | 'middle2';
export type SeatSelection = Side | 'both';

export interface AppState {
  model: ModelConfig;
  middleSeat: SeatState;
  middle2Seat: SeatState;
  leftSeat: SeatState;
  rightSeat: SeatState;
  selection: SeatSelection;
  activeTab: 'home' | 'multimedia' | 'settings';
  voiceStep: number;
  activeModelId: string;
  deviceName?: string;
  firmware: string;
  room: { curtainsOpen: boolean; ac: number | null };
  showModel: boolean;
  connected: boolean;
  locked: boolean;
  deadline: number | null;
  memories: import('./control').Memory[];
  rgb: {
    enabled: boolean;
    mode: 'gradient' | 'solid' | 'cycle' | 'music' | 'breath';
    color: string;
    brightness: number;
  };
  audio: {
    volume: number;
    treble: number;
    bass: number;
    preset: 'classical' | 'pop' | 'jazz' | 'rock' | 'bass' | 'symphony';
  };
  language: 'en' | 'zh' | 'de' | 'es' | 'ja';
  user: {
    name: string;
    avatar: string;
  };
}

export const initialSeatState: SeatState = {
  headAngle: 0,
  neckAngle: 0,
  waistAngle: 0,
  legAngle: 0,
  ventilation: 0,
  heating: 0,
  massage: 0,
};

export type Point = [number, number, number];
export type Motor = 'headAngle' | 'legAngle' | 'neckAngle' | 'waistAngle';
// Coordinates are in the original GLB rest frame. The actuator spans E–F.
export type Mechanism = {
  mode: 'direct' | 'four';
  units: number; // millimetres per scene unit
  retract: boolean;
  e: Point;
  f: Point;
  a?: Point;
  b?: Point;
  c?: Point;
  d?: Point;
  nodes?: Partial<Record<'input' | 'follower' | 'barrel' | 'rod', string>>;
};
export type Joint = {
  node: string;
  pivot: Point;
  grip: Point;
  axis: 'x' | 'y' | 'z';
  reverse: boolean;
  travel: Point;
  direction?: Point;
  mechanism?: Mechanism;
  // The lower edge of the upholstered seat front follows the legrest.
  front?: { seamY: number; seamZ: number; depth: number };
};
export type CushionMotion = { slide: number; rise: number; sink: number; relief?: 'front' | number[] };
export type Binding = {
  // Signed rest-surface offsets in 1/10000ths of cushion height.
  shape?: number[];
  motion?: CushionMotion | false;
  seat: string;
  arm: string;
  top: Point;
  lumbar: Point;
  cushion: Point;
  width: number;
  joints: Partial<Record<Motor, Joint>>;
};
export type Drive = { stroke: number; speed: number; mid: number };
export interface ModelConfig {
  version: 1;
  engine: 'native' | 'glb';
  id: string;
  name: string;
  code: string;
  zoom: number;
  seats: Binding[];
  seatConfig: Partial<Record<`${Motor}Range`, [number, number]>>;
  drives: Partial<Record<Motor, Drive>>;
  features: { heating: number; massage: number; ventilation: number; rgb: boolean; audio: boolean };
  bytes?: Blob;
  asset?: string;
  matchCushions?: boolean;
  photo?: string;
  zones?: import('./lib/comfortEffects').Zones[];
}
