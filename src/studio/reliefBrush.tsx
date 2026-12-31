import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Brush, Eraser, Undo2, Eye, Check } from 'lucide-react';
import { useFrame, useThree } from '@react-three/fiber';
import * as T from 'three';
import type { Binding } from '../types';
import { cushionSettings } from '../lib/seatFront';
import { expandWeights, side, suppression, type Relief } from '../lib/cushionWeights';
import { paintInputs } from './paint';
import type { Rig } from './binding';

type Tool = {
  seat: string;
  radius: number;
  strength: number;
  erase: boolean;
  show: boolean;
  mask: Relief;
  apply: (mask: Relief) => void;
};

export function useRelief(
  b: Binding,
  bind: (next: Binding) => void,
  rig: Rig | undefined,
  enabled: boolean,
  start: () => void,
) {
  const [open, toggle] = useState(false),
    [radius, size] = useState(48),
    [strength, power] = useState(65);
  const [erase, restore] = useState(false),
    [show, display] = useState(true);
  const [history, remember] = useState<Relief[]>([]);
  const [compare, original] = useState(false);
  const motion = cushionSettings(b);
  const mask = motion ? motion.relief : undefined;
  const active = !!(enabled && open && motion && rig);
  useEffect(() => {
    toggle(false);
    original(false);
    remember([]);
    restore(false);
  }, [rig, b.seat, enabled]);
  useEffect(() => {
    if (!compare) return;
    const release = () => original(false);
    window.addEventListener('blur', release);
    return () => window.removeEventListener('blur', release);
  }, [compare]);
  function apply(next: Relief, undo = false) {
    if (!motion) return;
    remember((prev) => (undo ? prev.slice(0, -1) : [...prev.slice(-15), mask]));
    bind({ ...b, motion: { ...motion, relief: next } });
  }
  const tool: Tool = active ? { seat: b.seat, radius, strength, erase, show, mask, apply } : undefined;
  const panel = motion && enabled && (
    <>
      <div className="st-roles relief-actions">
        <button
          aria-pressed={active}
          onClick={() => {
            if (!active) start();
            toggle(!active);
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
          {compare ? '原始抬升' : '按住对比'}
        </button>
      </div>
      {active && (
        <div className="relief-params">
          <div className="st-roles">
            <button aria-pressed={!erase} onClick={() => restore(false)}>
              <Brush size={14} />
              减弱抬升
            </button>
            <button aria-pressed={erase} onClick={() => restore(true)}>
              <Eraser size={14} />
              恢复抬升
            </button>
          </div>
          <label>
            半径
            <input
              aria-label="形变笔刷半径"
              type="range"
              min="12"
              max="105"
              value={radius}
              onChange={(e) => size(+e.target.value)}
            />
            <output>{radius} px</output>
          </label>
          <label>
            力度
            <input
              aria-label="形变笔刷力度"
              type="range"
              min="5"
              step="5"
              max="100"
              value={strength}
              onChange={(e) => power(+e.target.value)}
            />
            <output>{strength}%</output>
          </label>
          <div className="st-roles">
            <button aria-pressed={show} onClick={() => display(!show)}>
              <Eye size={14} />
              {show ? '隐藏权重' : '显示权重'}
            </button>
            <button disabled={!history.length} onClick={() => apply(history[history.length - 1], true)}>
              <Undo2 size={14} />
              撤销
            </button>
            <button disabled={!mask} onClick={() => apply(undefined)}>
              清空
            </button>
          </div>
          <p className="st-hint">在本座坐面上轻刷。青色越深，向上抬起越少。松手应用，接缝不受影响。</p>
        </div>
      )}
    </>
  );
  return {
    tool,
    panel,
    compare: !!(compare && enabled && mask),
    close: () => {
      toggle(false);
      original(false);
    },
  };
}

// Work in the rest surface's width/depth coordinates. Ray hits are on the
// deformed mesh, so interpolate the original triangle by barycentric position.
export function ReliefBrush({ rig, tool }: { rig: Rig; tool: Tool }) {
  const { camera, gl, invalidate } = useThree();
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
    const layers = new Map<T.Mesh, { uv: T.Vector3[]; overlay: T.Mesh; colors: T.BufferAttribute }>();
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
      if (p.y < 0.4) return;
      const cam = camera as T.PerspectiveCamera;
      const pixel =
        (2 * nearest.distance * Math.tan((cam.fov * Math.PI) / 360)) /
        (r.height * cam.zoom * rig.root.scale.x);
      return { x: p.x, z: p.z, r: pixel * latest.current.radius };
    }
    let original: number[], draft: number[] | undefined, last: ReturnType<typeof hit>;
    function draw() {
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
    refresh.current = () => {
      for (const [mesh, { overlay }] of layers) {
        const pos = mesh.geometry.attributes.position;
        if (overlay.geometry.attributes.position !== pos) overlay.geometry.setAttribute('position', pos);
      }
    };
    function dab(p: NonNullable<typeof last>) {
      const { erase, strength } = latest.current;
      const edge = side - 1;
      for (let i = 0; i < draft.length; i++) {
        const d = Math.hypot(
          ((i % side) / edge - p.x) * dims.x,
          (Math.floor(i / side) / edge - p.z) * dims.z,
        );
        if (d >= p.r) continue;
        const w = ((1 - T.MathUtils.smoothstep(d / p.r, 0.12, 1)) * strength) / 100;
        const value = Math.round(original[i] + ((erase ? 0 : 100) - original[i]) * w);
        draft[i] = erase ? Math.min(value, draft[i]) : Math.max(value, draft[i]);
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
        original = expandWeights(latest.current.mask);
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
        mesh.remove(overlay);
        overlay.geometry.deleteAttribute('position');
        overlay.geometry.setIndex(null);
        overlay.geometry.dispose();
      }
      material.dispose();
      invalidate();
    };
  }, [camera, gl, rig, tool.seat, invalidate]);
  return null;
}
