import { t } from '../i18n';
import { changeSeats, preset, stopComfort } from '../control';
import type { AppState, ModelConfig } from '../types';

// A fixed loop makes the hands-free demo repeatable. Only completed commands advance it.
export const samples = [
  'massageCmd',
  'movieCmd',
  'acOn',
  'ventCmd',
  'curtainOpen',
  'heatCmd',
  'lightOff',
  'stopCmd',
  'readCmd',
  'acOff',
  'curtainClose',
  'resetCmd',
  'lightOn',
] as const;
export type Intent = (typeof samples)[number];
export function sampleList(c: ModelConfig) {
  const f = c.features;
  return samples.filter((k) => {
    switch (k) {
      case 'ventCmd':
        return c.seats.length > 1 && f.ventilation >= 3;
      case 'heatCmd':
        return c.seats.length === 2 && f.heating > 0;
      case 'massageCmd':
        return c.seats.length > 1 && f.massage >= 2;
      case 'resetCmd':
        return c.seats.length === 2;
      case 'stopCmd':
        return c.seats.length === 2 && !!(f.heating || f.ventilation || f.massage);
      case 'movieCmd':
      case 'readCmd':
      case 'lightOn':
      case 'lightOff':
        return f.rgb;
      default:
        return true;
    }
  });
}
type Parsed =
  | { key: Intent; temp?: number }
  | {
      key: 'comfort';
      side: AppState['selection'];
      feature: 'massage' | 'heating' | 'ventilation';
      level: number;
    };
const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/\s/g, '')
    .replace(/[，。！？,.!?]+$/, '')
    .replace(/^(请帮我|帮我|请)/, '');
export function parseVoice(text: string, language: string, config?: ModelConfig): Parsed | undefined {
  const q = normalize(text);
  const key = samples.find((k) => normalize(t(language, k)) === q);
  if (key) return { key };
  if (/^(开启|打开|切换到|进入)?(电影|观影)(模式)?$/.test(q) || q === '我想看电影')
    return { key: 'movieCmd' };
  if (/^(开启|打开|切换到|进入)?阅读(模式)?$/.test(q)) return { key: 'readCmd' };
  if (/^(关上|拉上|关闭|合上)窗帘$/.test(q)) return { key: 'curtainClose' };
  if (/^(拉开|打开)窗帘$/.test(q)) return { key: 'curtainOpen' };
  if (/^(关闭|关掉|关)(沙发)?(氛围)?灯$/.test(q)) return { key: 'lightOff' };
  if (/^(打开|开启|开)(沙发)?(氛围)?灯$/.test(q)) return { key: 'lightOn' };
  if (/^(打开|开启)空调$/.test(q)) return { key: 'acOn' };
  if (/^(关闭|关掉)空调$/.test(q)) return { key: 'acOff' };
  const ac = q.match(/^(?:把)?空调(?:调到|设为|设置为|调至)?(1[6-9]|2[0-9]|30)(?:度|°c)?$/);
  if (ac) return { key: 'acOn', temp: Number(ac[1]) };
  const seat = q.match(
    /^(打开|开启|关闭)?(左座|左边|右座|右边|双座)?(按摩|加热|通风)(?:调到|设为)?([一二三四五12345])?档?$/,
  );
  if (!seat || (seat[1] === '关闭' && seat[4])) return;
  const side = seat[2]?.startsWith('左') ? 'left' : seat[2]?.startsWith('右') ? 'right' : 'both';
  const level = seat[1] === '关闭' ? 0 : seat[4] ? ('一二三四五12345'.indexOf(seat[4]) % 5) + 1 : 1;
  const feature = seat[3] === '按摩' ? 'massage' : seat[3] === '加热' ? 'heating' : 'ventilation';
  if (level > (config?.features[feature] ?? 3)) return;
  return {
    key: 'comfort',
    feature: seat[3] === '按摩' ? 'massage' : seat[3] === '加热' ? 'heating' : 'ventilation',
    side,
    level,
  };
}
export function executeVoice(state: AppState, config: ModelConfig, text: string) {
  const cmd = parseVoice(text, state.language, config),
    l = state.language;
  if (
    !cmd ||
    (cmd.key === 'comfort'
      ? !config.features[cmd.feature] ||
        cmd.level > config.features[cmd.feature] ||
        (cmd.side === 'right' && config.seats.length === 1)
      : !sampleList(config).includes(cmd.key))
  )
    return { state, reply: t(l, 'tryAgain') };
  if (!state.connected || state.locked) return { state, reply: t(l, 'blockedVoice') };
  let next = state,
    reply = t(l, 'understood') + ' · ' + text;
  switch (cmd.key) {
    case 'movieCmd':
    case 'readCmd': {
      const movie = cmd.key === 'movieCmd';
      next = changeSeats(
        {
          ...state,
          selection: 'both',
          room: { ...state.room, curtainsOpen: !movie },
          rgb: {
            enabled: true,
            brightness: movie ? 25 : 80,
            color: movie ? '#5986ff' : '#ffe2ac',
            mode: 'solid',
          },
        },
        config,
        preset(config, movie ? 'movie' : 'read'),
      );
      reply = t(l, movie ? 'movieReply' : 'readReply');
      break;
    }
    case 'curtainOpen':
    case 'curtainClose':
      next = { ...state, room: { ...state.room, curtainsOpen: cmd.key === 'curtainOpen' } };
      break;
    case 'lightOn':
    case 'lightOff':
      next = {
        ...state,
        rgb: {
          ...state.rgb,
          enabled: cmd.key === 'lightOn',
          brightness: cmd.key === 'lightOn' ? state.rgb.brightness || 75 : state.rgb.brightness,
        },
      };
      break;
    case 'acOn':
    case 'acOff':
      next = { ...state, room: { ...state.room, ac: cmd.key === 'acOn' ? (cmd.temp ?? 24) : null } };
      break;
    case 'ventCmd':
      next = changeSeats({ ...state, selection: 'right' }, config, { ventilation: 3 });
      break;
    case 'heatCmd':
      next = changeSeats({ ...state, selection: 'both' }, config, { heating: 1 });
      break;
    case 'resetCmd':
      next = changeSeats({ ...state, selection: 'both' }, config, preset(config, 'welcome'));
      break;
    case 'massageCmd':
      next = changeSeats({ ...state, selection: 'left' }, config, { massage: 2 });
      break;
    case 'comfort':
      next = changeSeats({ ...state, selection: cmd.side }, config, { [cmd.feature]: cmd.level });
      reply = [
        t(l, cmd.side === 'both' ? 'bothSeats' : cmd.side === 'left' ? 'leftSeat' : 'rightSeat'),
        t(l, cmd.feature),
        t(l, (['off', 'level1', 'level2', 'level3', 'level4', 'level5'] as const)[cmd.level]),
      ].join(' · ');
      break;
    case 'stopCmd':
      next = stopComfort(state);
      break;
  }
  if (config.seats.length === 1 && next.selection === 'both') next = { ...next, selection: 'left' };
  return { state: next, reply };
}
