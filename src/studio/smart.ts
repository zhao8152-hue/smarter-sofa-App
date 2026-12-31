import * as T from 'three';

export type Scope = 'small' | 'normal' | 'wide';
type Graph = { adjacent: Int32Array; normals: Float32Array; bend: Float32Array };
const cache = new WeakMap<T.BufferGeometry, Graph>();
const cosine = (degrees: number) => Math.cos((degrees * Math.PI) / 180);
// Pair triangles across edges only. Do not jump across a corner, an open
// boundary, a UV split, a non-manifold edge or a different material group.
function graph(g: T.BufferGeometry): Graph {
  const found = cache.get(g);
  if (found) return found;
  const p = g.attributes.position,
    uv = g.attributes.uv;
  const length = g.index?.count ?? p.count;
  const adjacent = new Int32Array(length).fill(-1),
    normals = new Float32Array(length),
    bend = new Float32Array(length);
  const vertices = new Uint32Array(length),
    welded = new Map<string, number>();
  const edges = new Map<number, number>(),
    groups = new Int32Array(length / 3);
  for (const { start, count, materialIndex } of g.groups)
    groups.fill(materialIndex, start / 3, (start + count) / 3);
  for (let i = 0; i < length; i++) {
    if (g.index) vertices[i] = g.index.getX(i);
    else {
      const key =
        p.getX(i) + ',' + p.getY(i) + ',' + p.getZ(i) + (uv ? ',' + uv.getX(i) + ',' + uv.getY(i) : '');
      if (!welded.has(key)) welded.set(key, i);
      vertices[i] = welded.get(key)!;
    }
  }
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    n = new T.Vector3();
  for (let i = 0; i < length; i += 3) {
    a.fromBufferAttribute(p, vertices[i]);
    b.fromBufferAttribute(p, vertices[i + 1]);
    c.fromBufferAttribute(p, vertices[i + 2]);
    T.Triangle.getNormal(a, b, c, n).toArray(normals, i);
    if (!n.lengthSq()) continue;
    for (let k = 0; k < 3; k++) {
      const e = i + k,
        v = vertices[e],
        u = vertices[i + ((k + 1) % 3)];
      const key = Math.min(v, u) * p.count + Math.max(v, u),
        prev = edges.get(key);
      if (prev == null) {
        edges.set(key, e);
        continue;
      }
      if (prev < 0) {
        const first = ~prev;
        if (adjacent[first] >= 0) adjacent[adjacent[first]] = -1;
        adjacent[first] = -1;
        continue;
      }
      edges.set(key, ~prev);
      if (vertices[prev] === v || groups[Math.floor(prev / 3)] !== groups[i / 3]) continue;
      adjacent[prev] = e;
      adjacent[e] = prev;
      const j = prev - (prev % 3);
      const cost = 1 - Math.min(1, n.dot(a.fromArray(normals, j)));
      // A concave fold is more likely to be a gap between cushions than a crown.
      b.fromBufferAttribute(p, vertices[i + ((k + 2) % 3)]);
      c.fromBufferAttribute(p, v);
      bend[prev] = bend[e] = cost * (a.dot(b.sub(c)) > 0 ? 1.65 : 1);
    }
  }
  const result = { adjacent, normals, bend };
  cache.set(g, result);
  return result;
}
const limits = {
  small: { edge: 18, turn: 45, budget: 0.13 },
  normal: { edge: 40, turn: 66, budget: 0.58 },
  wide: { edge: 48, turn: 82, budget: 0.75 },
};

// Surface growth uses a bounded accumulated curvature cost. A rounded crease
// can consist of several small turns, none of them sharp enough by itself.
export function smartRegion(mesh: T.Mesh, seed: number, ray: T.Vector3, scope: Scope = 'normal') {
  const { adjacent, normals, bend } = graph(mesh.geometry);
  const { edge, turn, budget } = limits[scope],
    sharp = 1 - cosine(edge),
    minDot = cosine(turn);
  const dir = ray.clone().transformDirection(mesh.matrixWorld.clone().invert());
  const origin = new T.Vector3().fromArray(normals, seed * 3),
    n = new T.Vector3();
  const side = Math.sign(origin.dot(dir)) || 1;
  const distance = new Float64Array(normals.length / 3).fill(Infinity);
  const queued = new Uint8Array(distance.length);
  const queue = [seed],
    result = [seed];
  distance[seed] = 0;
  queued[seed] = 1;
  for (let at = 0; at < queue.length; at++) {
    const face = queue[at];
    queued[face] = 0;
    for (let j = face * 3; j < face * 3 + 3; j++) {
      if (adjacent[j] === -1 || bend[j] > sharp) continue;
      const next = Math.floor(adjacent[j] / 3);
      const d = distance[face] + bend[j];
      if (d >= distance[next] - 1e-8 || d > budget) continue;
      n.fromArray(normals, next * 3);
      if (n.dot(origin) < minDot || n.dot(dir) * side <= 0) continue;
      if (!Number.isFinite(distance[next])) result.push(next);
      distance[next] = d;
      if (!queued[next]) {
        queue.push(next);
        queued[next] = 1;
      }
    }
  }
  return result;
}
