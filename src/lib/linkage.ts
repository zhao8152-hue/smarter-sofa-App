import { Matrix4, Vector3, MathUtils } from 'three';
import type { Joint, Point } from '../types';

const vec = (p: Point) => new Vector3(...p);
const axes = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } as const;
export const axisOf = (j: Joint) => new Vector3(...(j.direction || axes[j.axis])).normalize();
export const originOf = (j: Joint) => (j.mechanism?.mode === 'four' ? j.mechanism.a : j.pivot);
const eps = 1e-9;
const arc = (x: Vector3, y: Vector3, n: Vector3) =>
  Math.atan2(n.dot(new Vector3().crossVectors(x, y)), x.dot(y));
export type Pin = 'a' | 'b' | 'c' | 'd' | 'e' | 'f';
export type PoseSample = {
  pins: Partial<Record<Pin, Vector3>>;
  matrix: Matrix4;
  angle: number;
  length: number;
};
export type Path = {
  at: (u: number) => PoseSample;
  angle: number;
  fraction: (u: number) => number;
  extension: (f: number) => number;
};
type Result = { error: string; path?: Path };

// Solve a planar slider-driven input crank. Axial pin offsets are allowed:
// each rotation preserves the coordinate parallel to the hinge axis.
function compile(j: Joint, stroke: number): Path {
  const p = j.mechanism;
  const n = axisOf(j);
  const a = vec(originOf(j)),
    e = vec(p.e),
    f0 = vec(p.f);
  const flat = (v: Vector3) => v.clone().addScaledVector(n, -v.dot(n));
  const arm = f0.clone().sub(a),
    base = e.clone().sub(a);
  const ef = f0.distanceTo(e);
  const f = flat(arm),
    g = flat(base);
  const radius = 2 * f.length() * g.length();
  const phase = arc(g, f, n);
  if (radius < eps * eps || Math.abs(Math.sin(phase)) < 1e-5)
    throw Error('推杆与主动轴共线，移动 E 或 F 避开死点');
  const four = p.mode === 'four';
  const b = four ? vec(p.b) : a,
    c0 = four ? vec(p.c) : f0,
    d0 = four ? vec(p.d) : f0;
  const plate = flat(d0.clone().sub(c0));
  const link = flat(d0.clone().sub(b));
  const l = plate.length(),
    r = link.length();
  const branch = Math.sign(n.dot(flat(b.clone().sub(c0)).cross(plate)));
  if (
    four &&
    (!branch || Math.min(l, r, flat(c0.clone().sub(a)).length(), flat(b.clone().sub(a)).length()) < eps)
  )
    throw Error('四连杆退化，请检查 A、B、C、D');
  function at(u: number): PoseSample {
    const length = ef + ((p.retract ? -1 : 1) * stroke * u) / p.units;
    const cosine = (arm.lengthSq() + base.lengthSq() - length * length) / radius;
    if (length <= 0 || Math.abs(cosine) >= 1 - 1e-9)
      throw Error('推杆超出可达长度或到达死点，请缩短行程或移动 E、F');
    const theta = Math.sign(phase) * Math.acos(cosine) - phase;
    const tip = arm.clone().applyAxisAngle(n, theta).add(a);
    const pins: PoseSample['pins'] = { a, e, f: tip };
    let angle = theta,
      from = a,
      to = a;
    if (four) {
      const c = c0.clone().sub(a).applyAxisAngle(n, theta).add(a);
      // D is the intersection of circles around C and B. Keep the side of
      // the original assembly so crossing a toggle cannot flip the plate.
      const v = flat(b.clone().sub(c)),
        dist = v.length();
      const x = (l * l + dist * dist - r * r) / (2 * dist);
      const height2 = l * l - x * x;
      if (!(dist > eps && height2 > 1e-10 * l * l))
        throw Error('连杆无法闭合或接近死点，请检查 B、C、D 和行程');
      v.divideScalar(dist);
      const next = v
        .clone()
        .multiplyScalar(x)
        .addScaledVector(new Vector3().crossVectors(n, v), branch * Math.sqrt(height2));
      angle = arc(plate, next, n);
      pins.b = b;
      pins.c = c;
      pins.d = c
        .clone()
        .add(next)
        .addScaledVector(n, n.dot(d0.clone().sub(c0)));
      from = c0;
      to = c;
    }
    const matrix = new Matrix4().makeRotationAxis(n, angle);
    matrix.setPosition(to.clone().sub(from.clone().applyAxisAngle(n, angle)));
    return { pins, matrix, angle: MathUtils.radToDeg(angle), length: length * p.units };
  }
  // The APP commands a normalized angular position. Invert a monotone
  // table for that channel; the actual rigid transforms always use the solver.
  const count = 200,
    table = new Float64Array(count + 1);
  for (let i = 0; i <= count; i++) {
    try {
      table[i] = at(i / count).angle;
      if (
        !Number.isFinite(table[i]) ||
        (i &&
          ((table[i] - table[i - 1]) * Math.sign(table[1]) <= 1e-8 || Math.abs(table[i] - table[i - 1]) > 90))
      )
        throw Error('输出角发生反转或跳变，请调整安装点');
    } catch (err) {
      throw Error(i / 2 + '% 行程 · ' + (err as Error).message);
    }
  }
  const angle = table[count];
  if (Math.abs(angle) < 0.1) throw Error('有效转角不足，请检查杆长');
  for (let i = 0; i <= count; i++) table[i] /= angle;
  table[0] = 0;
  function fraction(u: number) {
    const x = MathUtils.clamp(u, 0, 1) * count,
      i = Math.min(count - 1, Math.floor(x));
    return MathUtils.lerp(table[i], table[i + 1], x - i);
  }
  function extension(value: number) {
    let low = 0,
      high = count;
    const v = MathUtils.clamp(value, 0, 1);
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (table[mid] < v) low = mid;
      else high = mid;
    }
    return (low + (v - table[low]) / (table[high] - table[low])) / count;
  }
  return { at, angle, fraction, extension };
}

const cache = new WeakMap<Joint, { stroke: number; key: string; result: Result }>();
export function motion(j: Joint | undefined, stroke: number): Result {
  if (!j?.mechanism) return { error: '' };
  const key = JSON.stringify([j.axis, j.direction, j.pivot, j.mechanism]);
  const old = cache.get(j);
  if (old?.stroke === stroke && old.key === key) return old.result;
  let result: Result;
  try {
    result = { path: compile(j, stroke), error: '' };
  } catch (err) {
    result = { error: (err as Error).message };
  }
  cache.set(j, { stroke, key, result });
  return result;
}
