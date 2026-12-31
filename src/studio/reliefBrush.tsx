import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Brush, Eraser, Undo2, Eye, Check } from 'lucide-react';
import { useFrame, useThree } from '@react-three/fiber';
import * as T from 'three';
import type { Binding } from '../types';
import { cushionSettings } from '../lib/seatFront';
import { expandWeights, side, suppression, type Relief } from '../lib/cushionWeights';
import { paintInputs } from './paint';
import type { Rig } from './binding';
import { emptyShape, rasterize, sculptTargets, type SculptMode } from './smooth';

type Tool = {
  seat: string;
  radius: number;
  strength: number;
  erase: boolean;
  show: boolean;
  mask: Relief;
  sculpt?: SculptMode;
  apply: (mask?: number[]) => void;
};

const modes = { flatten: '压低凸起', smooth: '柔和平滑', restore: '局部还原' } as const;
export function useRelief(
  b: Binding,
  bind: (next: Binding) => void,
  rig: Rig | undefined,
  enabled: boolean,
  start: (sculpt: boolean) => void,
  demo: boolean,
) {
  const [open, toggle] = useState<'motion' | 'shape' | null>(null);
  const [radius, size] = useState(48),
    [strength, power] = useState(65);
  const [shapeRadius, resize] = useState(66),
    [shapeStrength, adjust] = useState(55);
  const [mode, select] = useState<SculptMode>('flatten');
  const [erase, restore] = useState(false),
    [show, display] = useState(true);
  const [history, remember] = useState<Relief[]>([]);
  const [sculptHistory, keep] = useState<(number[] | undefined)[]>([]);
  const [compare, original] = useState(false);
  const motion = cushionSettings(b);
  const sculpt = open === 'shape';
  const mask = sculpt ? b.shape : motion ? motion.relief : undefined;
  const active = !!(enabled && open && (sculpt || motion) && rig);
  const auto = useRef(demo);
  useEffect(() => {
    if (auto.current && rig && enabled) {
      auto.current = false;
      toggle('shape');
    } else toggle(null);
    original(false);
    remember([]);
    keep([]);
    select('flatten');
    restore(false);
  }, [rig, b.seat, enabled]);
  useEffect(() => {
    if (!compare) return;
    const release = () => original(false);
    window.addEventListener('blur', release);
    return () => window.removeEventListener('blur', release);
  }, [compare]);
  function apply(next: Relief, undo = false) {
    if (sculpt) {
      if (next === 'front') return;
      keep((prev) => (undo ? prev.slice(0, -1) : [...prev.slice(-15), b.shape]));
      bind({ ...b, shape: next });
    } else if (motion) {
      remember((prev) => (undo ? prev.slice(0, -1) : [...prev.slice(-15), mask]));
      bind({ ...b, motion: { ...motion, relief: next } });
    }
  }
  const stack = sculpt ? sculptHistory : history;
  const tool: Tool = active
    ? {
        seat: b.seat,
        radius: sculpt ? shapeRadius : radius,
        strength: sculpt ? shapeStrength : strength,
        erase: sculpt ? mode === 'restore' : erase,
        show: !sculpt && show,
        mask,
        apply,
        sculpt: sculpt ? mode : undefined,
      }
    : undefined;
  const comparison = (
    <button
      className="relief-compare"
      aria-label="按住对比"
      disabled={!mask}
      aria-pressed={compare}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        original(true);
      }}
      onPointerUp={() => original(false)}
      onPointerCancel={() => original(false)}
      onLostPointerCapture={() => original(false)}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          original(true);
        }
      }}
      onKeyUp={() => original(false)}
      onBlur={() => original(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {compare ? (sculpt ? '原始坐面' : '原始抬升') : '按住对比'}
    </button>
  );
  const panel = enabled && (
    <>
      {!sculpt && motion && (
        <div className="st-roles relief-actions">
          <button
            aria-pressed={active}
            onClick={() => {
              if (!active) start(false);
              toggle(active ? null : 'motion');
            }}
          >
            {active ? <Check size={15} /> : <Brush size={15} />}
            {active ? '完成涂抹' : '形变权重刷'}
          </button>
          <button
            aria-pressed={mask === 'front'}
            onClick={() => {
              if (mask !== 'front') apply('front');
            }}
          >
            压低前沿
          </button>
          {comparison}
        </div>
      )}
      {(!active || sculpt) && (
        <div className="st-roles relief-actions">
          <button
            aria-pressed={sculpt}
            onClick={() => {
              if (!sculpt) start(true);
              toggle(sculpt ? null : 'shape');
            }}
          >
            {sculpt ? <Check size={15} /> : <Brush size={15} />}
            {sculpt ? '完成平滑' : '坐垫平滑笔刷'}
          </button>
          {sculpt ? (
            comparison
          ) : (
            <span className="shape-caption">{b.shape ? '已修整原始坐面' : '修整原始坐面'}</span>
          )}
        </div>
      )}
      {active && (
        <div className="relief-params">
          <div className="st-roles">
            {sculpt ? (
              (Object.keys(modes) as SculptMode[]).map((k) => (
                <button key={k} aria-pressed={mode === k} onClick={() => select(k)}>
                  {modes[k]}
                </button>
              ))
            ) : (
              <>
                <button aria-pressed={!erase} onClick={() => restore(false)}>
                  <Brush size={14} />
                  减弱抬升
                </button>
                <button aria-pressed={erase} onClick={() => restore(true)}>
                  <Eraser size={14} />
                  恢复抬升
                </button>
              </>
            )}
          </div>
          <label>
            半径
            <input
              aria-label={sculpt ? '平滑笔刷半径' : '形变笔刷半径'}
              type="range"
              min="12"
              max="105"
              value={tool.radius}
              onChange={(e) => (sculpt ? resize : size)(+e.target.value)}
            />
            <output>{tool.radius} px</output>
          </label>
          <label>
            力度
            <input
              aria-label={sculpt ? '平滑笔刷力度' : '形变笔刷力度'}
              type="range"
              min="5"
              step="5"
              max="100"
              value={tool.strength}
              onChange={(e) => (sculpt ? adjust : power)(+e.target.value)}
            />
            <output>{tool.strength}%</output>
          </label>

          <div className="st-roles">
            {!sculpt && (
              <button aria-pressed={show} onClick={() => display(!show)}>
                <Eye size={14} />
                {show ? '隐藏权重' : '显示权重'}
              </button>
            )}
            <button disabled={!stack.length} onClick={() => apply(stack[stack.length - 1], true)}>
              <Undo2 size={14} />
              撤销
            </button>
            <button disabled={!mask} onClick={() => apply(undefined)}>
              {sculpt ? '还原坐面' : '清空'}
            </button>
          </div>
          <p className="st-hint">
            {sculpt
              ? (mode === 'restore'
                  ? '轻刷可恢复原来的坐面。'
                  : mode === 'flatten'
                    ? '沿鼓包轻刷，只压低高点。'
                    : '轻刷可柔化凸起和浅凹痕。') + ' 调节行程检查收起和展开效果。'
              : '在本座坐面上轻刷。青色越深，向上抬起越少。松手应用，接缝不受影响。'}
          </p>
        </div>
      )}
    </>
  );
  return {
    tool,
    panel,
    compare: !!(compare && enabled && mask),
    sculpt,
    close: () => {
      toggle(null);
      original(false);
    },
  };
}

// Work in the rest surface's width/depth coordinates. Ray hits are on the
// deformed mesh, so interpolate the original triangle by barycentric position.
export function ReliefBrush({ rig, tool }: { rig: Rig; tool: Tool }) {
  const { camera, gl, invalidate } = useThree();
  const sculpting = !!tool.sculpt;
  const latest = useRef(tool);
  const redraw = useRef<() => void>(null);
  useLayoutEffect(() => {
    latest.current = tool;
  }, [tool]);
  useLayoutEffect(() => {
    redraw.current?.();
    invalidate();
  }, [tool.mask, tool.show, invalidate]);
  const refresh = useRef<() => void>(null);
  useFrame(() => refresh.current?.());
  useLayoutEffect(() => {
    const canvas = gl.domElement,
      root = rig.nodes.get(tool.seat),
      box = rig.bounds(tool.seat);
    if (!root || !box) return;
    const dims = box.getSize(new T.Vector3());
    if (dims.z <= 0 || dims.x <= 0 || dims.y <= 0) return;
    const parts = [...rig.surfaces.keys()];
    const material = new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      toneMapped: false,
    });
    const top = sculpting ? new Float32Array(side * side) : undefined;
    const layers = new Map<T.Mesh, { uv: T.Vector3[]; overlay?: T.Mesh; colors?: T.BufferAttribute }>();
    for (const mesh of parts) {
      if (!root.getObjectById(mesh.id)) continue;
      const rest = rig.restGeometry(mesh),
        pos = rest.attributes.position;
      const uv = Array.from({ length: pos.count }, (_, i) =>
        new T.Vector3()
          .fromBufferAttribute(pos, i)
          .applyMatrix4(rig.rest.get(mesh).world)
          .sub(box.min)
          .divide(dims),
      );
      if (top) {
        rasterize(top, uv, rest.index?.array ?? null);
        layers.set(mesh, { uv });
        continue;
      }
      const g = new T.BufferGeometry();
      const colors = new T.BufferAttribute(new Float32Array(pos.count * 4), 4);
      g.setAttribute('color', colors);
      g.setAttribute('position', mesh.geometry.attributes.position);
      g.setIndex(rest.index);
      const overlay = new T.Mesh(g, material);
      overlay.renderOrder = 4;
      overlay.raycast = () => {};
      overlay.frustumCulled = false;
      mesh.add(overlay);
      layers.set(mesh, { uv, overlay, colors });
    }
    const circle = document.createElement('div');
    circle.className = 'brush-ring relief-ring';
    canvas.parentElement.appendChild(circle);
    const ray = new T.Raycaster(),
      mouse = new T.Vector2();
    function hit(e: PointerEvent) {
      const r = canvas.getBoundingClientRect();
      mouse.set((2 * (e.clientX - r.left)) / r.width - 1, 1 - (2 * (e.clientY - r.top)) / r.height);
      ray.setFromCamera(mouse, camera);
      const nearest = ray.intersectObjects(parts, false).find((hit) => {
        for (let n = hit.object; n; n = n.parent) if (!n.visible) return false;
        return true;
      });
      if (!nearest?.face) return;
      const mesh = nearest.object as T.Mesh,
        layer = layers.get(mesh);
      if (!layer) return;
      const { a, b, c } = nearest.face,
        positions = mesh.geometry.attributes.position;
      const v = (i: number) => new T.Vector3().fromBufferAttribute(positions, i);
      const local = mesh.worldToLocal(nearest.point.clone());
      const bary = T.Triangle.getBarycoord(local, v(a), v(b), v(c), new T.Vector3());
      if (!bary) return;
      const p = layer.uv[a]
        .clone()
        .multiplyScalar(bary.x)
        .addScaledVector(layer.uv[b], bary.y)
        .addScaledVector(layer.uv[c], bary.z);
      if (p.y < (sculpting ? 0.48 : 0.4)) return;
      const cam = camera as T.PerspectiveCamera;
      const pixel =
        (2 * nearest.distance * Math.tan((cam.fov * Math.PI) / 360)) /
        (r.height * cam.zoom * rig.root.scale.x);
      return { x: p.x, z: p.z, r: pixel * latest.current.radius };
    }
    let original: number[], draft: number[] | undefined, last: ReturnType<typeof hit>;
    let targets: number[] | undefined;
    function draw() {
      if (sculpting) {
        rig.sculptPreview = draft ? { seat: tool.seat, shape: draft.slice() } : undefined;
        invalidate();
        return;
      }
      const { show, mask } = latest.current;
      for (const { overlay, uv, colors } of layers.values()) {
        overlay.visible = show || !!draft;
        if (!overlay.visible) continue;
        for (let i = 0; i < uv.length; i++) {
          const { x, y, z } = uv[i];
          const a = suppression(draft ?? mask, x, z) * T.MathUtils.smoothstep(y, 0.38, 0.78);
          colors.setXYZW(i, 0.005, 0.52, 0.42, 0.84 * a);
        }
        colors.needsUpdate = true;
      }
      invalidate();
    }
    redraw.current = draw;
    refresh.current = sculpting
      ? null
      : () => {
          for (const [mesh, { overlay }] of layers) {
            const pos = mesh.geometry.attributes.position;
            if (overlay.geometry.attributes.position !== pos) overlay.geometry.setAttribute('position', pos);
          }
        };
    function dab(p: NonNullable<typeof last>) {
      const { erase, strength, sculpt } = latest.current;
      if (sculpt && !targets) targets = sculptTargets(top, original, dims, p.r, sculpt);
      const edge = side - 1;
      for (let i = 0; i < draft.length; i++) {
        const d = Math.hypot(
          ((i % side) / edge - p.x) * dims.x,
          (Math.floor(i / side) / edge - p.z) * dims.z,
        );
        if (d >= p.r) continue;
        const w = ((1 - T.MathUtils.smoothstep(d / p.r, 0.12, 1)) * strength) / 100;
        const target = targets ? targets[i] : erase ? 0 : 100;
        const value = Math.round(original[i] + (target - original[i]) * w);
        draft[i] = target < original[i] ? Math.min(value, draft[i]) : Math.max(value, draft[i]);
      }
    }
    function move(e: PointerEvent) {
      const { radius, erase } = latest.current;
      const rect = canvas.getBoundingClientRect();
      Object.assign(circle.style, {
        display: 'block',
        left: e.clientX - rect.left + 'px',
        top: e.clientY - rect.top + 'px',
        width: radius * 2 + 'px',
        height: radius * 2 + 'px',
        borderColor: erase ? '#ffbd78' : '#86ffdf',
      });
      if (!draft) return;
      const p = hit(e);
      if (!p) {
        last = undefined;
        return;
      }
      if (last) {
        const x = p.x - last.x,
          z = p.z - last.z;
        const count = Math.min(40, Math.ceil(Math.hypot(x * dims.x, z * dims.z) / (0.32 * p.r)));
        for (let i = 1; i < count; i++)
          dab({ x: last.x + (x * i) / count, z: last.z + (z * i) / count, r: p.r });
      }
      dab(p);
      last = p;
      draw();
    }
    function cancel() {
      draft = undefined;
      last = undefined;
      draw();
    }
    paintInputs.set(canvas, {
      stroke: (e) => !!hit(e),
      down(e) {
        targets = undefined;
        const mask = latest.current.mask;
        original = sculpting ? (Array.isArray(mask) ? mask : emptyShape()) : expandWeights(mask);
        draft = original.slice();
        last = undefined;
        move(e);
      },
      move,
      hide() {
        circle.style.display = 'none';
      },
      stop(e) {
        move(e);
        const next = draft;
        if (next?.some((v, i) => v !== original[i]))
          latest.current.apply(next.some(Boolean) ? next : undefined);
        cancel();
      },
      cancel,
    });
    draw();
    return () => {
      paintInputs.delete(canvas);
      circle.remove();
      redraw.current = null;
      refresh.current = null;
      for (const [mesh, { overlay }] of layers) {
        if (!overlay) continue;
        mesh.remove(overlay);
        overlay.geometry.deleteAttribute('position');
        overlay.geometry.setIndex(null);
        overlay.geometry.dispose();
      }
      if (sculpting) rig.sculptPreview = undefined;
      material.dispose();
      invalidate();
    };
  }, [camera, gl, rig, tool.seat, sculpting, invalidate]);
  return null;
}
