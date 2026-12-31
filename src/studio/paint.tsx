import { useLayoutEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as T from 'three';
import { smartRegion, type Scope } from './smart';
import type { Rig } from './binding';
import type { Masks } from './reduce';
export type Tool = 'smart' | 'brush' | 'fill' | 'erase';
export type SplitPick = {
  mesh: number;
  groups?: import('./split').Partition;
  subtract: boolean;
  action: 'island' | 'box' | 'surface' | 'brush' | 'erase' | 'fill';
  preview: boolean;
  snap: boolean;
  isolate: boolean;
};
export type PaintState = {
  split?: React.RefObject<SplitPick>;
  masks: Masks;
  settings: React.RefObject<{ tool: Tool; weight: number; radius: number; scope: Scope; clip: boolean }>;
  begin: () => void;
  rollback: () => void;
  changed: () => void;
  revision: number;
};
export type PaintInput = {
  stroke: (e: PointerEvent) => boolean;
  down: (e: PointerEvent) => void;
  move: (e: PointerEvent) => void;
  stop: (e: PointerEvent) => void;
  hide: () => void;
  cancel: () => void;
};
export const paintInputs = new WeakMap<HTMLCanvasElement, PaintInput>();

export const faces = (g: T.BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3;
export function countFaces(rig: Rig) {
  const unique = new Map<string, number>();
  for (const [mesh, key] of rig.surfaces) unique.set(key, faces(mesh.geometry));
  return [...unique.values()].reduce((a, b) => a + b, 0);
}

// Keep weight colors on a separate non-indexed layer. The source normals,
// UVs, materials and per-vertex colors never receive paint data.
function layer(mesh: T.Mesh) {
  const g = mesh.geometry;
  const positions = new Float32Array(faces(g) * 9),
    colors = new Float32Array(faces(g) * 12);
  const a = g.attributes.position;
  for (let i = 0; i < positions.length / 3; i++) {
    const j = g.index ? g.index.getX(i) : i;
    positions[i * 3] = a.getX(j);
    positions[i * 3 + 1] = a.getY(j);
    positions[i * 3 + 2] = a.getZ(j);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.BufferAttribute(colors, 4));
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
  });
  const overlay = new T.Mesh(geometry, material);
  overlay.raycast = () => {};
  overlay.renderOrder = 3;
  mesh.add(overlay);
  const low = new T.Color('#47d7ba'),
    high = new T.Color('#ff7337'),
    color = new T.Color();
  return {
    draw(mask?: Uint8Array, preview?: number[]) {
      if (!mask) colors.fill(0);
      else
        for (let f = 0; f < mask.length; f++) {
          const w = mask[f] / 100;
          color.copy(low).lerp(high, w);
          for (let j = f * 12; j < f * 12 + 12; j += 4) {
            colors[j] = color.r;
            colors[j + 1] = color.g;
            colors[j + 2] = color.b;
            colors[j + 3] = w ? 0.52 + 0.34 * w : 0;
          }
        }
      if (preview)
        for (const f of preview)
          for (let j = f * 12; j < f * 12 + 12; j += 4) {
            colors[j] = 0.025;
            colors[j + 1] = 0.75;
            colors[j + 2] = 0.85;
            colors[j + 3] = 0.62;
          }
      geometry.attributes.color.needsUpdate = true;
    },
    dispose() {
      overlay.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

// Reuse adjacency across strokes. The cache is released with the source geometry.
type Topology = { vertices: Uint32Array; adjacent: Map<number, number[]> };
const cache = new WeakMap<T.BufferGeometry, Topology>();
function topology(g: T.BufferGeometry) {
  const old = cache.get(g);
  if (old) return old;
  const vertices = new Uint32Array(faces(g) * 3),
    adjacent = new Map<number, number[]>();
  const p = g.attributes.position,
    welded = new Map<string, number>();
  for (let i = 0; i < vertices.length; i++) {
    let id = g.index?.getX(i);
    if (id == null) {
      const key = p.getX(i) + ',' + p.getY(i) + ',' + p.getZ(i);
      if (!welded.has(key)) welded.set(key, i);
      id = welded.get(key)!;
    }
    vertices[i] = id;
    if (!adjacent.has(id)) adjacent.set(id, []);
    adjacent.get(id)!.push(Math.floor(i / 3));
  }
  const data = { vertices, adjacent };
  cache.set(g, data);
  return data;
}
// Flood only adjacent, camera-facing triangles around the hit. A brush stroke
// on the front should not paint the rear of a thin backrest.
export function region(mesh: T.Mesh, face: number, hit: T.Vector3, radius: number, ray: T.Vector3) {
  const g = mesh.geometry,
    p = g.attributes.position;
  const ids = (i: number) => (g.index ? g.index.getX(i) : i);
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    v = new T.Vector3();
  const result: number[] = [];
  const dir = ray.clone().transformDirection(mesh.matrixWorld.clone().invert());
  const { adjacent, vertices } = topology(g);
  const tri = new T.Triangle(a, b, c);
  const sign = (() => {
    a.fromBufferAttribute(p, ids(face * 3));
    b.fromBufferAttribute(p, ids(face * 3 + 1));
    c.fromBufferAttribute(p, ids(face * 3 + 2));
    return Math.sign(tri.getNormal(v).dot(dir)) || 1;
  })();
  const todo = new Set([face]),
    seen = new Set<number>();
  for (const f of todo) {
    const i = f * 3;
    a.fromBufferAttribute(p, ids(i));
    b.fromBufferAttribute(p, ids(i + 1));
    c.fromBufferAttribute(p, ids(i + 2));
    if (f !== face) {
      if (tri.getNormal(v).dot(dir) * sign <= 0) continue;
      tri.getMidpoint(v).applyMatrix4(mesh.matrixWorld);
      if (v.distanceToSquared(hit) > radius * radius) continue;
    }
    result.push(f);
    for (let j = i; j < i + 3; j++) {
      const k = vertices[j];
      if (seen.has(k)) continue;
      seen.add(k);
      for (const next of adjacent.get(k)!) todo.add(next);
    }
  }
  return result;
}

export function Brush({ rig, paint, wire }: { rig: Rig; paint?: PaintState; wire: boolean }) {
  const { gl, camera, invalidate } = useThree();
  useLayoutEffect(() => {
    if (!wire) return;
    const surface = new T.MeshStandardMaterial({
      color: '#cedfdb',
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
      side: T.DoubleSide,
    });
    const lines = new T.MeshBasicMaterial({
      color: '#103f39',
      wireframe: true,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    });
    const saved = new Map<T.Mesh, T.Material | T.Material[]>(),
      overlays: T.Mesh[] = [];
    for (const mesh of rig.surfaces.keys()) {
      saved.set(mesh, mesh.material);
      mesh.material = surface;
      const grid = new T.Mesh(mesh.geometry, lines);
      grid.raycast = () => {};
      mesh.add(grid);
      overlays.push(grid);
    }
    invalidate();
    return () => {
      for (const [mesh, material] of saved) mesh.material = material;
      for (const grid of overlays) grid.removeFromParent();
      surface.dispose();
      lines.dispose();
      invalidate();
    };
  }, [rig, wire, invalidate]);
  useLayoutEffect(() => {
    if (!paint) return;
    const canvas = gl.domElement;
    const layers = new Map<T.Mesh, ReturnType<typeof layer>>();
    const surfaces = [...rig.surfaces.keys()];
    if (paint.split?.current.isolate) {
      const restore: (() => void)[] = [];
      for (const m of surfaces) {
        const mask = paint.masks.get(rig.surfaces.get(m)!);
        if (!mask?.some(Boolean)) {
          const old = m.layers.mask;
          m.layers.disableAll();
          restore.push(() => {
            m.layers.mask = old;
          });
          continue;
        }
        const original = m.geometry,
          cut = new T.BufferGeometry();
        for (const [name, attr] of Object.entries(original.attributes)) cut.setAttribute(name, attr);
        const subset: number[] = [];
        for (let f = 0; f < mask.length; f++)
          if (mask[f]) for (let j = f * 3; j < f * 3 + 3; j++) subset.push(original.index?.getX(j) ?? j);
        cut.setIndex(subset);
        m.geometry = cut;
        restore.push(() => {
          m.geometry = original;
          cut.dispose();
        });
      }
      invalidate();
      return () => {
        for (const restoreMesh of restore) restoreMesh();
        invalidate();
      };
    }
    const draw = (key: string, preview?: number[]) => {
      for (const mesh of surfaces) {
        if (rig.surfaces.get(mesh) !== key) continue;
        if (!layers.has(mesh)) layers.set(mesh, layer(mesh));
        layers.get(mesh)!.draw(paint.masks.get(key), preview);
      }
      invalidate();
    };
    for (const k of paint.masks.keys()) draw(k);
    if (paint.split?.current.preview)
      return () => {
        for (const l of layers.values()) l.dispose();
        invalidate();
      };
    const marquee = document.createElement('div');
    marquee.className = 'cut-marquee';
    canvas.parentElement!.appendChild(marquee);
    let start: { x: number; y: number } | undefined;
    const allowed = (key: string) => !paint.split || key.startsWith(paint.split.current.mesh + ':');
    function setFaces(key: string, mask: Uint8Array) {
      paint.masks.set(key, mask);
      draw(key);
    }
    function island(key: string, face: number) {
      const split = paint.split.current;
      const selected = split.groups?.ids.get(key)?.[face];
      if (selected == null) return;
      paint.begin();
      for (const [id, labels] of split.groups.ids) {
        const mask = paint.masks.get(id) ?? new Uint8Array(labels.length);
        for (let i = 0; i < labels.length; i++)
          if (labels[i] === selected) mask[i] = split.subtract ? 0 : 100;
        setFaces(id, mask);
      }
      paint.changed();
    }
    function rectangle(e: PointerEvent, commit: boolean) {
      if (!start) return;
      const rect = canvas.getBoundingClientRect();
      const left = Math.min(start.x, e.clientX) - rect.left,
        top = Math.min(start.y, e.clientY) - rect.top;
      const width = Math.abs(start.x - e.clientX),
        height = Math.abs(start.y - e.clientY);
      if (!commit) {
        Object.assign(marquee.style, {
          display: 'block',
          left: left + 'px',
          top: top + 'px',
          width: width + 'px',
          height: height + 'px',
        });
        return;
      }
      if (width < 3 || height < 3) return;
      paint.begin();
      const v = new T.Vector3(),
        a = new T.Vector3();
      const { snap, groups, subtract } = paint.split.current;
      const hits = snap && groups.counts.length > 1 ? new Uint32Array(groups.counts.length) : null;
      for (const m of surfaces) {
        const key = rig.surfaces.get(m)!;
        if (!allowed(key)) continue;
        const g = m.geometry,
          p = g.attributes.position;
        const mask = paint.masks.get(key) ?? new Uint8Array(faces(g));
        for (let f = 0; f < mask.length; f++) {
          v.set(0, 0, 0);
          for (let i = f * 3; i < f * 3 + 3; i++) v.add(a.fromBufferAttribute(p, g.index?.getX(i) ?? i));
          v.divideScalar(3).applyMatrix4(m.matrixWorld).project(camera);
          const x = ((v.x + 1) * rect.width) / 2,
            y = ((1 - v.y) * rect.height) / 2;
          if (v.z >= -1 && v.z <= 1 && x >= left && x <= left + width && y >= top && y <= top + height) {
            if (hits) hits[groups.ids.get(key)[f]]++;
            else mask[f] = subtract ? 0 : 100;
          }
        }
        if (!hits) setFaces(key, mask);
      }
      if (hits)
        for (const [key, labels] of groups.ids) {
          const mask = paint.masks.get(key) ?? new Uint8Array(labels.length);
          for (let f = 0; f < mask.length; f++) {
            const group = labels[f];
            if (hits[group] * 2 >= groups.counts[group]) mask[f] = subtract ? 0 : 100;
          }
          setFaces(key, mask);
        }
      paint.changed();
    }
    let pointer = -1,
      frame = 0,
      pending: PointerEvent | undefined,
      started = false;
    const ray = new T.Raycaster(),
      mouse = new T.Vector2();
    const circle = document.createElement('div');
    circle.className = 'brush-ring';
    canvas.parentElement!.appendChild(circle);
    const tip = document.createElement('div');
    tip.className = 'area-tip';
    canvas.parentElement!.appendChild(tip);
    type Picked = { mesh: T.Mesh; key: string; face: number; scope: Scope; selection: number[] };
    let hover: Picked | undefined, boundary: { mesh: T.Mesh; ids: Set<number> } | undefined;
    function clearHover() {
      if (hover) draw(hover.key);
      hover = undefined;
      tip.style.display = 'none';
    }
    function hitAt(e: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      mouse.set(
        (2 * (e.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (e.clientY - rect.top)) / rect.height,
      );
      if (Math.abs(mouse.x) > 1 || Math.abs(mouse.y) > 1) return;
      ray.setFromCamera(mouse, camera);
      return ray.intersectObjects(surfaces, false)[0];
    }
    function sample(e: PointerEvent, commit = false) {
      const hit = hitAt(e);
      const { tool, weight, radius, scope, clip } = paint.settings.current;
      if (!hit || hit.faceIndex == null) {
        clearHover();
        return;
      }
      const mesh = hit.object as T.Mesh,
        key = rig.surfaces.get(mesh)!,
        face = hit.faceIndex;
      if (!allowed(key)) {
        clearHover();
        return;
      }
      if (paint.split?.current.action === 'island') {
        if (!started) {
          started = true;
          island(key, face);
        }
        return;
      }
      const value = paint.split?.current.subtract ? 0 : weight;
      let selected: number[] | undefined;
      if (tool === 'smart') {
        if (hover?.mesh === mesh && hover.face === face && hover.scope === scope) selected = hover.selection;
        else {
          selected = smartRegion(mesh, face, ray.ray.direction, scope);
          if (hover && hover.key !== key) clearHover();
          if (!commit) draw(key, selected);
          hover = { mesh, key, face, scope, selection: selected };
        }
        if (!commit) {
          const rect = canvas.getBoundingClientRect();
          tip.textContent = '选区 · ' + selected.length.toLocaleString('en-US') + ' 面';
          Object.assign(tip.style, {
            display: 'block',
            left: Math.max(72, Math.min(rect.width - 72, e.clientX - rect.left)) + 'px',
            top: Math.max(12, e.clientY - rect.top - 50) + 'px',
          });
          return;
        }
        hover = undefined;
        tip.style.display = 'none';
      } else if (tool !== 'fill') {
        if (clip && !boundary)
          boundary = { mesh, ids: new Set(smartRegion(mesh, face, ray.ray.direction, scope)) };
        if (boundary && mesh !== boundary.mesh) return;
        const px =
          (2 * Math.tan(((camera as T.PerspectiveCamera).fov * Math.PI) / 360) * hit.distance) /
          (canvas.getBoundingClientRect().height * (camera as T.PerspectiveCamera).zoom);
        selected = region(mesh, face, hit.point, px * radius, ray.ray.direction);
        if (boundary) selected = selected.filter((f) => boundary!.ids.has(f));
        if (!selected.length) return;
      }
      const mask = paint.masks.get(key) ?? new Uint8Array(faces(mesh.geometry));
      if (!started) {
        paint.begin();
        started = true;
      }
      if (tool === 'fill') mask.fill(value);
      else for (const f of selected!) mask[f] = tool === 'erase' ? 0 : value;
      paint.masks.set(key, mask);
      draw(key);
      paint.changed();
    }
    function cursor(e: PointerEvent) {
      const r = canvas.getBoundingClientRect(),
        s = paint.settings.current;
      const size = s.tool === 'smart' || s.tool === 'fill' ? 14 : s.radius * 2;
      Object.assign(circle.style, {
        display: 'block',
        width: size + 'px',
        height: size + 'px',
        left: e.clientX - r.left + 'px',
        top: e.clientY - r.top + 'px',
      });
    }
    function down(e: PointerEvent) {
      if (!e.isPrimary || e.button !== 0 || pointer !== -1) return;
      cancelAnimationFrame(frame);
      frame = 0;
      pending = undefined;
      pointer = e.pointerId;
      started = false;
      boundary = undefined;
      if (paint.split?.current.action === 'box') {
        start = { x: e.clientX, y: e.clientY };
        return;
      }
      cursor(e);
      sample(e);
    }
    function flush() {
      frame = 0;
      if (pending && (pointer !== -1 || paint.settings.current.tool === 'smart')) sample(pending);
      pending = undefined;
    }
    function move(e: PointerEvent) {
      if (!e.isPrimary) return;
      if (paint.split?.current.action === 'box') {
        if (start) rectangle(e, false);
        circle.style.display = 'none';
        return;
      }
      cursor(e);
      const tool = paint.settings.current.tool;
      if (tool === 'fill' || (pointer !== e.pointerId && tool !== 'smart')) return;
      pending = e;
      if (!frame) frame = requestAnimationFrame(flush);
    }
    function stop(e: PointerEvent) {
      if (pointer !== e.pointerId) return;
      cancelAnimationFrame(frame);
      frame = 0;
      if (start) {
        if (e.type === 'pointerup') rectangle(e, true);
        start = undefined;
        marquee.style.display = 'none';
      } else if (e.type === 'pointerup') {
        if (paint.settings.current.tool === 'smart') sample(e, true);
        else flush();
      }
      pointer = -1;
      pending = undefined;
      boundary = undefined;
      hide();
    }
    function hide() {
      if (pointer !== -1) return;
      cancelAnimationFrame(frame);
      frame = 0;
      pending = undefined;
      circle.style.display = 'none';
      clearHover();
    }
    paintInputs.set(canvas, {
      down,
      move,
      stop,
      hide,
      stroke(e) {
        if (paint.split?.current.action === 'box') return true;
        const { tool } = paint.settings.current;
        return (tool === 'brush' || tool === 'erase') && !!hitAt(e);
      },
      cancel() {
        pointer = -1;
        start = undefined;
        marquee.style.display = 'none';
        boundary = undefined;
        hide();
        if (started) paint.rollback();
        started = false;
      },
    });
    return () => {
      cancelAnimationFrame(frame);
      marquee.remove();
      tip.remove();
      circle.remove();
      paintInputs.delete(canvas);
      for (const l of layers.values()) l.dispose();
      invalidate();
    };
  }, [rig, paint, gl, camera, invalidate]);
  return null;
}
