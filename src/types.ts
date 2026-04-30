export interface SeatState {
  headAngle: number; // 0 to 45
  waistAngle: number; // 0 to 30
  legAngle: number; // 0 to 90
  ventilation: number; // 0, 1, 2, 3
  heating: number; // 0, 1, 2, 3
  massage: number; // 0, 1, 2, 3
}

export type SeatSelection = 'left' | 'right' | 'both';

export interface AppState {
  leftSeat: SeatState;
  rightSeat: SeatState;
  selection: SeatSelection;
  activeTab: 'home' | 'multimedia' | 'settings';
  activeModelId: string;
  rgb: {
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
  music: {
    isPlaying: boolean;
    progress: number;
    repeatMode: 'once' | 'shuffle' | 'loop';
  };
  language: 'en' | 'zh' | 'de' | 'es' | 'ja';
  user: {
    name: string;
    avatar: string;
  };
}

export const initialSeatState: SeatState = {
  headAngle: 0,
  waistAngle: 0,
  legAngle: 0,
  ventilation: 0,
  heating: 0,
  massage: 0,
};

// --- 模型配置类型 ---

/** 模型的节点名称映射 */
export interface ModelNodeMap {
  backrest_left?: string;
  backrest_right?: string;
  legrest_left?: string;
  legrest_right?: string;
  seat_left?: string;
  seat_right?: string;
  armrest_left?: string;
  armrest_right?: string;
  back_panel_left?: string;
  back_panel_right?: string;
}

/** 模型配置文件结构 */
export interface ModelConfig {
  name: string;
  description?: string;
  /** 模型整体缩放 */
  scale: number;
  /** 模型在场景中的位置偏移 */
  position: [number, number, number];
  /** 相机设置 */
  camera: {
    position: [number, number, number];
    fov: number;
  };
  /** 节点名称映射：配置中的 key → GLB 中的实际节点名 */
  nodes: ModelNodeMap;
  /** 座椅角度范围 */
  seatConfig?: {
    headAngleRange?: [number, number];
    legAngleRange?: [number, number];
  };
}

/** 模型列表中的一项 */
export interface ModelEntry {
  id: string;
  name: string;
  config: ModelConfig | null;
  glbPath: string;
}
