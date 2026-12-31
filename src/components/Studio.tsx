import { StudioView, navigate } from '../studio/navigation';
import { useCalibration, marks, type Mark, type Marker, type Diagram } from '../studio/Calibration';
import { StudioMark, ViewControls, Ground, Selection, PartSymbol } from '../studio/Viewport';
import { Dialog } from './UI';
import {
  Grid2X2,
  Maximize2,
  Minimize2,
  View,
  Keyboard,
  Link2,
  Minus,
  FolderOpen,
  Save,
  Info,
  Orbit,
} from 'lucide-react';
import { countFaces } from '../studio/paint';
import { Brush, type PaintState } from '../studio/paint';
import { useSplit } from '../studio/SplitPanel';
import { Scissors } from 'lucide-react';
import { useReduction } from '../studio/Reduction';
import { Triangle as MeshIcon } from 'lucide-react';
import { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import * as T from 'three';
import {
  Upload,
  Download,
  FileJson,
  RotateCcw,
  Move,
  Play,
  Pause,
  AlertCircle,
  SlidersHorizontal,
  Layers3,
  Focus,
} from 'lucide-react';
import { sample, sampleUrl } from '../studio/catalog';
import { ReliefBrush, useRelief } from '../studio/reliefBrush';
import { CushionControls } from '../studio/CushionControls';
import { fromSeatFront } from '../studio/mechanics';
import { loadRig, newProduct, problem, profile, type Rig } from '../studio/binding';
import { motors } from '../models';
import type { Binding, Joint, ModelConfig, Motor, Point } from '../types';
import { createState, preset, range, seatList } from '../control';
import { keys, point, vector, driveDefault, fraction, type Role } from '../lib/rig';
import { Lights, matchCushions, defaultYaw } from './RigView';
import ComfortEffects from './ComfortEffects';
import type { Projection } from '../lib/comfortEffects';
import { ErrorBoundary } from './ErrorBoundary';
import './studio.css';

const tabs = [
  ['部件绑定', Layers3],
  ['运动校准', Focus],
  ['功能配置', SlidersHorizontal],
  ['模型减面', MeshIcon],
  ['模型拆面', Scissors],
] as const;
const features = { ventilation: '通风', heating: '加热', massage: '按摩' };
const pos = (m: ModelConfig, index: number, role: Role) =>
  role === 'arm' || role === 'seat' ? m.seats[index][role] : m.seats[index].joints[role]?.node;
type Surface = {
  tag: React.RefObject<HTMLDivElement>;
  grid: boolean;
  paint?: PaintState;
  reliefTool?: ReturnType<typeof useRelief>['tool'];
  wire: boolean;
  m: ModelConfig;
  rig: Rig;
  view: StudioView;
  index: number;
  role: Role;
  motor: Motor;
  coupled: boolean;
  u: number;
  marker?: Marker;
  diagram?: Diagram;
  capture: React.RefObject<ReturnType<typeof useCalibration>['capture']>;
  pick?: (id: string) => void;
  pickSource?: (mesh: number) => void;
  projection: Projection;
  pin: React.RefObject<HTMLButtonElement>;
  drag: React.RefObject<(x: number, y: number) => Point>;
};
function Preview({
  tag,
  grid,
  paint,
  reliefTool,
  wire,
  m,
  rig,
  view,
  index,
  role,
  motor,
  u,
  coupled,
  marker,
  capture,
  diagram,
  pick,
  pickSource,
  projection,
  pin,
  drag,
}: Surface) {
  const { invalidate, camera, size, gl } = useThree();
  const tap = useRef<(e: PointerEvent) => void>(null);
  useLayoutEffect(() => {
    const sync = () => {
      view.apply(camera as T.PerspectiveCamera, size.width, size.height);
      invalidate();
    };
    sync();
    return view.subscribe(sync);
  }, [camera, view, size.width, size.height, invalidate]);
  useLayoutEffect(() => navigate(gl.domElement, view, (e) => tap.current?.(e)), [gl, view, rig]);
  // Resolve hits against the active rig after imports, undo and repeated splits.
  useLayoutEffect(() => {
    const canvas = gl.domElement,
      ray = new T.Raycaster();
    const surfaces = [...rig.surfaces.keys()];
    function hit(e: PointerEvent) {
      if ((!capture.current && !pick && !pickSource) || e.button !== 0 || !e.isPrimary) return;
      const rect = canvas.getBoundingClientRect();
      ray.setFromCamera(
        new T.Vector2(
          (2 * (e.clientX - rect.left)) / rect.width - 1,
          1 - (2 * (e.clientY - rect.top)) / rect.height,
        ),
        camera,
      );
      const hit = ray.intersectObjects(surfaces, false).find((hit) => {
        for (let obj = hit.object; obj; obj = obj.parent) if (!obj.visible) return false;
        return true;
      });
      if (capture.current) return capture.current(hit, camera, rect.width, rect.height);
      const mesh = hit?.object as T.Mesh | undefined;
      if (!mesh) return;
      const key = rig.surfaces.get(mesh);
      if (pickSource && key) {
        pickSource(Number(key.split(':')[0]));
        return;
      }
      const id = rig.idOf(mesh);
      if (id) pick?.(id);
    }
    tap.current = hit;
    return () => {
      tap.current = null;
    };
  }, [camera, gl, rig, pickSource, pick, capture]);

  useLayoutEffect(() => {
    invalidate();
  });
  useFrame(() => {
    const poses = m.seats.map(() => preset(m, 'welcome'));
    const [min, max] = range(m, motor);
    if (m.drives[motor])
      poses[index][motor] = min + (max - min) * fraction(m.drives[motor], u, m.seats[index].joints[motor]);
    if (coupled && (motor === 'headAngle' || motor === 'legAngle')) {
      const other = motor === 'headAngle' ? 'legAngle' : 'headAngle';
      const drive = m.drives[other];
      const [from, to] = range(m, other);
      if (drive) poses[index][other] = from + (to - from) * fraction(drive, u, m.seats[index].joints[other]);
    }
    rig.pose(m, poses, 0, rig.sculptPreview);
    projection.zones = m.seats.map((b) => rig.zones(camera, b));
    projection.refresh?.();
    if (!marker || !pin.current) return;
    const { point: p, node } = marker;
    const mat = rig.matrix(node);
    const world = rig.surfacePoint(node, vector(marker.display ?? p)).applyMatrix4(mat),
      v = world.clone().project(camera);
    const x = ((1 + v.x) * size.width) / 2,
      y = ((1 - v.y) * size.height) / 2;
    diagram?.(camera, size.width, size.height, mat, world);
    pin.current.style.left = x + 'px';
    pin.current.style.top = y + 'px';
    const plane = new T.Plane().setFromNormalAndCoplanarPoint(
      camera.getWorldDirection(new T.Vector3()),
      world,
    );
    const inv = mat.invert();
    drag.current = (x, y) => {
      const rect = gl.domElement.getBoundingClientRect();
      const ray = new T.Raycaster();
      ray.setFromCamera(
        new T.Vector2((2 * (x - rect.left)) / rect.width - 1, 1 - (2 * (y - rect.top)) / rect.height),
        camera,
      );
      const hit = ray.ray.intersectPlane(plane, new T.Vector3());
      return hit ? point(hit.applyMatrix4(inv)) : p;
    };
  }, -1);
  return (
    <>
      <Lights rig={rig} />
      <Brush rig={rig} paint={paint} wire={wire} />
      {reliefTool && <ReliefBrush rig={rig} tool={reliefTool} />}
      <Ground rig={rig} grid={grid} />
      <Selection object={pick ? rig.nodes.get(pos(m, index, role)) : undefined} tag={tag} />
      <primitive object={rig.root} dispose={null} />
    </>
  );
}
function Numeric({
  label,
  n,
  change,
  step = 1,
  min = -1e6,
  max = 1e6,
}: {
  label: string;
  n: number;
  change: (n: number) => void;
  step?: number;
  min?: number;
  max?: number;
}) {
  const [raw, set] = useState<string>();
  return (
    <label>
      {label}
      <input
        aria-label={label}
        type="number"
        step={step}
        min={min}
        max={max}
        value={raw ?? n}
        onChange={(e) => {
          set(e.target.value);
          const v = e.target.valueAsNumber;
          if (Number.isFinite(v) && v >= min && v <= max) change(v);
        }}
        onBlur={() => set(undefined)}
      />
    </label>
  );
}
function XYZ({ p, set }: { p: Point; set: (p: Point) => void }) {
  return (
    <div className="st-fields">
      {p.map((value, i) => (
        <Numeric
          label={'XYZ'[i]}
          key={i}
          step={0.001}
          n={value}
          change={(n) => {
            const copy = [...p] as Point;
            copy[i] = n;
            set(copy);
          }}
        />
      ))}
    </div>
  );
}
function download(m: ModelConfig) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(profile(m), null, 2)], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = m.code + '.config.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
export default function Studio({
  initial,
  openLibrary,
  onApply,
}: {
  initial: ModelConfig;
  openLibrary: () => void;
  onApply: (m: ModelConfig) => Promise<void>;
}) {
  const [grid, toggleGrid] = useState(true),
    [focusView, expand] = useState(false),
    [help, explain] = useState(false);
  const panel = useRef<HTMLDivElement>(null),
    tag = useRef<HTMLDivElement>(null),
    playButton = useRef<HTMLButtonElement>(null);
  const [m, set] = useState(initial),
    [rig, load] = useState<Rig>();
  const [index, select] = useState(0),
    [tab, page] = useState(0),
    [role, part] = useState<Role>('headAngle'),
    [motor, focus] = useState<Motor>(initial.drives.headAngle ? 'headAngle' : 'legAngle');
  const [mark, place] = useState<Mark>('pivot'),
    [coupled, pair] = useState(false),
    [orbitOnly, setOrbitOnly] = useState(false),
    [u, seek] = useState(0),
    [playing, play] = useState(false);
  const view = useMemo(() => new StudioView(defaultYaw), []);
  const turn = view.turn;
  const [message, say] = useState(''),
    [busy, wait] = useState(true),
    [fx, effect] = useState<keyof typeof features>('ventilation');
  const pin = useRef<HTMLButtonElement>(null),
    drag = useRef<(x: number, y: number) => Point>(null);
  const projection = useMemo<Projection>(() => ({ zones: [] }), []);
  const epoch = useRef(0);
  const [backup, keep] = useState<Pick<ModelConfig, 'bytes' | 'name' | 'id'>>();
  const reduced = useReduction(
    rig,
    m,
    tab === 3,
    async (blob) => {
      stop();
      if (!(await read(blob))) return;
      if (!backup) keep({ bytes: m.bytes, name: m.name, id: m.id });
      patch({
        bytes: blob,
        id: sample.id,
        name: (backup?.name ?? m.name).slice(0, 27) + ' · 轻量',
        photo: undefined,
        zones: undefined,
      });
      say('已应用减面。保存型号会生成新款，当前可恢复原模型。');
    },
    backup
      ? async () => {
          stop();
          if (!(await read(backup.bytes))) return;
          patch({ ...backup, photo: undefined, zones: undefined });
          keep(undefined);
          say('已恢复原模型');
        }
      : undefined,
  );
  const split = useSplit(
    rig,
    m,
    tab === 4,
    index,
    async (next, newNode, bindingRole) => {
      stop();
      const r = await read(next.bytes);
      if (!r) return false;
      keep(undefined);
      if (newNode && bindingRole) {
        next.seats = next.seats.map((seat, i) => (i === index ? r.bind(seat, bindingRole, newNode) : seat));
        part(bindingRole);
        if (bindingRole !== 'seat' && bindingRole !== 'arm' && next.drives[bindingRole]) focus(bindingRole);
      }
      set(next);
      say('');
      return true;
    },
    () => changeTab(0),
  );
  const paint = tab === 4 ? split.paint : reduced.brush;
  const frozen = busy || reduced.running || split.running;
  const pending = reduced.preview && tab === 3;

  const b = m.seats[index],
    d = m.drives[motor],
    joint = b.joints[motor],
    limits = range(m, motor);
  const error = rig ? problem(m, rig) : '等待模型加载';
  const active = tab === 1 ? motor : role;
  const node = pos(m, index, active);
  const patch = (v: Partial<ModelConfig>) => {
    say('');
    set((old) => ({ ...old, ...v }));
  };
  const bind = (v: Binding) => patch({ seats: m.seats.map((s, i) => (i === index ? v : s)) });
  const changeJoint = (v: Partial<Joint>) =>
    bind({ ...b, joints: { ...b.joints, [motor]: { ...joint, ...v } } });
  const changeDrive = (v: Partial<typeof d>) => {
    stop();
    patch({ drives: { ...m.drives, [motor]: { ...d, ...v } } });
  };
  const changeRange = (pair: [number, number]) =>
    patch({ seatConfig: { ...m.seatConfig, [motor + 'Range']: pair } });
  function stop() {
    play(false);
    seek(0);
  }
  function reset(next: ModelConfig) {
    set(next);
    pair(false);
    select(0);
    setOrbitOnly(false);
    page(0);
    part('headAngle');
    focus(next.drives.headAngle ? 'headAngle' : 'legAngle');
    place('pivot');
    turn(defaultYaw);
    stop();
    say('');
  }
  async function read(bytes?: Blob, name?: string) {
    const token = ++epoch.current;
    try {
      wait(true);
      const r = await loadRig(
        bytes ? await bytes.arrayBuffer() : await fetch(sampleUrl).then((r) => r.arrayBuffer()),
      );
      if (!bytes) matchCushions(r);
      if (epoch.current !== token) {
        r.dispose();
        return;
      }
      load(r);
      if (name) {
        keep(undefined);
        reset(newProduct(r, name, bytes));
      }
      return r;
    } catch (e) {
      if (epoch.current === token) say('模型读取失败，请使用包含贴图的 GLB 2.0。' + (e as Error).message);
    } finally {
      if (epoch.current === token) wait(false);
    }
  }
  useEffect(() => {
    read(initial.bytes).then((r) => {
      const demo = new URLSearchParams(location.search).get('demo');
      if (!r || initial !== sample || !['front', 'cushion', 'relief', 'smooth'].includes(demo)) return;
      pair(demo === 'cushion');
      const preview = structuredClone(initial);
      for (const b of preview.seats.slice(0, demo === 'cushion' ? 2 : 1)) {
        const leg = b.joints.legAngle;
        b.joints.legAngle = fromSeatFront(leg, r.bounds(b.seat), r.bounds(leg.node));
      }
      set(preview);
      page(1);
      focus('legAngle');
      if (demo === 'smooth') turn(-0.46, 0.71);
      else if (demo === 'relief') turn(-0.67, 0.54);
      else if (demo === 'cushion') turn(-0.65, 0.395);
      else turn(-0.48);
      seek(demo === 'smooth' ? 0 : demo === 'relief' ? 1 : 0.5);
    });
    return () => {
      epoch.current++;
    };
  }, []);
  useEffect(() => () => rig?.dispose(), [rig]);
  useEffect(() => {
    if (!playing || !d) return;
    let last = performance.now(),
      id = 0,
      v = u;
    function frame(now: number) {
      v = Math.min(1, v + ((now - last) * 0.001 * d.speed) / d.stroke);
      last = now;
      seek(v);
      if (v < 1) id = requestAnimationFrame(frame);
      else play(false);
    }
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [playing, d]);
  async function file(f: File, glb: boolean) {
    try {
      if (glb) {
        await read(new Blob([f], { type: 'model/gltf-binary' }), f.name.replace(/\.glb$/i, ''));
        return;
      }
      const config = JSON.parse(await f.text());
      const next = { ...config, id: m.id, bytes: m.bytes, photo: undefined, zones: undefined };
      const issue = problem(next, rig);
      if (issue) throw Error(issue);
      reset(next);
      say('已载入配置，保存前请预览各座位动作');
    } catch (e) {
      say('无法导入。' + (e as Error).message);
    }
  }
  async function save() {
    if (error || busy) return;
    wait(true);
    const id = m.id === sample.id ? 'custom-' + Date.now() : m.id;
    const product = { ...profile(m), id, bytes: m.bytes };
    if (!m.bytes && m.name === sample.name && m.id === sample.id) product.name += ' · 01';
    try {
      await onApply(product);
      set(product);
    } finally {
      wait(false);
    }
  }
  const relief = useRelief(
    b,
    bind,
    rig,
    tab === 1 && !!b.seat && !!joint && (motor === 'headAngle' || motor === 'legAngle'),
    (sculpt) => {
      play(false);
      setOrbitOnly(false);
      place('pivot');
      if (!sculpt && !u) seek(0.9);
    },
    initial === sample && new URLSearchParams(location.search).get('demo') === 'smooth',
  );
  // Comparison affects only the viewport, never the saved/exported profile.
  const shown = useMemo(() => {
    if (!relief.compare) return m;
    const original = relief.sculpt
      ? { ...b, shape: undefined }
      : { ...b, motion: b.motion && { ...b.motion, relief: undefined } };
    return { ...m, seats: m.seats.map((seat, i) => (i === index ? original : seat)) };
  }, [m, index, b, relief.compare, relief.sculpt]);
  const cal = useCalibration({
    m,
    rig,
    index,
    motor,
    mark,
    u,
    active: tab === 1 && !focusView && !relief.tool,
    stop,
    place,
    change: changeJoint,
    patch,
    seek: (value) => {
      pair(false);
      seek(value);
    },
    side: () => turn(-Math.PI / 2),
    say,
  });
  const { marker, move } = cal;
  // A tap on the model can arrive before R3F has committed the new tool.
  const capture = useRef(cal.capture);
  useLayoutEffect(() => {
    capture.current = cal.capture;
  }, [cal.capture]);
  const test = useMemo(() => {
    const state = createState(m);
    seatList(state).forEach((seat, i) => {
      seat.ventilation = seat.heating = seat.massage = 0;
      if (i === index) seat[fx] = m.features[fx];
    });
    return state;
  }, [m, index, fx]);
  const angle = d ? limits[0] + fraction(d, u, joint) * (limits[1] - limits[0]) : 0;
  const showFx = tab === 2 || (tab === 1 && cal.fx);
  function pick(id: string) {
    if (pos(m, index, role) !== id) bind(rig.bind(b, role, id));
  }
  const parent = rig?.ids.get(rig.nodes.get(node)?.parent);
  const total = useMemo(() => (reduced.visible ? countFaces(reduced.visible) : 0), [reduced.visible]);
  const bound = (Object.keys(keys) as Role[]).filter((k) => pos(m, index, k)).length;
  const editing = !focusView && (!!paint || !!relief.tool);
  useLayoutEffect(() => {
    view.orbitOnly = editing && orbitOnly;
  }, [view, editing, orbitOnly]);
  function changeTab(i: number) {
    if (frozen || (pending && i !== 3)) return;
    stop();
    pair(false);
    place('pivot');
    setOrbitOnly(false);
    page(i);
  }
  useLayoutEffect(() => {
    panel.current?.scrollTo(0, 0);
  }, [tab]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.repeat ||
        document.querySelector('dialog[open]') ||
        (e.target as Element)?.closest('input,select,textarea,[contenteditable]')
      )
        return;
      if (e.key === 'Escape') {
        relief.close();
        setOrbitOnly(false);
        expand(false);
        return;
      }
      if (e.key === ' ' && !(e.target as Element)?.closest('button')) {
        e.preventDefault();
        playButton.current?.click();
      }
      if (e.key === '0') turn(defaultYaw);
      if (e.key.toLowerCase() === 'g') toggleGrid((v) => !v);
      if (e.key.toLowerCase() === 'f') expand((v) => !v);
      if (/^[1-5]$/.test(e.key) && !focusView) changeTab(+e.key - 1);
      if (e.key === '?') explain(true);
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const tools = (
    <div className="st-tabs" aria-label="工作工具">
      {tabs.map(([text, Icon], i) => (
        <button
          key={text}
          title={text + '  ' + (i + 1)}
          disabled={frozen || (pending && i !== 3)}
          aria-pressed={tab === i}
          onClick={() => changeTab(i)}
        >
          <Icon size={21} />
          {text}
        </button>
      ))}
      <button
        className="st-help"
        onClick={() => explain(true)}
        title="使用说明与快捷键"
        aria-label="使用说明"
      >
        <Keyboard size={20} />
        快捷键
      </button>
    </div>
  );
  return (
    <div className="studio" data-focus={focusView}>
      <div className="st-nav">
        <h1>
          <StudioMark />
          Sofa Studio
        </h1>
        <button
          disabled={frozen}
          className="st-library"
          onClick={() => {
            stop();
            openLibrary();
          }}
        >
          <FolderOpen size={16} />
          型号库
        </button>
        <div className="st-tools">
          {[true, false].map((glb) => (
            <label key={String(glb)}>
              {glb ? <Upload size={16} /> : <FileJson size={16} />}
              <span>导入 </span>
              {glb ? 'GLB' : 'JSON'}
              <input
                aria-label={glb ? '导入 GLB' : '导入 JSON'}
                type="file"
                disabled={frozen || pending || (!glb && !rig)}
                accept={glb ? '.glb' : '.json'}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) file(f, glb);
                }}
              />
            </label>
          ))}
          <button
            title="导出 JSON 配置"
            aria-label="导出 JSON"
            disabled={!!error || busy}
            onClick={() => download(m)}
          >
            <Download size={16} />
            <span>导出配置</span>
          </button>
          <button
            className="st-save"
            disabled={!!error || frozen || reduced.preview}
            title={reduced.preview ? '请先应用减面或返回调整' : undefined}
            onClick={save}
          >
            <Save size={15} />
            保存型号
          </button>
        </div>
      </div>
      <div className="st-grid">
        {tools}
        <div className="st-visual">
          <div className="st-view">
            <div className="st-caption">
              <b>{m.name || '未命名型号'}</b>
              <small>
                {m.code}
                <i />
                {m.seats.length} 座<i />
                {pending ? (reduced.after ? '减面预览' : '原模型') : m.bytes ? '本地模型' : '内置样板'}
              </small>
            </div>
            <div className="st-view-tools">
              {editing && (
                <button
                  aria-label="仅调整视角"
                  title="仅调整视角 · 暂停笔刷和框选"
                  aria-pressed={orbitOnly}
                  onClick={() => setOrbitOnly((v) => !v)}
                >
                  <Orbit size={17} />
                </button>
              )}
              <button
                aria-label="显示网格"
                title="显示地面网格  G"
                aria-pressed={grid}
                onClick={() => toggleGrid((x) => !x)}
              >
                <Grid2X2 size={17} />
              </button>
              <button aria-label="还原视角" title="还原视角  0" onClick={() => turn(defaultYaw)}>
                <View size={19} />
              </button>
              <button
                aria-label={focusView ? '退出专注' : '专注预览'}
                title="专注预览  F"
                onClick={() => expand((v) => !v)}
              >
                {focusView ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
              </button>
            </div>
            <div
              className="st-canvas"
              data-paint={editing}
              data-orbit={editing && orbitOnly}
              data-picking={!!(cal.picking || split.pickSource)}
            >
              {rig && (
                <ErrorBoundary>
                  <Canvas
                    flat
                    frameloop="demand"
                    dpr={[1, 1.5]}
                    gl={{ antialias: true, alpha: true }}
                    camera={{ position: [0, 1.65, 9], fov: 12.42, near: 0.1, far: 30 }}
                    onCreated={({ camera }) => camera.lookAt(0, 0.522, 0)}
                  >
                    <Preview
                      tag={tag}
                      capture={capture}
                      reliefTool={focusView || relief.compare ? undefined : relief.tool}
                      diagram={cal.diagram}
                      grid={grid}
                      coupled={coupled && tab === 1}
                      m={shown}
                      {...{ index, view, motor, u, marker, drag, pin, projection }}
                      rig={reduced.visible}
                      wire={tab === 4 ? split.wire : reduced.wire}
                      pickSource={focusView ? undefined : split.pickSource}
                      paint={focusView ? undefined : paint}
                      role={active}
                      pick={tab === 0 && !focusView ? pick : undefined}
                    />
                  </Canvas>
                </ErrorBoundary>
              )}
              {tab === 0 && !focusView && node && rig && (
                <div className="st-tag" aria-hidden="true" ref={tag}>
                  <i />
                  <span>{keys[role]}</span>
                </div>
              )}
              {showFx && rig && <ComfortEffects state={test} projection={projection} />}
              {cal.overlayView}
              {!focusView && marker && (
                <button
                  ref={pin}
                  style={
                    cal.picking || (u > 0 && (joint?.mechanism || joint?.front))
                      ? { pointerEvents: 'none', opacity: 0 }
                      : undefined
                  }
                  className={'st-pin ' + mark}
                  aria-label={'拖动' + marks[mark]}
                  onPointerDown={(e) => {
                    if (!e.isPrimary || e.button !== 0) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    stop();
                  }}
                  onPointerMove={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId) && drag.current)
                      move(drag.current(e.clientX, e.clientY));
                  }}
                >
                  <Move size={15} />
                </button>
              )}
            </div>
            {busy && <div className="st-busy">正在处理模型…</div>}
            <ViewControls view={view} editing={editing} orbitOnly={orbitOnly} />
            <div className="st-geometry">
              <MeshIcon size={12} />
              {total.toLocaleString('en-US')} <span>面</span>
            </div>
          </div>
          <div className="st-motion">
            <button
              ref={playButton}
              title="播放 / 暂停"
              aria-label={playing ? '暂停' : '播放行程'}
              disabled={!joint || !d || !!error}
              onClick={() => {
                if (u === 1) seek(0);
                play(!playing);
              }}
            >
              {playing ? <Pause size={18} /> : <Play size={18} />}
            </button>
            <select
              aria-label="预览部件"
              value={motor}
              onChange={(e) => {
                place('pivot');
                focus(e.target.value as Motor);
                stop();
              }}
            >
              {motors
                .filter((k) => m.drives[k])
                .map((k) => (
                  <option value={k} key={k}>
                    {keys[k]}
                  </option>
                ))}
            </select>
            <div className="st-track" style={{ '--stroke': u * 100 + '%' } as React.CSSProperties}>
              <div aria-hidden="true">
                <span>0</span>
                <span>25</span>
                <span>50</span>
                <span>75</span>
                <span>100%</span>
              </div>
              <input
                aria-label="预览行程"
                type="range"
                min={0}
                max={1}
                step={0.001}
                disabled={!joint || !d || !!error}
                value={u}
                onChange={(e) => {
                  play(false);
                  seek(+e.target.value);
                }}
              />
            </div>
            <b>
              {Math.round(cal.sample ? Math.abs(cal.sample.angle) : angle)}°{' '}
              <small>{Math.round(u * (d?.stroke || 0))} mm</small>
            </b>
            <button aria-label="复位" title="行程复位" onClick={stop}>
              <RotateCcw size={16} />
            </button>
          </div>
        </div>
        <div className="st-card" ref={panel}>
          <div className="st-heading">
            <h2>{tabs[tab][0]}</h2>
            <button onClick={() => explain(true)} aria-label="工具说明" title="工具说明">
              <Info size={16} />
            </button>
          </div>
          {(message || (error && tab !== 4)) && (
            <div className="st-notice" role="status">
              <AlertCircle size={16} />
              {message || error}
            </div>
          )}
          {tab === 0 && rig && error && (
            <button className="cut-shortcut" onClick={() => changeTab(4)}>
              <Scissors size={15} />
              整体模型？先拆成独立部件
            </button>
          )}
          {tab === 4 ? (
            <fieldset disabled={busy || split.running}>
              {m.seats.length > 1 && (
                <div className="st-seats cut-seats">
                  {m.seats.map((_, i) => (
                    <button
                      key={i}
                      aria-pressed={index === i}
                      onClick={() => {
                        stop();
                        select(i);
                      }}
                    >
                      座位 {i + 1}
                    </button>
                  ))}
                </div>
              )}
              {split.panel}
            </fieldset>
          ) : tab === 3 ? (
            <fieldset disabled={busy}>{reduced.panel}</fieldset>
          ) : (
            <>
              <div className="st-seats" data-tab={tab}>
                {m.seats.map((_, i) => (
                  <button
                    key={i}
                    aria-pressed={i === index}
                    onClick={() => {
                      select(i);
                      place('pivot');
                      stop();
                    }}
                  >
                    {m.seats.length === 2 ? (i === 0 ? '左座' : '右座') : '座位 ' + (i + 1)}
                  </button>
                ))}
              </div>
              {tab === 0 ? (
                <>
                  <div className="st-fields">
                    <label>
                      型号名称
                      <input
                        value={m.name}
                        maxLength={32}
                        onChange={(e) => patch({ name: e.target.value })}
                      />
                    </label>
                    <label>
                      编号
                      <input
                        value={m.code}
                        maxLength={24}
                        onChange={(e) => patch({ code: e.target.value })}
                      />
                    </label>
                  </div>
                  <div className="st-fields">
                    <label>
                      座位数量
                      <select
                        aria-label="座位数量"
                        value={m.seats.length}
                        disabled={!rig}
                        onChange={(e) => {
                          select(0);
                          stop();
                          const n = +e.target.value;
                          patch({
                            seats: Array.from(
                              { length: n },
                              (_, i) =>
                                (i === 0
                                  ? m.seats[0]
                                  : i === n - 1 && m.seats.length > 1
                                    ? m.seats.at(-1)
                                    : i < m.seats.length - 1
                                      ? m.seats[i]
                                      : null) || rig.auto(n, i),
                            ),
                          });
                        }}
                      >
                        {[1, 2, 3, 4].map((n) => (
                          <option key={n} value={n}>
                            {n} 座
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      显示比例 · {Math.round(m.zoom * 100)}%
                      <input
                        type="range"
                        min={0.6}
                        max={1.35}
                        step={0.01}
                        value={m.zoom}
                        onChange={(e) => patch({ zoom: +e.target.value })}
                      />
                    </label>
                  </div>
                  <h2 className="part-head">
                    部件列表<small>已绑定 {bound} / 6</small>
                  </h2>
                  <div className="part-list">
                    {(Object.keys(keys) as Role[]).map((k) => (
                      <button
                        key={k}
                        aria-label={keys[k]}
                        data-bound={!!pos(m, index, k)}
                        aria-pressed={role === k}
                        onClick={() => {
                          part(k);
                          stop();
                          if (k !== 'seat' && k !== 'arm' && m.drives[k]) focus(k);
                        }}
                      >
                        <PartSymbol role={k} />
                        <span>{keys[k]}</span>
                        <code title={pos(m, index, k)}>{pos(m, index, k) || '未绑定'}</code>
                        {pos(m, index, k) ? <Link2 size={15} /> : <Minus size={14} />}
                      </button>
                    ))}
                  </div>

                  <label>
                    绑定节点
                    <select aria-label="绑定节点" value={node || ''} onChange={(e) => pick(e.target.value)}>
                      <option value="">未绑定</option>
                      {rig &&
                        [...rig.nodes].map(([id, obj]) => (
                          <option key={id} value={id}>
                            {obj.children.some((c) => rig.ids.has(c)) ? '组 · ' : ''}
                            {id}
                          </option>
                        ))}
                    </select>
                  </label>
                  {parent && (
                    <button className="st-link" onClick={() => pick(parent)}>
                      绑定上级组 · {parent}
                    </button>
                  )}
                  <p className="st-hint">选择部件后，点选模型或从列表指定节点。多层皮面可绑定上级组。</p>
                </>
              ) : tab === 1 ? (
                <>
                  <div className="st-roles">
                    {motors
                      .filter((k) => m.drives[k])
                      .map((k) => (
                        <button
                          key={k}
                          aria-pressed={k === motor}
                          onClick={() => {
                            focus(k);
                            stop();
                            place('pivot');
                          }}
                        >
                          {keys[k]}
                        </button>
                      ))}
                  </div>
                  {(motor === 'headAngle' || motor === 'legAngle') && b.seat && (
                    <CushionControls
                      key={index}
                      binding={b}
                      bind={bind}
                      paired={coupled}
                      allowPair={!!m.drives.headAngle && !!m.drives.legAngle}
                      pair={pair}
                    />
                  )}
                  {relief.panel}
                  {!relief.tool && (
                    <>
                      {cal.tools}
                      {marker && (
                        <XYZ
                          p={marker.point}
                          set={(p) => {
                            stop();
                            move(p);
                          }}
                        />
                      )}
                      {showFx ? (
                        <>
                          <Numeric
                            label="特效宽度"
                            n={b.width}
                            change={(width) => bind({ ...b, width })}
                            min={0.000001}
                            step={0.01}
                          />
                        </>
                      ) : (
                        joint &&
                        d && (
                          <>
                            <h2>轴线与驱动</h2>
                            <div className="st-fields">
                              <label>
                                旋转轴
                                <select
                                  aria-label="旋转轴"
                                  value={joint.direction ? 'custom' : joint.axis}
                                  onChange={(e) => {
                                    stop();
                                    if (e.target.value === 'custom') {
                                      place('axisEnd');
                                      changeJoint({
                                        direction: point(
                                          new T.Vector3().setComponent(
                                            'xyz'.indexOf(joint.axis),
                                            rig.size.y * 0.23,
                                          ),
                                        ),
                                      });
                                    } else
                                      changeJoint({
                                        axis: e.target.value as Joint['axis'],
                                        direction: undefined,
                                      });
                                  }}
                                >
                                  <option value="custom">两点定轴</option>
                                  {['x', 'y', 'z'].map((k) => (
                                    <option key={k} value={k}>
                                      {k.toUpperCase()} 轴
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label>
                                方向
                                <select
                                  value={Number(joint.mechanism ? joint.mechanism.retract : joint.reverse)}
                                  onChange={(e) => {
                                    stop();
                                    if (joint.mechanism) cal.refine({ retract: !!+e.target.value });
                                    else changeJoint({ reverse: !!+e.target.value });
                                  }}
                                >
                                  <option value="0">{joint.mechanism ? '伸出' : '正向'}</option>
                                  <option value="1">{joint.mechanism ? '缩回' : '反向'}</option>
                                </select>
                              </label>
                            </div>
                            {joint.mechanism ? (
                              <div className="st-fields">
                                <Numeric
                                  label="模型单位 · mm / 单位"
                                  n={joint.mechanism.units}
                                  min={0.001}
                                  step={1}
                                  change={(units) => cal.refine({ units })}
                                />
                              </div>
                            ) : (
                              <>
                                <small>全行程位移</small>
                                <XYZ p={joint.travel} set={(travel) => changeJoint({ travel })} />
                              </>
                            )}
                            <h2>推杆参数 · 各座共用</h2>
                            {joint.mechanism && (
                              <p className="st-hint">
                                起始与终点为 APP 指令刻度。实际转角由安装点和行程决定。模型以米为单位时填
                                1000，毫米填 1。
                              </p>
                            )}
                            <div className="st-fields">
                              <Numeric
                                label="起始 °"
                                n={limits[0]}
                                min={0}
                                max={179}
                                change={(n) => changeRange([n, limits[1]])}
                              />
                              <Numeric
                                label="终点 °"
                                n={limits[1]}
                                min={1}
                                max={180}
                                change={(n) => changeRange([limits[0], n])}
                              />
                            </div>
                            <div className="st-fields">
                              <Numeric
                                label="行程 mm"
                                n={d.stroke}
                                min={1}
                                max={1000}
                                change={(stroke) => changeDrive({ stroke })}
                              />
                              <Numeric
                                label="速度 mm/s"
                                n={d.speed}
                                min={1}
                                max={500}
                                change={(speed) => changeDrive({ speed })}
                              />
                              {!joint.mechanism && (
                                <Numeric
                                  label="半程角度 %"
                                  n={Math.round(d.mid * 100)}
                                  min={5}
                                  max={95}
                                  change={(n) => changeDrive({ mid: n / 100 })}
                                />
                              )}
                            </div>
                            {cal.extras}
                          </>
                        )
                      )}
                    </>
                  )}
                </>
              ) : (
                <>
                  <h2>电动部件</h2>
                  {motors.map((k) => (
                    <label className="st-switch" key={k}>
                      {keys[k]}
                      <input
                        type="checkbox"
                        checked={!!m.drives[k]}
                        disabled={
                          (k === 'headAngle' || k === 'legAngle') &&
                          !!m.drives[k] &&
                          !(k === 'headAngle' ? m.drives.legAngle : m.drives.headAngle)
                        }
                        onChange={(e) => {
                          stop();
                          const drives = { ...m.drives };
                          if (e.target.checked) {
                            drives[k] = { ...driveDefault };
                            focus(k);
                          } else {
                            delete drives[k];
                            if (k === motor) focus(drives.headAngle ? 'headAngle' : 'legAngle');
                          }
                          patch({ drives, seatConfig: { ...m.seatConfig, [k + 'Range']: range(m, k) } });
                        }}
                      />
                    </label>
                  ))}
                  <h2>舒适档位</h2>
                  {(Object.keys(features) as (keyof typeof features)[]).map((k) => (
                    <label className="st-switch" key={k}>
                      {features[k]}
                      <select
                        aria-label={features[k]}
                        value={m.features[k]}
                        onChange={(e) => {
                          effect(k);
                          patch({ features: { ...m.features, [k]: +e.target.value } });
                        }}
                      >
                        {[0, 1, 2, 3, 4, 5].map((n) => (
                          <option value={n} key={n}>
                            {n ? n + ' 档' : '未配置'}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <h2>影音氛围</h2>
                  {(['rgb', 'audio'] as const).map((k) => (
                    <label className="st-switch" key={k}>
                      {k === 'rgb' ? '氛围灯' : '音响'}
                      <input
                        type="checkbox"
                        checked={m.features[k]}
                        onChange={(e) => patch({ features: { ...m.features, [k]: e.target.checked } })}
                      />
                    </label>
                  ))}
                </>
              )}
              {showFx && (
                <div className="st-roles">
                  {(Object.keys(features) as (keyof typeof features)[]).map((k) => (
                    <button
                      key={k}
                      disabled={!m.features[k]}
                      aria-pressed={k === fx}
                      onClick={() => effect(k)}
                    >
                      {features[k]}预览
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      {help && (
        <Dialog language="zh" title="工作台指南" onClose={() => explain(false)}>
          <div className="st-guide">
            <p>
              {
                [
                  '先选择座位和部件，再点选模型。需要皮面、支架和缝线一起运动时，请选择共同的上级组。',
                  '拖动转轴或定位点，在正面、侧面间切换以校准深度。用底部滑杆检查全程。',
                  '启用支持的电机，设置舒适档位。转轴和白点可以在运动校准中调整。',
                  '自动减面按比例处理。面域权重可保护重要区域，青色表示预览，松手后写入权重。应用后保存型号。',
                  '从源网格中选面，或按连通块和材质自动拆件。穿透框选会选到背面，拆出前请转动检查。可直接导出分件 GLB，再逐件绑定。',
                ][tab]
              }
            </p>
            <p>
              点一下选中部件，拖动调整视角。拖动定位点只移动标记。涂抹、擦除和框选时，可点右上角的「仅调整视角」暂时停用编辑，再点一次继续。
            </p>
            <p>保存型号后，在型号库勾选需要交付的款式并导出用户版。跨设备编辑时保留模型和 JSON。</p>
            {[
              ['环绕模型 / 俯仰', '左键或中键拖动'],
              ['编辑时旋转', '中键拖动 / Alt + 左键'],
              ['平移视角', '右键拖动 / Shift + 左键'],
              ['缩放到指针位置', '滚轮'],
              ['触屏旋转', '单指拖动'],
              ['触屏平移 / 缩放', '双指拖动 / 捏合'],
              ['切换工具', '1 – 5'],
              ['播放 / 暂停', 'Space'],
              ['地面网格', 'G'],
              ['还原视角', '0'],
              ['专注预览', 'F'],
              ['退出专注', 'Esc'],
            ].map(([title, key]) => (
              <div key={key}>
                {title}
                <kbd>{key}</kbd>
              </div>
            ))}
          </div>
        </Dialog>
      )}
    </div>
  );
}
