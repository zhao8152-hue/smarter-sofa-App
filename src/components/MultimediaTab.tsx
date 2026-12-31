import ColorPicker from './ColorPicker';
import { memo, useEffect, useRef, useState, CSSProperties } from 'react';
import {
  ListMusic,
  Sun,
  Sparkles,
  ChevronRight,
  VolumeX,
  Plus,
  SlidersHorizontal,
  AudioLines,
  Trash2,
  BookOpen,
  Clapperboard,
  Moon,
  Palette,
  Waves,
  Wind,
  FolderOpen,
  SkipBack,
  SkipForward,
  Play,
  Pause,
  Shuffle,
  Repeat,
  Repeat1,
  Lightbulb,
  Volume2,
  Check,
} from 'lucide-react';
import { t } from '../i18n';
import { Dialog, Slider, TabProps } from './UI';

const clock = (time: number) => Math.floor(time / 60) + ':' + String(Math.floor(time % 60)).padStart(2, '0');
const modes = [
  ['solid', 'solid', Palette],
  ['breath', 'breathing', Wind],
  ['cycle', 'flow', Waves],
  ['music', 'rhythm', AudioLines],
] as const;
const bands = {
  pop: [1, 3, 2],
  jazz: [3, 1, 2],
  rock: [5, -2, 4],
  classical: [0, 0, 0],
  bass: [7, 0, -1],
  symphony: [2, 0, 3],
};
const presets = [
  ['pop', 'eqPop'],
  ['jazz', 'eqJazz'],
  ['rock', 'eqRock'],
  ['classical', 'eqClassical'],
  ['bass', 'eqBass'],
] as const;

const patterns = {
  pop: [7, 13, 21, 15, 9],
  jazz: [17, 10, 15, 9, 19],
  rock: [19, 12, 6, 14, 21],
  classical: [8, 16, 10, 16, 8],
  bass: [21, 17, 12, 8, 5],
};
const moods = [
  ['readingLight', BookOpen, '#ffe2ac', 82, 'solid', 'classical'],
  ['movieLight', Clapperboard, '#5986ff', 38, 'solid', 'bass'],
  ['duskLight', Moon, '#bf84f6', 48, 'breath', 'jazz'],
] as const;
function MultimediaTab({ state, setState, notify }: TabProps) {
  const { language: l, connected, rgb, audio } = state;
  const [modal, show] = useState<'moodScenes' | 'queue'>();
  const resume = useRef(true);
  const previousVolume = useRef(55);
  const player = useRef<HTMLAudioElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const graph = useRef<{
    ctx: AudioContext;
    filters: BiquadFilterNode[];
    meter: AnalyserNode;
    gain: GainNode;
  }>(null);
  const lamp = useRef<HTMLDivElement>(null);
  const [queue, setQueue] = useState<File[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loop, setLoop] = useState(0);
  const track = queue[index];
  const blocked = !connected || state.locked;
  const patch = (data: Partial<typeof rgb>) => setState((s) => ({ ...s, rgb: { ...s.rgb, ...data } }));
  const sound = (data: Partial<typeof audio>) => setState((s) => ({ ...s, audio: { ...s.audio, ...data } }));

  function initGraph() {
    if (!graph.current && window.AudioContext) {
      const ctx = new AudioContext();
      const source = ctx.createMediaElementSource(player.current!);
      const filters = (['lowshelf', 'peaking', 'highshelf'] as const).map((type, i) => {
        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = [180, 1200, 6000][i];
        filter.gain.value = bands[audio.preset][i];
        return filter;
      });
      const gain = ctx.createGain();
      gain.gain.value = audio.volume / 100;
      player.current!.volume = 1;
      const meter = ctx.createAnalyser();
      meter.fftSize = 256;
      source
        .connect(filters[0])
        .connect(filters[1])
        .connect(filters[2])
        .connect(gain)
        .connect(meter)
        .connect(ctx.destination);
      graph.current = { ctx, filters, meter, gain };
    }
    void graph.current?.ctx.resume().catch(() => notify(t(l, 'audioError')));
  }
  useEffect(
    () => () => {
      void graph.current?.ctx.close();
    },
    [],
  );
  useEffect(() => {
    const el = player.current!;
    if (graph.current)
      graph.current.gain.gain.setTargetAtTime(audio.volume / 100, graph.current.ctx.currentTime, 0.015);
    else el.volume = audio.volume / 100;
    graph.current?.filters.forEach((filter, i) => (filter.gain.value = bands[audio.preset][i]));
  }, [audio]);
  useEffect(() => {
    if (!track) return;
    const el = player.current!;
    const url = URL.createObjectURL(track);
    el.src = url;
    setDuration(0);
    setProgress(0);
    if (resume.current)
      void el.play().catch(() => {
        if (el.getAttribute('src') === url) setPlaying(false);
      });
    resume.current = true;
    return () => {
      el.pause();
      el.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [track]);
  useEffect(() => {
    if (
      !playing ||
      !rgb.enabled ||
      rgb.mode !== 'music' ||
      state.activeTab !== 'multimedia' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !graph.current
    )
      return;
    const meter = graph.current.meter;
    const data = new Uint8Array(meter.frequencyBinCount);
    const id = setInterval(() => {
      if (document.hidden) return;
      meter.getByteFrequencyData(data);
      const energy = (data[1] + data[2] + data[3] + data[4]) / 4;
      lamp.current?.style.setProperty('--beat', String(0.2 + energy / 320));
    }, 65);
    return () => {
      clearInterval(id);
      lamp.current?.style.removeProperty('--beat');
    };
  }, [playing, rgb.enabled, rgb.mode, state.activeTab]);
  function play() {
    if (!track) {
      picker.current?.click();
      return;
    }
    const el = player.current!;
    if (!el.paused) {
      el.pause();
      return;
    }
    initGraph();
    void el.play().catch(() => notify(t(l, 'audioError')));
  }
  function next(delta: number) {
    if (delta === 1 && loop === 2 && queue.length > 1)
      delta = 1 + Math.floor(Math.random() * (queue.length - 1));
    if (queue.length <= 1) {
      player.current!.currentTime = 0;
      void player.current!.play().catch(() => notify(t(l, 'audioError')));
    } else setIndex((i) => (i + delta + queue.length) % queue.length);
  }
  function remove(i: number) {
    if (i === index) resume.current = playing;
    if (queue.length <= 2 && loop === 2) setLoop(0);
    if (queue.length === 1) {
      setPlaying(false);
      setProgress(0);
      setDuration(0);
      setLoop(0);
      show(undefined);
    }
    setQueue((files) => files.filter((_, j) => j !== i));
    setIndex((old) => Math.max(0, Math.min(i < old ? old - 1 : old, queue.length - 2)));
  }
  const title = (file: File) => file.name.replace(/\.[^/.]+$/, '') || file.name;
  const tone = presets.find(([key]) => key === audio.preset)?.[1] ?? 'eqPop';
  return (
    <>
      <div className="headline">
        <h1>{t(l, 'navMedia')}</h1>
        <button
          className="pill"
          hidden={!state.model.features.rgb || !state.model.features.audio}
          disabled={blocked}
          onClick={() => show('moodScenes')}
        >
          <Sparkles size={17} />
          {t(l, 'moodScenes')}
        </button>
      </div>
      {blocked && (
        <button
          className="banner"
          onClick={() => setState((s) => ({ ...s, locked: false, connected: true }))}
        >
          {t(l, connected ? 'locked' : 'connect')}
          <ChevronRight size={18} />
        </button>
      )}
      <div className="columns media-layout">
        <section className="panel lighting" hidden={!state.model.features.rgb}>
          <div
            className="light-scene"
            data-lit={rgb.enabled}
            ref={lamp}
            data-mode={rgb.mode}
            style={
              { '--light': rgb.color, '--power': rgb.enabled ? rgb.brightness / 100 : 0 } as CSSProperties
            }
          >
            <div className="room-frame" aria-hidden>
              <img
                style={
                  state.model.engine === 'native'
                    ? undefined
                    : { backgroundImage: 'url(' + './room.webp' + ')', backgroundSize: 'cover' }
                }
                src={state.model.engine === 'native' ? './lounge.webp' : state.model.photo || './room.webp'}
                alt=""
              />
              <div className="room-wash">
                <div className="floor-led" />
              </div>
            </div>
            <div className="row lamp-title">
              <h2>
                <Lightbulb size={19} />
                {t(l, 'ambient')}
              </h2>
              <button
                role="switch"
                className="toggle"
                aria-label={t(l, 'ambient')}
                aria-checked={rgb.enabled}
                disabled={blocked}
                onClick={() => patch({ enabled: !rgb.enabled })}
              />
            </div>
          </div>
          <div className="lamp-tools">
            <div className="light-modes">
              {modes
                .filter(([mode]) => mode !== 'music' || state.model.features.audio)
                .map(([mode, key, Icon]) => (
                  <button
                    key={key}
                    disabled={blocked || !rgb.enabled}
                    aria-pressed={rgb.mode === mode}
                    onClick={() => patch({ mode })}
                  >
                    <Icon size={20} />
                    {t(l, key)}
                  </button>
                ))}
            </div>
            {rgb.mode === 'music' && rgb.enabled && (
              <button
                className="beat-hint"
                onClick={() => {
                  if (!track) picker.current?.click();
                  else if (!playing) play();
                  else show('queue');
                }}
              >
                <AudioLines size={17} />
                {t(l, playing ? 'beatOn' : 'waitingBeat')}
                <ChevronRight size={16} />
              </button>
            )}
            <ColorPicker
              color={rgb.color}
              change={(color) => patch({ color })}
              disabled={blocked || !rgb.enabled}
              language={l}
            />
            <div className="brightness">
              <div className="row">
                <b>
                  <Sun size={18} />
                  {t(l, 'brightness')}
                </b>
                <span>{rgb.enabled ? rgb.brightness + '%' : t(l, 'off')}</span>
              </div>
              <Slider
                label={t(l, 'brightness')}
                unit="%"
                values={[rgb.brightness]}
                disabled={blocked || !rgb.enabled}
                onSet={(brightness) => patch({ brightness })}
              />
            </div>
          </div>
        </section>
        <section className="panel audio-panel" hidden={!state.model.features.audio}>
          <input
            type="file"
            hidden
            ref={picker}
            accept="audio/*"
            multiple
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              e.target.value = '';
              if (!files.length) return;
              if (!track) {
                initGraph();
                setIndex(0);
                resume.current = true;
              }
              setQueue((q) => [...q, ...files]);
            }}
          />
          <audio
            ref={player}
            loop={loop === 1}
            onTimeUpdate={(e) => setProgress(e.currentTarget.currentTime)}
            onDurationChange={(e) =>
              setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)
            }
            onPlaying={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={(e) => {
              if (e.currentTarget.hasAttribute('src')) {
                setPlaying(false);
                notify(t(l, 'audioError'));
              }
            }}
            onEnded={() => next(1)}
          />
          <div className="row sound-head">
            <h2>
              <AudioLines size={20} />
              {t(l, playing ? 'nowPlaying' : 'localAudio')}
            </h2>
            {track && (
              <button className="text-btn" onClick={() => show('queue')}>
                <ListMusic size={18} />
                {t(l, 'queue')} · {queue.length}
              </button>
            )}
          </div>
          <div className={'sleeve-area' + (track ? ' loaded' : '')}>
            <div className="album" aria-hidden>
              <div className={'record' + (playing && state.activeTab === 'multimedia' ? ' spinning' : '')} />
              <svg viewBox="0 0 120 120" fill="none">
                <defs>
                  <linearGradient id="dawn" x2="0" y2="1">
                    <stop stopColor="#884229" />
                    <stop offset=".6" stopColor="#ffa96a" />
                    <stop offset="1" stopColor="#ffe5ba" />
                  </linearGradient>
                </defs>
                <path fill="url(#dawn)" d="M0 0H120V120H0Z" />
                <circle cx="74" cy="42" r="21" fill="#ffe3b0" />
                <path fill="#c5693e" d="M0 51Q25 45 45 60 T97 54 L120 41 V120 H0Z" />
                <path fill="#95452c" d="M0 86Q30 61 65 67T120 58V120H0Z" />
                <path fill="#562721" d="M0 68Q21 70 48 85T120 78V120H0Z" />
                <path fill="#321e20" d="M0 106C50 119 88 76 120 85V120H0Z" />
                {Array.from({ length: 10 }, (_, i) => (
                  <path
                    key={i}
                    d="M-2 78C38 72 69 133 127 87"
                    transform={'translate(0 ' + i * 2.2 + ')'}
                    stroke="#e6aa77"
                    strokeOpacity=".44"
                    strokeWidth=".55"
                  />
                ))}
              </svg>
            </div>
            <div className="track-info">
              {track ? (
                <>
                  <b title={track.name}>{title(track)}</b>
                  <small>
                    {index + 1} / {queue.length} · {t(l, tone)}
                  </small>
                </>
              ) : (
                <>
                  <button className="primary import-song" onClick={() => picker.current?.click()}>
                    <FolderOpen size={18} />
                    {t(l, 'files')}
                  </button>
                  <small>{t(l, 'source')}</small>
                </>
              )}
            </div>
          </div>
          {track && (
            <>
              <div className="row timeline">
                <small>{clock(progress)}</small>
                <input
                  type="range"
                  className="seek"
                  style={{ '--fill': (duration ? (progress / duration) * 100 : 0) + '%' } as CSSProperties}
                  aria-label={t(l, 'nowPlaying')}
                  min={0}
                  max={duration || 1}
                  step=".1"
                  value={progress}
                  disabled={!duration}
                  onChange={(e) => {
                    player.current!.currentTime = e.target.valueAsNumber;
                    setProgress(e.target.valueAsNumber);
                  }}
                />
                <small>{clock(duration)}</small>
              </div>
              <div className="transport">
                <button
                  disabled={queue.length < 2}
                  aria-pressed={loop === 2}
                  aria-label={t(l, 'shuffle')}
                  onClick={() => setLoop(loop === 2 ? 0 : 2)}
                >
                  <Shuffle size={18} />
                </button>
                <button aria-label={t(l, 'previous')} onClick={() => next(-1)}>
                  <SkipBack size={21} fill="currentColor" />
                </button>
                <button className="primary" aria-label={t(l, 'play')} aria-pressed={playing} onClick={play}>
                  {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
                </button>
                <button aria-label={t(l, 'next')} onClick={() => next(1)}>
                  <SkipForward size={21} fill="currentColor" />
                </button>
                <button
                  aria-pressed={loop === 1}
                  aria-label={t(l, 'repeatOne')}
                  onClick={() => setLoop(loop === 1 ? 0 : 1)}
                >
                  {loop === 1 ? <Repeat1 size={18} /> : <Repeat size={18} />}
                </button>
              </div>
            </>
          )}
          <div className="mix-controls">
            <div className="row volume-row">
              <button
                aria-label={t(l, audio.volume ? 'mute' : 'unmute')}
                onClick={() => {
                  if (audio.volume) previousVolume.current = audio.volume;
                  sound({ volume: audio.volume ? 0 : previousVolume.current });
                }}
              >
                {audio.volume ? <Volume2 size={20} /> : <VolumeX size={20} />}
              </button>
              <input
                type="range"
                className="seek"
                min={0}
                max={100}
                style={{ '--fill': audio.volume + '%' } as CSSProperties}
                aria-label={t(l, 'volume')}
                value={audio.volume}
                onChange={(e) => {
                  if (audio.volume) previousVolume.current = audio.volume;
                  sound({ volume: e.target.valueAsNumber });
                }}
              />
              <span>{audio.volume}%</span>
            </div>
            <b>
              <SlidersHorizontal size={17} />
              {t(l, 'eq')}
            </b>
            <div className="tone-list">
              {presets.map(([preset, key]) => (
                <button key={preset} aria-pressed={audio.preset === preset} onClick={() => sound({ preset })}>
                  <span aria-hidden>
                    {patterns[preset].map((h, i) => (
                      <i key={i} style={{ height: h }} />
                    ))}
                  </span>
                  {t(l, key)}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
      {modal && state.activeTab === 'multimedia' && (
        <Dialog language={l} onClose={() => show(undefined)} title={t(l, modal)}>
          {modal === 'moodScenes' ? (
            <>
              <p>{t(l, 'moodTip')}</p>
              {moods.map(([key, Icon, color, brightness, mode, preset]) => (
                <button
                  key={key}
                  className="mood-choice"
                  disabled={blocked}
                  onClick={() => {
                    setState((s) => ({
                      ...s,
                      rgb: { enabled: true, color, brightness, mode },
                      audio: { ...s.audio, preset },
                    }));
                    show(undefined);
                  }}
                >
                  <span style={{ background: color }}>
                    <Icon size={24} />
                  </span>
                  <span>
                    <b>{t(l, key)}</b>
                    <small>
                      {t(l, modes.find((m) => m[0] === mode)![1])} · {brightness}% ·{' '}
                      {t(l, presets.find((v) => v[0] === preset)![1])}
                    </small>
                  </span>
                  {rgb.enabled &&
                  rgb.color === color &&
                  rgb.brightness === brightness &&
                  rgb.mode === mode &&
                  audio.preset === preset ? (
                    <Check size={18} />
                  ) : (
                    <ChevronRight size={18} />
                  )}
                </button>
              ))}
            </>
          ) : (
            <>
              <div className="playlist">
                {queue.map((file, i) => (
                  <div className="row" key={i}>
                    <button
                      aria-current={i === index ? 'true' : undefined}
                      onClick={() => {
                        if (i === index) {
                          if (!playing) play();
                        } else {
                          resume.current = true;
                          setIndex(i);
                        }
                        show(undefined);
                      }}
                    >
                      {i === index ? <AudioLines size={17} /> : <small>{i + 1}</small>}
                      <span>{title(file)}</span>
                    </button>
                    <button aria-label={t(l, 'remove') + ' ' + file.name} onClick={() => remove(i)}>
                      <Trash2 size={17} />
                    </button>
                  </div>
                ))}
              </div>
              <button className="secondary" onClick={() => picker.current?.click()}>
                <Plus size={19} />
                {t(l, 'addAudio')}
              </button>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}

// Keep playback alive without rebuilding the hidden player during seat gestures.
export default memo(
  MultimediaTab,
  (prev, next) =>
    prev.state.activeTab !== 'multimedia' &&
    next.state.activeTab !== 'multimedia' &&
    prev.state.audio === next.state.audio &&
    prev.state.rgb === next.state.rgb &&
    prev.state.language === next.state.language,
);
