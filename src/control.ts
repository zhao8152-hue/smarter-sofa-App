import { AppState, SeatState, ModelConfig, SeatSelection, Side, initialSeatState, Motor } from './types';
import { motors, MODELS } from './models';
import { t } from './i18n';
export type Angle = Motor;
export type Pose = Pick<SeatState, Angle>;
export type Comfort = 'massage' | 'heating' | 'ventilation';
export type Memory = { name: string; target: SeatSelection } & Record<Side, Pose>;
const arrangements: Side[][] = [
  ['left'],
  ['left', 'right'],
  ['left', 'middle', 'right'],
  ['left', 'middle', 'middle2', 'right'],
];
export const seatIds = (s: AppState) => arrangements[s.model.seats.length - 1];
export const seatAt = (s: AppState, id: Side) => s[`${id}Seat` as const];
export const seatList = (s: AppState) => seatIds(s).map((id) => seatAt(s, id));
export function seatLabel(s: AppState, id: SeatSelection) {
  const ids = seatIds(s),
    l = s.language;
  if (ids.length === 2) return t(l, id === 'both' ? 'bothSeats' : id === 'left' ? 'leftSeat' : 'rightSeat');
  return id === 'both' && ids.length > 1
    ? t(l, 'allSeats')
    : t(l, 'seat') + ' ' + (id === 'both' ? 1 : ids.indexOf(id) + 1);
}
function updateSeats(s: AppState, update: (seat: SeatState, id: Side) => SeatState, selection = s.selection) {
  const next = { ...s };
  for (const id of seatIds(s))
    if (selection === 'both' || id === selection) next[`${id}Seat` as const] = update(seatAt(s, id), id);
  return next;
}
export const scenes = {
  welcome: { headAngle: 0, legAngle: 0 },
  read: { headAngle: 15, legAngle: 20 },
  movie: { headAngle: 30, legAngle: 45 },
  sleep: { headAngle: 55, legAngle: 80 },
};

export function range(config: ModelConfig, key: Angle): [number, number] {
  const pair = config.seatConfig?.[`${key}Range`];
  if (pair && pair.every(Number.isFinite) && pair[0] >= 0 && pair[1] > pair[0]) return pair;
  return [0, key === 'headAngle' ? 60 : key === 'legAngle' ? 90 : 30];
}
export const supported = (c: ModelConfig, key: Motor) => !!c.drives[key];
export function adjust(seat: SeatState, patch: Partial<SeatState>, config: ModelConfig) {
  const next = { ...seat };
  for (const key of [...motors, 'heating', 'ventilation', 'massage'] as const) {
    const value = patch[key];
    if (!Number.isFinite(value)) continue;
    const [min, max] =
      key === 'heating' || key === 'ventilation' || key === 'massage'
        ? [0, config.features[key]]
        : supported(config, key)
          ? range(config, key)
          : [0, 0];
    next[key] = Math.max(min, Math.min(max, Math.round(value)));
  }
  return next;
}
export function preset(config: ModelConfig, key: keyof typeof scenes) {
  const { headAngle, legAngle, neckAngle, waistAngle } = adjust(
    initialSeatState,
    { neckAngle: 0, waistAngle: 0, ...scenes[key] },
    config,
  );
  return { headAngle, legAngle, neckAngle, waistAngle };
}
export function changeSeats(
  s: AppState,
  config: ModelConfig,
  patch: Partial<SeatState> | ((seat: SeatState) => Partial<SeatState>),
) {
  if (!s.connected || s.locked) return s;
  return updateSeats(s, (seat) => adjust(seat, typeof patch === 'function' ? patch(seat) : patch, config));
}
export function values(s: AppState, key: Angle | Comfort) {
  const vals = s.selection === 'both' ? seatList(s).map((seat) => seat[key]) : [seatAt(s, s.selection)[key]];
  return vals.every((v) => v === vals[0]) ? [vals[0]] : vals;
}
export function capture(s: AppState, name: string): Memory {
  const pose = ({ headAngle, legAngle, neckAngle, waistAngle }: SeatState) => ({
    headAngle,
    legAngle,
    neckAngle,
    waistAngle,
  });
  return {
    name,
    target: s.selection,
    left: pose(s.leftSeat),
    right: pose(s.rightSeat),
    middle: pose(s.middleSeat),
    middle2: pose(s.middle2Seat),
  };
}
export function recall(s: AppState, config: ModelConfig, m: Memory) {
  if (!s.connected || s.locked) return s;
  return updateSeats({ ...s, selection: m.target }, (seat, id) => adjust(seat, m[id], config));
}
export function stopComfort(s: AppState) {
  return updateSeats(
    { ...s, deadline: null },
    (seat) => ({ ...seat, heating: 0, ventilation: 0, massage: 0 }),
    'both',
  );
}
export const prefsKey = (id: string) => (id === MODELS[0].id ? 'sofa-prefs-v2' : 'sofa-prefs-v2-' + id);
export const demoUpdate = '1.5.0';
export function createState(model = MODELS[0]): AppState {
  const seat = { ...initialSeatState, ...preset(model, 'welcome') };
  const defaults: AppState = {
    model,
    middleSeat: { ...seat },
    middle2Seat: { ...seat },
    leftSeat: { ...seat },
    rightSeat: { ...seat },
    selection: model.seats.length === 1 ? 'left' : 'both',
    firmware: '1.4.2',
    room: { curtainsOpen: true, ac: null },
    activeTab: 'home',
    voiceStep: 0,
    activeModelId: model.id,
    language: 'zh',
    user: { name: 'Alex Chen', avatar: '' },
    connected: true,
    showModel: model.engine === 'glb',
    locked: false,
    deadline: null,
    memories: [],
    rgb: { mode: 'solid', color: '#f69d55', brightness: 75, enabled: model.features.rgb },
    audio: { volume: 55, treble: 50, bass: 50, preset: 'pop' },
  };
  try {
    const prefs = JSON.parse(localStorage.getItem(prefsKey(model.id)) || '{}');
    if (typeof prefs.deviceName === 'string') defaults.deviceName = prefs.deviceName.trim().slice(0, 24);
    if (prefs.firmware === demoUpdate) defaults.firmware = demoUpdate;
    const lang = localStorage.getItem('sofa-lang') || prefs.language;
    prefs.user = JSON.parse(localStorage.getItem('sofa-user') || 'null') || prefs.user;
    if (['zh', 'en', 'es', 'de', 'ja'].includes(lang)) defaults.language = lang;
    if (typeof prefs.user?.name === 'string' && typeof prefs.user.avatar === 'string')
      defaults.user = prefs.user;
    if (Array.isArray(prefs.memories))
      defaults.memories = prefs.memories
        .filter(
          (m: Memory) =>
            typeof m?.name === 'string' &&
            [...seatIds(defaults), 'both'].includes(m.target) &&
            seatIds(defaults).every(
              (id) => Number.isFinite(m[id]?.headAngle) && Number.isFinite(m[id]?.legAngle),
            ) &&
            [m.left?.headAngle, m.left?.legAngle, m.right?.headAngle, m.right?.legAngle].every(
              Number.isFinite,
            ),
        )
        .slice(0, 6)
        .map((m: Memory) => {
          const next = { ...m };
          for (const id of seatIds(defaults)) {
            const { headAngle, legAngle, neckAngle, waistAngle } = adjust(seat, m[id], model);
            next[id] = { headAngle, legAngle, neckAngle, waistAngle };
          }
          return next;
        });
  } catch {
    /* private browsing */
  }
  if (
    model === MODELS[0] &&
    typeof document !== 'undefined' &&
    document.documentElement.dataset.preview === 'comfort'
  ) {
    defaults.leftSeat.ventilation = 2;
    defaults.rightSeat.heating = 2;
    defaults.rightSeat.massage = 2;
    defaults.selection = 'left';
  }
  return defaults;
}
