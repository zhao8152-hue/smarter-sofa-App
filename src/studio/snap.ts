import * as T from 'three';
import type { Rig } from './binding';
import { point } from '../lib/rig';
export const snapLabels = {
  auto: '自动贴边',
  vertex: '最近顶点',
  edge: '最近边线',
  circle: '圆孔中心',
  center: '部件中心',
  surface: '表面落点',
};
export type Snap = keyof typeof snapLabels;
const vec = () => new T.Vector3();
// Find a circular rim through the selected vertex. Require a run of at
// least six adjacent co-circular vertices to reject triangle circumcentres.
export function rim(g: T.BufferGeometry, world: T.Matrix4, id: number) {
  const pos = g.attributes.position;
  const positions: T.Vector3[] = [],
    map = new Map<string, number>(),
    ids: number[] = [],
    edges: Set<number>[] = [];
  for (let i = 0; i < pos.count; i++) {
    const v = vec().fromBufferAttribute(pos, i).applyMatrix4(world);
    const key = v
      .toArray()
      .map((n) => n.toPrecision(6))
      .join();
    if (!map.has(key)) {
      map.set(key, positions.length);
      positions.push(v);
      edges.push(new Set());
    }
    ids.push(map.get(key));
  }
  const at = (i: number) => ids[g.index?.getX(i) ?? i];
  for (let i = 0; i < (g.index?.count ?? pos.count); i += 3)
    for (let k = 0; k < 3; k++) {
      const a = at(i + k),
        b = at(i + ((k + 1) % 3));
      if (a !== b) {
        edges[a].add(b);
        edges[b].add(a);
      }
    }
  const root = ids[id],
    o = positions[root],
    neighbors = [...edges[root]].slice(0, 36);
  let best = 5,
    result: T.Vector3 | undefined;
  for (const i of neighbors)
    for (const j of neighbors) {
      if (i >= j) continue;
      const a = positions[i].clone().sub(o),
        b = positions[j].clone().sub(o);
      const axis = a.clone().cross(b);
      if (axis.lengthSq() < 1e-10 * a.lengthSq() * b.lengthSq()) continue;
      const center = b
        .clone()
        .cross(axis)
        .multiplyScalar(a.lengthSq())
        .addScaledVector(axis.clone().cross(a), b.lengthSq())
        .multiplyScalar(0.5 / axis.lengthSq())
        .add(o);
      axis.normalize();
      const r = center.distanceTo(o),
        eps = r * 0.003;
      const ring = new Set([root]);
      for (const k of ring)
        for (const l of edges[k]) {
          if (ring.has(l)) continue;
          const v = positions[l].clone().sub(center);
          if (Math.abs(v.dot(axis)) <= eps && Math.abs(v.length() - r) <= eps) ring.add(l);
        }
      if (ring.size > best && [...ring].every((k) => [...edges[k]].filter((t) => ring.has(t)).length >= 2)) {
        best = ring.size;
        result = center;
      }
    }
  return result;
}
export function snapHit(rig: Rig, hit: T.Intersection, mode: Snap, camera: T.Camera, w: number, h: number) {
  const mesh = hit.object as T.Mesh,
    g = mesh.geometry,
    face = hit.face;
  if (!face) return;
  const toRest = (v: T.Vector3) => point(v.applyMatrix4(rig.offset.matrixWorld.clone().invert()));
  const pos = hit.point;
  const vertices = [face.a, face.b, face.c].map((id) => ({
    id,
    v: vec().fromBufferAttribute(g.attributes.position, id).applyMatrix4(mesh.matrixWorld),
  }));
  const near = vertices.slice().sort((a, b) => a.v.distanceToSquared(pos) - b.v.distanceToSquared(pos))[0];
  const distance = (v: T.Vector3) => {
    const q = v.clone().project(camera).sub(pos.clone().project(camera));
    return Math.hypot((q.x * w) / 2, (q.y * h) / 2);
  };
  if (mode === 'center') return point(rig.bounds(rig.ids.get(mesh)).getCenter(vec()));
  if (mode === 'circle') {
    const center = rim(g, mesh.matrixWorld, near.id);
    return center && toRest(center);
  }
  if (mode === 'vertex' || (mode === 'auto' && distance(near.v) < 8)) return toRest(near.v);
  if (mode === 'surface') return toRest(pos.clone());
  const edge = vertices
    .map(({ v }, i) => new T.Line3(v, vertices[(i + 1) % 3].v).closestPointToPoint(pos, true, vec()))
    .sort((a, b) => a.distanceToSquared(pos) - b.distanceToSquared(pos))[0];
  return toRest(mode === 'auto' && distance(edge) > 10 ? pos.clone() : edge);
}
