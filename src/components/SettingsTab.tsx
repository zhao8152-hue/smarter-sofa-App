import { seatAt, seatIds, seatLabel } from '../control';
import { version } from '../../package.json';
import Update from './Update';
import { demoUpdate } from '../control';
import { useState } from 'react';
import {
  CloudDownload,
  Info,
  Bluetooth,
  BluetoothOff,
  ChevronRight,
  Globe,
  BookOpen,
  Stethoscope,
  Pencil,
  LockKeyhole,
  Lightbulb,
  Activity,
  Flame,
  Wind,
  MonitorSmartphone,
} from 'lucide-react';
import type { AppState } from '../types';
import { stopComfort } from '../control';
import { lastDrag } from '../lib/dragMeter';
import { Dialog, TabProps } from './UI';
import { Portrait, Profile } from './Profile';
import { Posture } from './Posture';
import { t } from '../i18n';

type Modal = 'manual' | 'diagnostics' | 'editProfile' | 'rename' | 'disconnect' | 'ota';
const features = [
  ['massage', Activity],
  ['heating', Flame],
  ['ventilation', Wind],
] as const;

export default function SettingsTab({
  state,
  setState,
  notify,
  navigate,
}: TabProps & { navigate: (tab: AppState['activeTab']) => void }) {
  const { language: l, user, connected, locked, rgb } = state;
  const [modal, show] = useState<Modal>();
  const [name, setName] = useState('');
  const deviceName = state.deviceName || (state.model.engine === 'native' ? t(l, 'sofa') : state.model.name);
  const sample = lastDrag();
  const close = () => show(undefined);
  const save = (data: Partial<Pick<AppState, 'user' | 'deviceName'>>) => {
    setState((s) => ({ ...s, ...data }));
    close();
    notify(t(l, 'saved'));
  };
  function connection() {
    setState((s) =>
      s.connected
        ? { ...stopComfort(s), connected: false, locked: false, rgb: { ...s.rgb, enabled: false } }
        : { ...s, connected: true },
    );
    close();
    notify(t(l, connected ? 'offline' : 'connected'));
  }
  return (
    <>
      <div className="headline">
        <h1>{t(l, 'navSettings')}</h1>
        <span className="demo-tag">{t(l, 'demo')}</span>
      </div>
      <div className="columns settings-layout">
        <section className="panel hardware">
          <div className="device-visual">
            <img
              style={
                state.model.engine === 'native'
                  ? undefined
                  : { backgroundImage: 'url(' + './room.webp' + ')', backgroundSize: 'cover' }
              }
              src={state.model.engine === 'native' ? './lounge.webp' : state.model.photo || './room.webp'}
              alt={deviceName}
            />
            <span className={connected ? 'online' : 'offline'}>
              {t(l, connected ? 'connected' : 'offline')}
            </span>
          </div>
          <div className="device-info">
            <div className="row">
              <div className="hardware-label">
                <button
                  onClick={() => {
                    setName(state.deviceName || '');
                    show('rename');
                  }}
                  aria-label={t(l, 'rename')}
                >
                  <span>{deviceName}</span>
                  <Pencil size={16} />
                </button>
                <small>
                  {state.model.code} · {t(l, 'firmware')} {state.firmware}
                </small>
              </div>
              {!connected && (
                <button className="primary reconnect" onClick={connection}>
                  <Bluetooth size={17} />
                  {t(l, 'connect')}
                </button>
              )}
            </div>
            <div className="seat-summary" aria-label={t(l, 'seatStatus')}>
              {seatIds(state).map((side) => {
                const seat = seatAt(state, side);
                return (
                  <button
                    key={side}
                    className="seat-report"
                    disabled={!connected}
                    onClick={() => {
                      setState((s) => ({ ...s, selection: side }));
                      navigate('home');
                    }}
                  >
                    <span className="row">
                      <b>{seatLabel(state, side)}</b>
                      <ChevronRight size={16} />
                    </span>
                    <span className="pose-summary">
                      <Posture back={seat.headAngle} leg={seat.legAngle} />
                      <span>
                        {state.model.drives.headAngle && (
                          <>
                            {t(l, 'back')} <strong>{seat.headAngle}°</strong>
                          </>
                        )}
                        <br />
                        {state.model.drives.legAngle && (
                          <>
                            {t(l, 'leg')} <strong>{seat.legAngle}°</strong>
                          </>
                        )}
                      </span>
                    </span>
                    <span className="seat-features">
                      {features
                        .filter(([key]) => state.model.features[key])
                        .map(([key, Icon]) => (
                          <span key={key} className={key} data-on={!!seat[key]} title={t(l, key)}>
                            <Icon size={15} />
                            <span className="sr-only">{t(l, key)}</span>
                            {seat[key] || '–'}
                          </span>
                        ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
        <div className="setting-groups">
          <section className="panel settings-list">
            <div className="list-row">
              <LockKeyhole size={20} />
              <span className="memory">
                <b>{t(l, 'lock')}</b>
                <small>{t(l, 'lockScope')}</small>
              </span>
              <button
                className="toggle"
                role="switch"
                aria-label={t(l, 'lock')}
                aria-checked={locked}
                disabled={!connected}
                onClick={() => setState((s) => ({ ...s, locked: !s.locked }))}
              />
            </div>
            <button
              hidden={!state.model.features.rgb}
              className="list-row"
              onClick={() => navigate('multimedia')}
            >
              <Lightbulb size={20} />
              {t(l, 'ambient')}
              <span className="row setting-value">
                {rgb.enabled ? (
                  <>
                    <i style={{ background: rgb.color }} />
                    {rgb.brightness}%
                  </>
                ) : (
                  t(l, 'off')
                )}
                <ChevronRight size={17} />
              </span>
            </button>
          </section>
          <section className="panel settings-list" aria-label={t(l, 'preferences')}>
            <button className="list-row profile-row" onClick={() => show('editProfile')}>
              <span className="avatar">
                <Portrait user={user} />
              </span>
              <span className="memory">
                <b>{user.name}</b>
                <small>{t(l, 'editProfile')}</small>
              </span>
              <Pencil size={17} />
            </button>
            <label className="list-row">
              <Globe size={20} />
              {t(l, 'language')}
              <select
                value={l}
                onChange={(e) => {
                  const language = e.target.value as AppState['language'];
                  setState((s) => ({ ...s, language }));
                }}
              >
                {Object.entries({
                  zh: '中文',
                  en: 'English',
                  de: 'Deutsch',
                  es: 'Español',
                  ja: '日本語',
                }).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </section>
          <section className="panel settings-list" aria-label={t(l, 'helpTitle')}>
            <button className="list-row ota-line" onClick={() => show('ota')}>
              <CloudDownload size={20} />
              {t(l, 'ota')}
              <span className="row setting-value">
                {state.firmware !== demoUpdate && <i />}v{state.firmware}
                <ChevronRight size={17} />
              </span>
            </button>
            {(
              [
                ['diagnostics', Stethoscope],
                ['manual', BookOpen],
              ] as const
            ).map(([key, Icon]) => (
              <button key={key} className="list-row" onClick={() => show(key)}>
                <Icon size={20} />
                {t(l, key)}
                <span className="row setting-value">
                  {key === 'diagnostics' && sample && sample.fps + ' FPS'}
                  <ChevronRight size={17} />
                </span>
              </button>
            ))}
            <div className="list-row">
              <Info size={20} />
              {t(l, 'appVersion')}
              <span className="setting-value">v{version}</span>
            </div>
          </section>
          {connected && (
            <button className="disconnect" onClick={() => show('disconnect')}>
              <BluetoothOff size={16} />
              {t(l, 'disconnect')}
            </button>
          )}
        </div>
      </div>
      {modal && (
        <Dialog language={l} title={t(l, modal)} onClose={close}>
          {modal === 'ota' && <Update state={state} setState={setState} close={close} />}
          {modal === 'editProfile' && (
            <Profile user={user} language={l} save={(next) => save({ user: next })} />
          )}
          {modal === 'rename' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save({ deviceName: name.trim() });
              }}
            >
              <input
                aria-label={t(l, 'rename')}
                autoFocus
                maxLength={24}
                value={name}
                placeholder={state.model.engine === 'native' ? t(l, 'sofa') : state.model.name}
                onChange={(e) => setName(e.target.value)}
              />
              <div className="row">
                <button type="button" className="text-btn" onClick={() => setName('')}>
                  {t(l, 'defaultName')}
                </button>
                <button className="primary">{t(l, 'save')}</button>
              </div>
            </form>
          )}
          {modal === 'disconnect' && (
            <>
              <p>{t(l, 'disconnectInfo')}</p>
              <div className="two-actions">
                <button className="secondary" onClick={close}>
                  {t(l, 'cancel')}
                </button>
                <button className="primary" onClick={connection}>
                  {t(l, 'confirmDisconnect')}
                </button>
              </div>
            </>
          )}
          {modal === 'manual' && (
            <>
              {(
                [
                  ['navHome', 'guide'],
                  ['navMedia', 'audioGuide'],
                  ['timer', 'duration'],
                  ['demo', 'about'],
                ] as const
              )
                .filter(([k]) => k !== 'navMedia' || state.model.features.audio)
                .map(([k, body], i) => (
                  <details className="manual-item" key={k} open={i === 0}>
                    <summary>{t(l, k)}</summary>
                    <p>{t(l, body)}</p>
                  </details>
                ))}
            </>
          )}
          {modal === 'diagnostics' && (
            <>
              <div className="row">
                <MonitorSmartphone size={19} />
                <b>{state.model.code}</b>
                <span className={connected ? 'online' : 'offline'}>
                  {t(l, connected ? 'connected' : 'offline')}
                </span>
              </div>
              <div className="diagnosis">
                <b>{t(l, 'dragStats')}</b>
                {sample && (
                  <p>
                    <strong>{sample.fps} FPS</strong> · {sample.seconds} s · {t(l, 'maxGap')} {sample.maxGap}{' '}
                    ms
                  </p>
                )}
                <p>{t(l, 'dragMeasure')}</p>
              </div>
              {seatIds(state).map((side) => {
                const seat = seatAt(state, side);
                return (
                  <div key={side}>
                    <b>{seatLabel(state, side)}</b>
                    <p>
                      {(
                        [
                          ['headAngle', 'back'],
                          ['legAngle', 'leg'],
                          ['neckAngle', 'neck'],
                          ['waistAngle', 'waist'],
                        ] as const
                      )
                        .filter(([k]) => state.model.drives[k])
                        .map(([k, kind]) => t(l, kind) + ' ' + seat[k] + '°')
                        .join(' · ')}
                    </p>
                    <p>
                      {features
                        .filter(([key]) => state.model.features[key])
                        .map(([key]) => t(l, key) + ' ' + seat[key])
                        .join(' · ')}
                    </p>
                  </div>
                );
              })}
              <p>{t(l, 'about')}</p>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
