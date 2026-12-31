import { lazy, Suspense, useState, useEffect, useRef } from 'react';
import {
  Armchair,
  Sofa,
  Link2,
  Timer,
  LockKeyhole,
  LockKeyholeOpen,
  ChevronDown,
  ChevronRight,
  Box,
  Image,
  BookmarkPlus,
  RotateCcw,
  History,
  Trash2,
  Check,
} from 'lucide-react';
import {
  seatLabel,
  seatIds,
  supported,
  preset,
  Angle,
  capture,
  changeSeats,
  range,
  recall,
  scenes,
  values,
} from '../control';
import { ModelConfig, SeatSelection, SeatState } from '../types';
import { Library } from '../models';
import { t } from '../i18n';
import { Dialog, Slider, TabProps } from './UI';
import { ErrorBoundary } from './ErrorBoundary';

import VoiceAssistant from './VoiceAssistant';
import ComfortEffects from './ComfortEffects';
import { ComfortPanel } from './ComfortPanel';
import { Posture } from './Posture';

const SofaVisualizer = lazy(() => import('./SofaVisualizer'));
const motorLabels = [
  ['headAngle', 'back'],
  ['legAngle', 'leg'],
  ['neckAngle', 'neck'],
  ['waistAngle', 'waist'],
] as const;
type Panel = 'timer' | 'remember' | 'memory' | 'currentDevice';

export default function HomeTab({
  state,
  setState,
  library,
  modelConfig,
  notify,
}: TabProps & { library: Library; modelConfig: ModelConfig }) {
  const view = state.showModel;
  const voiceStage = useRef<HTMLElement>(null);
  const [panel, show] = useState<Panel>();
  const [name, setName] = useState('');
  const [now, setNow] = useState(Date.now);
  const { language: l, connected, locked, deadline, selection, memories } = state;
  const blocked = !connected || locked;
  const label = (side: SeatSelection) => seatLabel(state, side);
  const ids = seatIds(state);
  const sides: SeatSelection[] = ids.length === 2 ? ['left', 'both', 'right'] : [...ids, 'both'];
  const angles = motorLabels.filter(([key]) => supported(modelConfig, key));
  const native = modelConfig.engine === 'native';
  const comfort =
    modelConfig.features.heating + modelConfig.features.massage + modelConfig.features.ventilation;
  const photo = native ? './lounge.webp' : modelConfig.photo;
  const update = (patch: Partial<SeatState> | ((s: SeatState) => Partial<SeatState>)) =>
    setState((s) => changeSeats(s, modelConfig, patch));
  const select = (selection: SeatSelection) => setState((s) => ({ ...s, selection }));
  const close = () => {
    show(undefined);
  };
  const duration = Math.max(0, Math.ceil(((deadline ?? 0) - now) / 1000));
  useEffect(() => {
    if (!deadline) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [deadline]);
  const save = () => {
    if (!name.trim() || memories.length >= 6) return;
    setState((s) => ({ ...s, memories: [capture(s, name.trim()), ...s.memories] }));
    close();
    notify(t(l, 'saved'));
  };
  const openSave = () => {
    setName(label(selection) + ' ' + (memories.length + 1));
    show('remember');
  };
  const status = (
    <span className={connected ? 'online' : 'offline'}>{t(l, connected ? 'connected' : 'offline')}</span>
  );
  const connect = () => setState((s) => ({ ...s, connected: true }));
  const memoryFull = memories.length >= 6;
  const adjust = (key: Angle, kind: (typeof motorLabels)[number][1]) => {
    const [min, max] = range(modelConfig, key);
    const vals = values(state, key);
    return (
      <div className="adjust" key={key}>
        <div className="row">
          <span className="angle-name">
            <svg
              viewBox="0 0 26 26"
              width="24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M4 6l4 12h10m-9 4h7" />
              {kind === 'back' ? (
                <path d="M9 4a10 10 0 0 1 7 9m-3-2 3 2 2-3" />
              ) : (
                <path d="m18 18 5-5m-9 0a7 7 0 0 0 5-6m-3 2 3-2 2 3" />
              )}
            </svg>
            {t(l, kind)}
          </span>
          <output>
            {vals.length > 1 && ids.length === 2 && <small>{t(l, 'mixed')}</small>}
            {vals.map((v) => v + '°').join(' / ')}
          </output>
        </div>
        <Slider
          label={t(l, kind)}
          min={min}
          max={max}
          values={vals}
          disabled={blocked}
          onSet={(v) => update({ [key]: v })}
          onStep={(d) => update((seat) => ({ [key]: seat[key] + d }))}
        />
      </div>
    );
  };
  return (
    <>
      <div className="headline">
        <div>
          <h1>
            <button onClick={() => show('currentDevice')} className="device">
              <span>{state.deviceName || (native ? t(l, 'sofa') : modelConfig.name)}</span>
              <ChevronDown size={21} />
            </button>
          </h1>
          <div className="sub">
            {status}
            <span className="divider" />
            <span className="model-id">{modelConfig.code}</span>
            <small className="demo-mobile">{t(l, 'demo')}</small>
          </div>
        </div>
        <div className="actions">
          <button
            className="pill"
            hidden={!comfort}
            disabled={blocked}
            aria-pressed={!!deadline}
            onClick={() => show('timer')}
          >
            <Timer size={18} />
            {deadline ? (
              Math.floor(duration / 60) + ':' + String(duration % 60).padStart(2, '0')
            ) : (
              <span className="timer-label">{t(l, 'timer')}</span>
            )}
          </button>
          <button
            className="pill"
            aria-pressed={locked}
            disabled={!connected}
            onClick={() => setState((s) => ({ ...s, locked: !s.locked }))}
          >
            {locked ? <LockKeyhole size={17} /> : <LockKeyholeOpen size={17} />}
            <span className="lock-label">{t(l, locked ? 'unlock' : 'lock')}</span>
          </button>
          <VoiceAssistant
            stage={voiceStage}
            state={state}
            setState={setState}
            config={modelConfig}
            notify={notify}
          />
        </div>
      </div>
      {blocked && (
        <button
          className="banner"
          onClick={!connected ? connect : () => setState((s) => ({ ...s, locked: false }))}
        >
          {t(l, !connected ? 'connect' : 'locked')}
          <ChevronRight size={16} />
        </button>
      )}
      <div className="dashboard">
        <section
          ref={voiceStage}
          className={'stage' + (view ? ' model' : '')}
          aria-label={native ? t(l, 'doubleSofa') : modelConfig.name}
        >
          {view ? (
            <ErrorBoundary>
              <Suspense fallback={<div className="fallback">{t(l, 'loading3D')}</div>}>
                <SofaVisualizer state={state} setState={setState} modelConfig={modelConfig} />
              </Suspense>
            </ErrorBoundary>
          ) : (
            <>
              <img
                src={photo}
                style={
                  native
                    ? undefined
                    : { backgroundImage: 'url(' + './room.webp' + ')', backgroundSize: 'cover' }
                }
                alt={native ? t(l, 'doubleSofa') : modelConfig.name}
                draggable={false}
              />
              <ComfortEffects state={state} />
              {ids.map((side) => (
                <button
                  key={side}
                  className={'spot ' + side}
                  hidden={ids.length === 1}
                  style={
                    native
                      ? undefined
                      : {
                          left: modelConfig.zones![ids.indexOf(side)].cushion.x / 10 + '%',
                          top: modelConfig.zones![ids.indexOf(side)].cushion.y / 7.5 + '%',
                        }
                  }
                  aria-label={t(l, 'photo') + ' · ' + label(side)}
                  aria-pressed={selection === side || selection === 'both'}
                  onClick={() => select(selection === side ? 'both' : side)}
                >
                  <span />
                </button>
              ))}
            </>
          )}

          {photo && (
            <button className="view" onClick={() => setState((s) => ({ ...s, showModel: !s.showModel }))}>
              {view ? <Image size={17} /> : <Box size={18} />}
              {t(l, view ? 'photo' : 'view')}
            </button>
          )}
          {ids.length > 1 && (
            <div className="seat-switch" data-multi={ids.length > 2}>
              {sides.map((side) => {
                const Icon = side === 'both' ? Link2 : Armchair;
                return (
                  <button
                    key={side}
                    aria-label={label(side)}
                    aria-pressed={selection === side}
                    onClick={() => select(side)}
                  >
                    <Icon size={18} />
                    {ids.length > 2 && side !== 'both' ? ids.indexOf(side) + 1 : label(side)}
                  </button>
                );
              })}
            </div>
          )}
        </section>
        <section className="panel controls">
          <div className="quick">
            <h2>{t(l, 'presets')}</h2>
            <div className="scenes">
              {(Object.keys(scenes) as (keyof typeof scenes)[]).map((key) => {
                const pose = preset(modelConfig, key);
                const active = angles.every(([k]) => values(state, k).every((n) => n === pose[k]));
                return (
                  <button key={key} disabled={blocked} aria-pressed={active} onClick={() => update(pose)}>
                    <Posture back={pose.headAngle} leg={pose.legAngle} />
                    {t(l, key)}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="fine">
            <div className="row">
              <h2>{t(l, 'adjust')}</h2>
              <button
                className="text-btn"
                disabled={blocked}
                onClick={() => {
                  update(preset(modelConfig, 'welcome'));
                  notify(label(selection) + ' · ' + t(l, 'reset'));
                }}
              >
                <RotateCcw size={16} />
                {t(l, 'reset')}
              </button>
            </div>
            {angles.map(([key, kind]) => adjust(key, kind))}
          </div>
          <div className="memory-actions">
            <button
              className="primary"
              disabled={blocked}
              onClick={() => (memoryFull ? show('memory') : openSave())}
            >
              <BookmarkPlus size={19} />
              {t(l, memoryFull ? 'edit' : 'remember')}
            </button>
            <button className="secondary" disabled={blocked} onClick={() => show('memory')}>
              <History size={19} />
              {t(l, 'memory')}
              {memories.length > 0 && ' · ' + memories.length}
            </button>
          </div>
        </section>
        <ComfortPanel state={state} update={update} selectionLabel={label(selection)} />
      </div>
      {panel && (
        <Dialog title={t(l, panel)} language={l} onClose={close}>
          {panel === 'currentDevice' ? (
            <>
              <p>{status}</p>
              {library.models.map((m) => (
                <div className="model-choice" key={m.id}>
                  <button
                    disabled={locked}
                    className="list-row"
                    onClick={() => {
                      if (m.id !== modelConfig.id) library.activate(m);
                      close();
                    }}
                  >
                    <Sofa />
                    {(m.id === modelConfig.id && state.deviceName) ||
                      (m.engine === 'native' ? t(l, 'sofa') : m.name)}{' '}
                    <small>{m.code}</small>
                    {m.id === state.activeModelId && <Check size={18} />}
                  </button>
                </div>
              ))}
              <button
                className="secondary"
                onClick={() => setState((s) => ({ ...s, activeTab: 'settings' }))}
              >
                {t(l, 'navSettings')}
                <ChevronRight size={17} />
              </button>
            </>
          ) : panel === 'timer' ? (
            <>
              <p>{t(l, 'duration')}</p>
              <div className="options">
                {[0, 15, 30, 60].map((minutes) => (
                  <button
                    key={minutes}
                    className="secondary"
                    onClick={() => {
                      const now = Date.now();
                      setNow(now);
                      setState((s) => ({ ...s, deadline: minutes ? now + minutes * 60000 : null }));
                      close();
                    }}
                  >
                    {minutes ? minutes + ' min' : t(l, 'off')}
                  </button>
                ))}
              </div>
            </>
          ) : panel === 'remember' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <label>
                {t(l, 'name')}
                <input
                  autoFocus
                  onFocus={(e) => e.currentTarget.select()}
                  maxLength={20}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <p>
                {label(selection)} ·{' '}
                {angles
                  .map(([k, kind]) => t(l, kind) + ' ' + values(state, k).join('° / ') + '°')
                  .join(' · ')}
              </p>
              <button className="primary" disabled={!name.trim()}>
                {t(l, 'save')}
              </button>
            </form>
          ) : (
            <>
              {memories.length === 0 && <p>{t(l, 'emptyMemory')}</p>}
              {memories.map((m, i) => (
                <div className="list-row" key={i}>
                  <button
                    className="memory"
                    onClick={() => {
                      setState((s) => recall(s, modelConfig, m));
                      close();
                      notify(m.name);
                    }}
                  >
                    <b>{m.name}</b>
                    {ids
                      .filter((side) => m.target === 'both' || side === m.target)
                      .map((side) => (
                        <small key={side}>
                          {label(side)} ·{' '}
                          {angles.map(([k, kind]) => t(l, kind) + ' ' + (m[side][k] ?? 0) + '°').join(' · ')}
                        </small>
                      ))}
                  </button>
                  <button
                    className="circle"
                    aria-label={t(l, 'remove') + ' ' + m.name}
                    onClick={() =>
                      setState((s) => ({ ...s, memories: s.memories.filter((_, j) => j !== i) }))
                    }
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              ))}
              {!memoryFull && (
                <button className="primary" onClick={openSave}>
                  <BookmarkPlus size={18} />
                  {t(l, 'remember')}
                </button>
              )}
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
