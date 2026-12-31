import { Vector3 } from 'three';
import { faceWeight, side, shapeLimit } from '../lib/cushionWeights';

export type SculptMode = 'flatten' | 'smooth' | 'restore';
const edge = side - 1;
export const emptyShape = () => Array<number>(side * side).fill(0);

// Rasterize the highest rest triangle at each sample. A vertex average would
// overweight dense stitches and leave holes in sparsely tessellated panels.
export function rasterize(top: Float32Array, uv: Vector3[], index: ArrayLike<number> | null) {
  const count = index?.length ?? uv.length;
  for (let i = 0; i + 2 < count; i += 3) {
    const a = uv[index ? index[i] : i],
      b = uv[index ? index[i + 1] : i + 1],
      c = uv[index ? index[i + 2] : i + 2];
    const bx = b.x - a.x,
      bz = b.z - a.z,
      cx = c.x - a.x,
      cz = c.z - a.z;
    const det = bx * cz - bz * cx;
    if (Math.abs(det) < 1e-12) continue;
    const x0 = Math.max(0, Math.ceil(edge * Math.min(a.x, b.x, c.x))),
      x1 = Math.min(edge, Math.floor(edge * Math.max(a.x, b.x, c.x))),
      z0 = Math.max(0, Math.ceil(edge * Math.min(a.z, b.z, c.z))),
      z1 = Math.min(edge, Math.floor(edge * Math.max(a.z, b.z, c.z)));
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x / edge - a.x,
          dz = z / edge - a.z;
        const u = (dx * cz - dz * cx) / det,
          v = (dz * bx - dx * bz) / det;
        if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue;
        const j = z * side + x;
        top[j] = Math.max(top[j], a.y + u * (b.y - a.y) + v * (c.y - a.y));
      }
    }
  }
}

// Fit a local plane to the surrounding upholstery by weighted least squares.
// Evaluate its height at the brush sample, so even a sloping cushion stays
// flat near an asymmetric boundary. Freeze these targets for the whole stroke.
export function sculptTargets(
  top: Float32Array,
  offsets: number[],
  dims: Vector3,
  radius: number,
  mode: SculptMode,
) {
  if (mode === 'restore') return emptyShape();
  const dx = dims.x / edge,
    dz = dims.z / edge;
  const r = Math.min(
    Math.min(dims.x, dims.z) * 0.42,
    Math.max(Math.max(dx, dz) * 2.5, radius * (mode === 'flatten' ? 1.35 : 0.82)),
  );
  const rx = Math.min(edge, Math.floor(r / dx)),
    rz = Math.min(edge, Math.floor(r / dz));
  const weights = top.map((y, i) => faceWeight((i % side) / edge, y, Math.floor(i / side) / edge));
  const heights = top.map((y, i) => y + (offsets[i] * weights[i]) / 10000);
  return offsets.map((offset, i) => {
    const x = i % side,
      z = Math.floor(i / side);
    if (!weights[i]) return offset;
    let sw = 0,
      sx = 0,
      sz = 0,
      sy = 0,
      xx = 0,
      xz = 0,
      zz = 0,
      xy = 0,
      zy = 0;
    for (let b = Math.max(-rz, -z); b <= Math.min(rz, edge - z); b++) {
      for (let a = Math.max(-rx, -x); a <= Math.min(rx, edge - x); a++) {
        const u = (a * dx) / r,
          v = (b * dz) / r,
          k = 1 - u * u - v * v;
        if (k <= 0) continue;
        const j = i + b * side + a;
        const w = k * k * weights[j];
        if (!w) continue;
        const h = heights[j] - heights[i];
        sw += w;
        sx += w * u;
        sz += w * v;
        sy += w * h;
        xx += w * u * u;
        xz += w * u * v;
        zz += w * v * v;
        xy += w * u * h;
        zy += w * v * h;
      }
    }
    const A = xx * zz - xz * xz,
      B = sz * xz - sx * zz,
      C = sx * xz - sz * xx;
    const det = sw * A + sx * B + sz * C;
    if (det < 1e-8) return offset;
    const change = (sy * A + xy * B + zy * C) / det;
    const next = offset + Math.round(10000 * (mode === 'flatten' ? Math.min(0, change) : change));
    return Math.max(-shapeLimit, Math.min(shapeLimit, next));
  });
}
