import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as T from 'three';
import { Crosshair, FlipHorizontal2, RotateCcw, ScanLine } from 'lucide-react';
import type { ModelConfig, Motor, Point, Joint, Mechanism } from '../types';
import { keys, point, vector } from '../lib/rig';
import { mirrorGrid, mirrorWeights } from '../lib/cushionWeights';
import { axisOf, motion, originOf, type Pin, type PoseSample } from '../lib/linkage';
import { range } from '../control';
import { snapHit, snapLabels, type Snap } from './snap';
import { example, mirrorJoint, pinNames, fromSeatFront } from './mechanics';
import type { Rig } from './binding';
import { sweep, type Contact } from './interference';
import './calibration.css';

export const marks = {
  pivot: '转轴',
  grip: '白点',
  top: '背部上沿',
  lumbar: '腰部',
  cushion: '坐垫中心',
  axisEnd: '轴端',
  ...pinNames,
};
export type Mark = keyof typeof marks;
export type Marker = { point: Point; node?: string; kind: Mark; display?: Point };
export type Diagram = (camera: T.Camera, w: number, h: number, mat: T.Matrix4, world: T.Vector3) => void;
const coords = ['x', 'y', 'z'] as const;
const colors = ['#ff837b', '#ace59b', '#7cb9ff'];
const floating = (n: number) => Math.round(n * 10) / 10;
const rods = [
  ['a', 'b'],
  ['a', 'c'],
  ['b', 'd'],
  ['c', 'd'],
  ['a', 'f'],
  ['e', 'f'],
] as const;
const xyz = (v: T.Vector3) => new T.Vector3().copy(v);
const pkeys = (four: boolean): Pin[] => (four ? ['a', 'b', 'c', 'd', 'e', 'f'] : ['a', 'e', 'f']);
const selected = (k: Pin): Mark => (k === 'a' ? 'pivot' : k);
function pinsOf(j: Joint, sample?: PoseSample) {
  const mech = j.mechanism;
  const pins: Partial<Record<Pin, T.Vector3>> = { a: vector(originOf(j)) };
  if (mech)
    for (const k of pkeys(mech.mode === 'four')) {
      if (k !== 'a') pins[k] = sample?.pins[k] || vector(mech[k]);
    }
  return pins;
}

type Inputs = {
  m: ModelConfig;
  rig?: Rig;
  index: number;
  motor: Motor;
  mark: Mark;
  u: number;
  active: boolean;
  stop: () => void;
  place: (v: Mark) => void;
  change: (v: Partial<Joint>) => void;
  patch: (v: Partial<ModelConfig>) => void;
  seek: (v: number) => void;
  side: () => void;
  say: (s: string) => void;
};
export function useCalibration({
  m,
  rig,
  index,
  motor,
  mark,
  u,
  active,
  stop,
  place,
  change,
  patch,
  seek,
  side,
  say,
}: Inputs) {
  const b = m.seats[index],
    j = b.joints[motor],
    d = m.drives[motor],
    mech = j?.mechanism;
  const four = mech?.mode === 'four';
  const [min, max] = range(m, motor);
  const result = motion(j, d?.stroke);
  const path = result.path;
  const sample = path?.at(u);
  const origin = j && originOf(j);
  const axis = j && axisOf(j);
  const [snap, setSnap] = useState<Snap>('auto'),
    [picking, pick] = useState(false);
  const [contact, highlight] = useState<Contact>();
  const [lastMirror, remember] = useState<ModelConfig>();
  const [showLinks, toggle] = useState(true);
  const [cutaway, hide] = useState(false);
  const cut = active && (!!mech || !!j?.front) && cutaway;
  const previousLeg = useRef(new Map<number, Joint>());
  useEffect(() => {
    previousLeg.current.clear();
  }, [rig]);
  const arms = m.seats
    .map((s) => s.arm)
    .filter(Boolean)
    .join('\n');
  useLayoutEffect(() => {
    if (!cut || !rig || !arms) return;
    const objects = [
      ...new Set(
        arms
          .split('\n')
          .map((id) => rig.nodes.get(id))
          .filter(Boolean),
      ),
    ];
    const visible = objects.map((o) => o.visible);
    objects.forEach((o) => {
      o.visible = false;
    });
    return () =>
      objects.forEach((o, i) => {
        o.visible = visible[i];
      });
  }, [cut, rig, arms]);
  const overlay = useRef<SVGSVGElement>(null);
  const handle = useRef<{ x: number; y: number; point: Point; axis: number; dx: number; dy: number }>(null);
  const slope = useRef<{ dx: number; dy: number }[]>([]);
  const length = (rig?.size.y || 1) * 0.23;
  const axisTip =
    j && point(vector(origin).add(j.direction ? vector(j.direction) : axis.clone().multiplyScalar(length)));
  const fx = mark === 'top' || mark === 'lumbar' || mark === 'cushion';
  useEffect(() => {
    pick(false);
    highlight(undefined);
  }, [active, motor, index, m]);
  useEffect(() => {
    remember(undefined);
  }, [rig, index, motor]);
  let marker: Marker | undefined;
  if (active) {
    if (fx)
      marker = { point: b[mark], node: mark === 'cushion' ? b.seat : b.joints.headAngle?.node, kind: mark };
    else if (j) {
      if (mark === 'grip') marker = { point: j.grip, node: j.node, kind: mark };
      else if (mark === 'pivot') marker = { point: origin, node: mech ? undefined : j.node, kind: mark };
      else if (mark === 'axisEnd') marker = { point: axisTip, kind: mark };
      else if (mech?.[mark])
        marker = { point: mech[mark], kind: mark, display: sample?.pins[mark] && point(sample.pins[mark]) };
    }
  }
  function refine(v: Partial<Mechanism>) {
    stop();
    change({ mechanism: { ...mech, ...v } });
  }
  function move(p: Point) {
    if (fx) patch({ seats: m.seats.map((s, i) => (i === index ? { ...s, [mark]: p } : s)) });
    else if (mark === 'axisEnd') change({ direction: point(vector(p).sub(vector(origin))) });
    else if (mark === 'pivot' && four) refine({ a: p });
    else if (mark === 'grip' || mark === 'pivot') change({ [mark]: p });
    else refine({ [mark]: p });
  }
  function select(k: Mark) {
    if (k === 'axisEnd' && !j.direction) change({ direction: point(axis.clone().multiplyScalar(length)) });
    stop();
    pick(false);
    place(k);
  }
  function setMode(mode?: Mechanism['mode']) {
    select('pivot');
    if (mode) {
      side();
      toggle(true);
    }
    change({
      front: undefined,
      mechanism: mode
        ? example(j, mode, d.stroke, max - min, mech?.units ?? 1000, motor === 'legAngle')
        : undefined,
    });
  }
  function frontMode() {
    const seat = rig?.bounds(b.seat),
      pad = rig?.bounds(j.node);
    if (!seat || !pad) {
      say('请先分别绑定本座的坐垫和腿托');
      return;
    }
    try {
      const next = fromSeatFront(j, seat, pad);
      if (!j.front) previousLeg.current.set(index, j);
      select('pivot');
      setSnap('surface');
      change({ ...next, mechanism: undefined, direction: undefined });
    } catch (e) {
      say((e as Error).message);
    }
  }
  const fit = useMemo(() => {
    if (!path) return [];
    return Array.from({ length: 41 }, (_, i) => path.at(i / 40));
  }, [path]);
  const mirrorIndex = m.seats.length - 1 - index;
  const target = m.seats[mirrorIndex]?.joints[motor];
  function mirror() {
    const left = rig.bounds(j.node),
      right = rig.bounds(target.node);
    if (!left || !right) return;
    const center = (left.min.x + left.max.x + right.min.x + right.max.x) / 4;
    const copy = mirrorJoint(j, target, center);
    stop();
    remember(m);
    patch({
      seats: m.seats.map((s, i) =>
        i === mirrorIndex
          ? {
              ...s,
              shape:
                (motor === 'headAngle' || motor === 'legAngle') && b.shape ? mirrorGrid(b.shape) : s.shape,
              motion:
                motor === 'headAngle' || motor === 'legAngle'
                  ? b.motion && { ...b.motion, relief: mirrorWeights(b.motion.relief) }
                  : s.motion,
              joints: { ...s.joints, [motor]: copy },
            }
          : s,
      ),
    });
    say('已镜像' + keys[motor] + '到座位 ' + (mirrorIndex + 1) + '，保留目标节点。');
  }
  const diagram: Diagram = (camera, w, h, mat, world) => {
    const svg = overlay.current;
    if (!svg) return;
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    const screen = (p: T.Vector3) => {
      const v = xyz(p).project(camera);
      return new T.Vector2(((v.x + 1) * w) / 2, ((1 - v.y) * h) / 2);
    };
    const project = (p: T.Vector3) => screen(xyz(p).applyMatrix4(rig.offset.matrixWorld));
    const translate = (el: Element, v: T.Vector2) =>
      el?.setAttribute('transform', 'translate(' + v.x + ' ' + v.y + ')');
    const center = screen(world);
    translate(svg.querySelector('.cal-origin'), center);
    // Axis handles are fixed in screen pixels, with movement measured in model space.
    const amount = length * 0.01;
    slope.current = coords.map((key, i) => {
      const dir = new T.Vector3().setComponent(i, amount).applyMatrix3(new T.Matrix3().setFromMatrix4(mat));
      const v = screen(dir.add(world)).sub(center).divideScalar(amount);
      const group = svg.querySelector('[data-dir="' + key + '"]');
      const size = v.length();
      const dx = v.x,
        dy = v.y;
      if (size * length < 8) v.set(i === 0 ? -0.76 : 0.76, 0.65);
      v.normalize().multiplyScalar(w < 440 ? 47 : 68);
      const line = group?.querySelector('line');
      line?.setAttribute('x2', String(v.x));
      line?.setAttribute('y2', String(v.y));
      translate(group?.querySelector('g'), v);
      if (size * length < 8) return { dx: v.x / length, dy: v.y / length };
      return { dx, dy };
    });
    if (j && !fx) {
      if (j.front) {
        const center = vector(origin);
        const half = rig.bounds(j.node).getSize(new T.Vector3()).x * 0.46;
        const edge = (v: number) => project(center.clone().addScaledVector(axis, v * half));
        const a = edge(-1),
          b = edge(1);
        svg.querySelector('.cal-fold')?.setAttribute('d', 'M' + a.x + ',' + a.y + ' L' + b.x + ',' + b.y);
      }
      const line = svg.querySelector('.cal-spindle');
      const base = project(vector(origin)),
        tip = project(vector(axisTip));
      line?.setAttribute('d', 'M' + base.x + ',' + base.y + ' L' + tip.x + ',' + tip.y);
      translate(svg.querySelector('.cal-tip'), tip);
      if (mech && showLinks) {
        const pins = pinsOf(j, sample);
        for (const [a, b] of rods) {
          if (!pins[a] || !pins[b]) continue;
          const start = project(pins[a]),
            end = project(pins[b]);
          svg
            .querySelector('[data-link="' + a + b + '"]')
            ?.setAttribute('d', 'M' + start.x + ',' + start.y + ' L' + end.x + ',' + end.y);
        }
        for (const k of pkeys(four)) translate(svg.querySelector('[data-pin="' + k + '"]'), project(pins[k]));
        svg.querySelector('.cal-trace')?.setAttribute(
          'points',
          fit
            .map((s) => {
              const v = project(vector(j.grip).applyMatrix4(s.matrix));
              return v.x + ',' + v.y;
            })
            .join(' '),
        );
      }
    }
    if (contact) translate(svg.querySelector('.cal-contact'), project(vector(contact.location)));
  };
  const overlayView = marker && (
    <svg className="cal-overlay" data-picking={picking} ref={overlay}>
      {j && !fx && (
        <>
          {mech && showLinks && (
            <g>
              <polyline className="cal-trace" />
              {rods
                .filter(([a, b]) => four || [a, b].includes('f'))
                .map(([a, b]) => (
                  <path
                    key={a + b}
                    data-link={a + b}
                    stroke={a === 'e' ? '#65ebda' : a === 'c' ? '#fff3ce' : '#ffb75e'}
                    strokeWidth={a === 'e' ? 6 : 3}
                    strokeDasharray={b === 'b' ? '5 5' : undefined}
                  />
                ))}
              {pkeys(four).map((k) => (
                <g data-pin={k} key={k} className="cal-point" onClick={() => select(selected(k))}>
                  <circle r="5" />
                  <text x="7" y="-6">
                    {k.toUpperCase()}
                  </text>
                </g>
              ))}
            </g>
          )}
          {j.front ? (
            <path className="cal-fold" stroke="#ffb75e" strokeWidth={2.5} strokeDasharray="7 4" />
          ) : (
            <path className="cal-spindle" />
          )}
          <circle className="cal-tip" r="5" onClick={() => select('axisEnd')} />
        </>
      )}
      {contact && Math.abs(u - contact.u) < 0.001 && (
        <g className="cal-contact">
          <circle r="14" />
          <circle r="4" />
        </g>
      )}
      {u === 0 && !picking && (
        <g className="cal-origin">
          {coords.map((key, i) => (
            <g key={key} data-dir={key} style={{ color: colors[i] }}>
              <line stroke="currentColor" strokeWidth="2" />
              <g
                className="cal-axis"
                aria-label={'沿' + key.toUpperCase() + '轴移动'}
                role="button"
                onPointerDown={(e) => {
                  if (!e.isPrimary || e.button !== 0) return;
                  stop();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  handle.current = {
                    ...slope.current[i],
                    point: marker.point,
                    axis: i,
                    x: e.clientX,
                    y: e.clientY,
                  };
                }}
                onPointerMove={(e) => {
                  const g = handle.current;
                  if (!g || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const copy = [...g.point] as Point;
                  copy[i] +=
                    ((e.clientX - g.x) * g.dx + (e.clientY - g.y) * g.dy) / (g.dx * g.dx + g.dy * g.dy);
                  move(point(vector(copy)));
                }}
                onLostPointerCapture={() => {
                  handle.current = null;
                }}
              >
                <circle r="15" fill="transparent" />
                <circle r="10" fill="currentColor" />
                <text y="4">{key.toUpperCase()}</text>
              </g>
            </g>
          ))}
        </g>
      )}
    </svg>
  );
  const capture =
    active && picking && marker
      ? (hit: T.Intersection, camera: T.Camera, w: number, h: number) => {
          if (!hit) {
            say('未拾取到模型，请调整视角再点选');
            return;
          }
          if (j?.front && mark === 'pivot' && !rig.nodes.get(b.seat)?.getObjectById(hit.object.id)) {
            say('请点击当前座位的坐垫前沿，避开腿托和扶手');
            return;
          }
          const p = snapHit(rig, hit, snap, camera, w, h);
          if (!p) {
            say('未识别到圆环，请点选圆孔边缘或换用顶点');
            return;
          }
          stop();
          move(p);
          pick(false);
          say('已拾取' + marks[mark] + ' · ' + snapLabels[snap]);
        }
      : undefined;
  const tools =
    j && d ? (
      <>
        <div className="st-roles cal-modes">
          <button aria-pressed={!mech && !j.front} onClick={() => setMode()}>
            转轴平移
          </button>
          <button
            aria-pressed={mech?.mode === 'direct'}
            onClick={() => {
              if (!mech || four) setMode('direct');
            }}
          >
            推杆直驱
          </button>
          <button
            aria-pressed={four}
            onClick={() => {
              if (!four) setMode('four');
            }}
          >
            四连杆
          </button>
          {motor === 'legAngle' && (
            <button
              aria-pressed={!!j.front}
              onClick={() => {
                if (!j.front) frontMode();
              }}
            >
              前沿起翻
            </button>
          )}
        </div>
        {j.front && (
          <>
            <p className="st-hint">
              橙色虚线是起翻轴。前沿下缘随腿托抬起，坐面形变可在「坐垫联动」中调整。用底部滑杆预览，或在坐垫前沿点选新位置。
            </p>
            <div className="st-roles cal-options">
              <button
                aria-pressed={picking && mark === 'pivot'}
                onClick={() => {
                  stop();
                  place('pivot');
                  setSnap('surface');
                  pick(!(picking && mark === 'pivot'));
                }}
              >
                {picking && mark === 'pivot' ? '取消选点' : '点选起翻位置'}
              </button>
              <button onClick={frontMode}>重置前沿</button>
              {arms && (
                <button aria-pressed={cutaway} onClick={() => hide(!cutaway)}>
                  {cutaway ? '显示扶手' : '隐藏扶手'}
                </button>
              )}
            </div>
            {previousLeg.current.has(index) && (
              <button
                className="st-link"
                onClick={() => {
                  const old = previousLeg.current.get(index);
                  select('pivot');
                  change({ front: undefined, mechanism: undefined, direction: undefined, ...old });
                  previousLeg.current.delete(index);
                }}
              >
                恢复切换前的腿托设置
              </button>
            )}
          </>
        )}
        {mech && (
          <>
            <div className="cal-head">
              <span>{four ? '四连杆' : '直驱'} · 侧向投影</span>
              <button
                aria-label="重置示例机构"
                title="按当前行程重新生成示例"
                onClick={() => setMode(mech.mode)}
              >
                <RotateCcw size={14} />
                重置示例
              </button>
            </div>
            <Sketch j={j} pose={sample} fit={fit} mark={mark} select={select} />
            <div className="cal-readout">
              <div>
                销距 mm<strong>{sample ? floating(sample.length) : '—'}</strong>
              </div>
              <div>
                推杆 mm<strong>{floating(u * d.stroke)}</strong>
              </div>
              <div>
                转角 °<strong>{sample ? floating(sample.angle) : '—'}</strong>
              </div>
            </div>
            <p className={result.error ? 'cal-error' : 'st-hint'}>
              {result.error ||
                '收起 ' +
                  floating(path.at(0).length) +
                  ' → 展开 ' +
                  floating(path.at(1).length) +
                  ' mm · 转角 ' +
                  floating(path.angle) +
                  '°'}
            </p>
            <div className="st-roles cal-options">
              <button onClick={side}>查看侧面</button>
              <button aria-pressed={showLinks} onClick={() => toggle(!showLinks)}>
                连杆叠图
              </button>
              {arms && (
                <button aria-pressed={cutaway} onClick={() => hide(!cutaway)}>
                  {cutaway ? '显示扶手' : '隐藏扶手'}
                </button>
              )}
            </div>
            <p className="st-hint">
              初始为示例尺寸，请按收起姿态设置各销轴。E 固定在机架，F 随{four ? '主动臂 AC' : '部件'}转动。
              {four ? 'CD 与部件固连，B 为从动轴。' : ''}
            </p>
          </>
        )}
        <h2>定位标记</h2>
        {mech && (
          <div className="st-roles cal-pins">
            {pkeys(four).map((k) => (
              <button key={k} aria-pressed={mark === selected(k)} onClick={() => select(selected(k))}>
                {k.toUpperCase()} {pinNames[k]}
              </button>
            ))}
          </div>
        )}
        <div className="st-roles">
          {(['pivot', 'axisEnd', 'grip', 'top', 'lumbar', 'cushion'] as Mark[]).map((k) => (
            <button key={k} aria-pressed={mark === k} onClick={() => select(k)}>
              {k === 'axisEnd' ? '两点定轴' : marks[k]}
            </button>
          ))}
        </div>
        {mark === 'axisEnd' && (
          <p className="st-hint">以转轴 A 为起点。拖动轴端、拾取第二点或输入其 XYZ，虚线表示轴向。</p>
        )}
        <div className="cal-snap">
          <select aria-label="吸附方式" value={snap} onChange={(e) => setSnap(e.target.value as Snap)}>
            {Object.entries(snapLabels).map(([key, v]) => (
              <option value={key} key={key}>
                {v}
              </option>
            ))}
          </select>
          <button
            aria-pressed={picking}
            onClick={() => {
              stop();
              pick(!picking);
            }}
          >
            <Crosshair size={15} />
            {picking ? '取消拾取' : '拾取位置'}
          </button>
        </div>
        <small className="st-hint">
          {picking
            ? '请点选模型表面，完成后自动退出拾取'
            : marks[mark] + ' · 拖中心自由移动，拖 XYZ 限制方向'}
        </small>
      </>
    ) : (
      <p className="st-hint">请先在部件绑定中选择对应节点。</p>
    );
  const extras = j && d && rig && (
    <>
      {mech && (
        <details className="cal-binding">
          <summary>机构零件绑定 · 可选</summary>
          <p className="st-hint">选择收起姿态下的独立节点。没有对应零件可留空。镜像保留目标侧的同类绑定。</p>
          {(['input', 'follower', 'barrel', 'rod'] as const)
            .filter((k) => four || k === 'barrel' || k === 'rod')
            .map((k) => (
              <label key={k}>
                {{ input: '主动臂 AC', follower: '从动臂 BD', barrel: '推杆筒 E', rod: '伸缩杆 F' }[k]}
                <select
                  value={mech.nodes?.[k] || ''}
                  onChange={(e) => {
                    const nodes = { ...mech.nodes };
                    if (e.target.value) nodes[k] = e.target.value;
                    else delete nodes[k];
                    refine({ nodes });
                  }}
                >
                  <option value="">未绑定</option>
                  {[...rig.nodes.keys()].map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
        </details>
      )}
      {mirrorIndex !== index && (
        <div className="st-roles cal-options">
          <button disabled={!target || !!result.error} onClick={mirror}>
            <FlipHorizontal2 size={15} />
            镜像到{m.seats.length === 2 ? (index ? '左座' : '右座') : '座位 ' + (mirrorIndex + 1)}
          </button>
          {lastMirror && (
            <button
              onClick={() => {
                stop();
                patch({
                  seats: m.seats.map((s, i) =>
                    i === mirrorIndex
                      ? {
                          ...s,
                          shape: lastMirror.seats[i].shape,
                          motion: lastMirror.seats[i].motion,
                          joints: { ...s.joints, [motor]: lastMirror.seats[i].joints[motor] },
                        }
                      : s,
                  ),
                });
                remember(undefined);
              }}
            >
              撤销镜像
            </button>
          )}
        </div>
      )}
      <Scan
        rig={rig}
        seat={b}
        joint={j}
        drive={d}
        span={max - min}
        valid={!result.error}
        jump={(hit) => {
          stop();
          seek(hit.u);
          highlight(hit);
        }}
      />
    </>
  );
  return {
    marker,
    diagram,
    overlayView,
    capture,
    tools,
    extras,
    move,
    fx,
    refine,
    sample,
    angle: path?.angle,
    picking,
  };
}

function Scan({
  rig,
  seat,
  joint,
  drive,
  span,
  valid,
  jump,
}: {
  rig: Rig;
  seat: ModelConfig['seats'][number];
  joint: Joint;
  drive: ModelConfig['drives']['legAngle'];
  span: number;
  valid: boolean;
  jump: (contact: Contact) => void;
}) {
  const [report, set] = useState<{ progress: number; hits: Contact[] }>();
  const [busy, run] = useState(false);
  const [warning, warn] = useState('');
  const frame = useRef(0);
  useEffect(() => {
    set(undefined);
    warn('');
    run(false);
    return () => cancelAnimationFrame(frame.current);
  }, [rig, joint, drive, span, seat]);
  function scan() {
    if (busy) {
      cancelAnimationFrame(frame.current);
      run(false);
      set(undefined);
      return;
    }
    run(true);
    warn('');
    const cursor = sweep(rig, joint, drive, span, 40, seat);
    function step() {
      try {
        const item = cursor.next();
        if (item.done === true) {
          run(false);
          return;
        }
        set(item.value);
        frame.current = requestAnimationFrame(step);
      } catch (e) {
        run(false);
        warn((e as Error).message);
      }
    }
    step();
  }
  return (
    <>
      <h2>运动干涉</h2>
      <button className="cal-scan" disabled={!valid} onClick={scan}>
        <ScanLine size={16} />
        {busy ? '停止检查 · ' + Math.round((report?.progress || 0) * 100) + '%' : '检查全行程'}
      </button>
      <small className="st-hint">
        其余部件保持收起，逐档检测当前部件与其他网格的三角面相交。共 41 个采样姿态，可能包含软包接触。
      </small>
      {warning && <p className="cal-error">{warning}</p>}
      {!busy && report && (
        <div className="cal-hits" role="status">
          {report.hits.length === 0
            ? '采样姿态未发现表面相交'
            : report.hits.map((hit) => (
                <button key={hit.name} onClick={() => jump(hit)}>
                  <span>{hit.name}</span>
                  <b>{hit.u ? floating(hit.u * 100) + '% 首次相交' : '起点已接触'}</b>
                </button>
              ))}
        </div>
      )}
    </>
  );
}

function Sketch({
  j,
  pose,
  fit,
  mark,
  select,
}: {
  j: Joint;
  pose?: PoseSample;
  fit: PoseSample[];
  mark: Mark;
  select: (m: Mark) => void;
}) {
  const mech = j.mechanism,
    four = mech.mode === 'four',
    pins = pinsOf(j, pose);
  const normal = axisOf(j);
  if (normal.lengthSq() === 0) return null;
  const y = Math.abs(normal.y) > 0.96 ? new T.Vector3(0, 0, 1) : new T.Vector3(0, 1, 0);
  y.addScaledVector(normal, -y.dot(normal)).normalize();
  const x = normal.clone().cross(y).negate();
  const keys = pkeys(four);
  const to2 = (p: T.Vector3) => new T.Vector2(x.dot(p), -y.dot(p));
  const box = new T.Box2();
  const rest = pinsOf(j);
  for (const p of [rest, ...fit.map((item) => item.pins)]) for (const k of keys) box.expandByPoint(to2(p[k]));
  const size = box.getSize(new T.Vector2()),
    center = box.getCenter(new T.Vector2());
  const scale = Math.min(256 / (size.x || 1e-6), 116 / (size.y || 1e-6));
  const xy = (p: T.Vector3) => to2(p).sub(center).multiplyScalar(scale).add(new T.Vector2(150, 81));
  const path = (a: T.Vector3, b: T.Vector3) =>
    'M' + xy(a).toArray().join(',') + 'L' + xy(b).toArray().join(',');
  return (
    <div className="cal-sketch">
      <svg viewBox="0 0 300 162" aria-label="连杆侧投影">
        {fit.length > 0 &&
          (four ? (['c', 'd'] as Pin[]) : (['f'] as Pin[])).map((k) => (
            <polyline
              key={k}
              className="cal-trace"
              points={fit.map((p) => xy(p.pins[k]).toArray().join(',')).join(' ')}
            />
          ))}
        {rods
          .filter(([a, b]) => four || b === 'f')
          .map(([a, b]) => (
            <path
              key={a + b}
              d={path(pins[a], pins[b])}
              stroke={a === 'e' ? '#6cdece' : a === 'c' ? '#ffe0af' : '#da954d'}
              strokeDasharray={b === 'b' ? '4 4' : undefined}
              strokeWidth={a === 'e' ? 3 : 2}
            />
          ))}
        <path d={path(pins.e, xyz(pins.e).lerp(pins.f, 0.48))} stroke="#52958d" strokeWidth="8" />
        {keys.map((k, i) => {
          const v = xy(pins[k]);
          const focus = mark === selected(k);
          const offset: Record<Pin, number[]> = {
            a: [-11, 12],
            b: [10, -9],
            c: [5, 15],
            d: [-12, 7],
            e: [0, -12],
            f: [12, -6],
          };
          const [dx, dy] = offset[k];
          return (
            <g
              key={k}
              className="cal-point"
              onClick={() => select(selected(k))}
              transform={'translate(' + v.x + ' ' + v.y + ')'}
            >
              {focus && <circle r="9" style={{ stroke: '#ffb862', fill: '#ffb86244' }} />}
              <circle r="4.2" style={{ stroke: i >= keys.length - 2 ? '#79efe1' : '#ffc373' }} />
              <text x={dx} y={dy + 3} textAnchor="middle" style={{ fill: focus ? '#ffc373' : '#fff' }}>
                {k.toUpperCase()}
              </text>
            </g>
          );
        })}
      </svg>
      {four && (
        <div className="cal-lengths">
          {(['ac', 'cd', 'bd'] as const).map((pair) => (
            <span key={pair}>
              {pair.toUpperCase()} {floating(rest[pair[0]].distanceTo(rest[pair[1]]) * mech.units)}
            </span>
          ))}{' '}
          mm
        </div>
      )}
    </div>
  );
}
