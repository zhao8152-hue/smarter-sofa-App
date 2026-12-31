import type { CushionMotion } from '../types';

// A rest-space map across the cushion's width and depth. It is independent
// of GLB vertex order and can be reused after mesh reduction.
export type Relief = CushionMotion['relief'];
export const side = 49;
const edge = side - 1;
const unit = (x: number) => Math.max(0, Math.min(1, x));
function front(t: number) {
  const a = unit((t - 0.43) / 0.29);
  return 0.84 * a * a * (3 - 2 * a);
}
export function suppression(mask: Relief, x: number, t: number) {
  if (!mask) return 0;
  if (mask === 'front') return front(t);
  return sampleGrid(mask, x, t) * 0.01;
}
export function sampleGrid(mask: number[], x: number, t: number) {
  const u = unit(x) * edge,
    v = unit(t) * edge;
  const a = Math.min(edge - 1, Math.floor(u)),
    b = Math.min(edge - 1, Math.floor(v));
  const i = b * side + a;
  const row = (n: number) => mask[n] + (mask[n + 1] - mask[n]) * (u - a);
  const lo = row(i);
  return lo + (row(i + side) - lo) * (v - b);
}
export function expandWeights(mask: Relief) {
  if (Array.isArray(mask)) return mask.slice();
  return Array.from({ length: side * side }, (_, i) =>
    Math.round(100 * suppression(mask, 0, Math.floor(i / side) / edge)),
  );
}
export function mirrorWeights(mask: Relief) {
  if (!Array.isArray(mask)) return mask;
  return mirrorGrid(mask);
}
export function mirrorGrid(mask: number[]) {
  return mask.map((_, i) => mask[i + edge - 2 * (i % side)]);
}
export function validWeights(mask: unknown) {
  return (
    mask === undefined ||
    mask === 'front' ||
    (Array.isArray(mask) &&
      mask.length === side * side &&
      mask.every((x) => Number.isInteger(x) && x >= 0 && x <= 100))
  );
}

export const shapeLimit = 1800;
export function validShape(value: unknown) {
  return (
    value === undefined ||
    (Array.isArray(value) &&
      value.length === side * side &&
      value.every((x) => Number.isInteger(x) && Math.abs(x) <= shapeLimit))
  );
}
// Fade into the original side roll and keep the base and the fold seam pinned.
export function faceWeight(x: number, y: number, z: number) {
  const fade = (t: number) => {
    const u = unit(t);
    return u * u * (3 - 2 * u);
  };
  return fade((y - 0.48) / 0.32) * fade(Math.min(x, 1 - x, z, 1 - z) / 0.095);
}
