import { Vector3, MathUtils } from 'three';
import type { Joint, Mechanism, Point } from '../types';
import { axisOf } from '../lib/linkage';
import { point, vector } from '../lib/rig';

export const pinNames = {
  a: '主动轴',
  b: '从动轴',
  c: '主动臂端',
  d: '从动臂端',
  e: '推杆固定端',
  f: '推杆活动端',
};
// Illustrative cradle in a transverse plane. Scale it to the configured
// stroke, then fit F's radius to give the requested change of pin distance.
export function example(
  j: Joint,
  mode: Mechanism['mode'],
  stroke: number,
  span: number,
  units = 1000,
  leg = true,
): Mechanism {
  const n = axisOf(j);
  const up = new Vector3(0, 1, 0);
  if (Math.abs(up.dot(n)) > 0.95) up.set(0, 0, 1);
  up.addScaledVector(n, -up.dot(n)).normalize();
  const front = n
    .clone()
    .cross(up)
    .multiplyScalar(j.reverse ? 1 : -1);
  const anchor = vector(j.pivot);
  const offset = (z: number, y: number) =>
    point(
      anchor
        .clone()
        .addScaledVector(front, (z * stroke) / 160 / units)
        .addScaledVector(up, (y * stroke) / 160 / units),
    );
  const four = mode === 'four';
  const pins = four
    ? {
        a: offset(-18.1097, 58.213),
        b: offset(-55.5781, 72.3926),
        c: offset(-94.5082, -38.8025),
        d: offset(-3.54166, -19.1618),
      }
    : {};
  const origin = four ? vector(pins.a) : anchor;
  const sweep = MathUtils.degToRad(four ? 82.95458 : MathUtils.clamp(span, 5, 165));
  const phase = Math.PI / 2 - sweep / 2;
  const start = four ? -Math.PI * 0.61 : leg ? -Math.PI * 0.73 : -Math.PI * 0.35;
  const delta = (angle: number, r: number) =>
    front
      .clone()
      .multiplyScalar(Math.cos(angle) * r)
      .addScaledVector(up, Math.sin(angle) * r);
  const scale = stroke / units;
  const fixed = delta(start - phase, (1.4 * scale) / Math.sin(sweep / 2));
  let lo = 0,
    hi = (5 * scale) / Math.sin(sweep / 2);
  for (let i = 0; i < 42; i++) {
    const mid = (lo + hi) / 2;
    if (fixed.distanceTo(delta(start + sweep, mid)) - fixed.distanceTo(delta(start, mid)) < scale) lo = mid;
    else hi = mid;
  }
  return {
    mode,
    units,
    retract: false,
    ...pins,
    e: point(origin.clone().add(fixed)),
    f: point(origin.clone().add(delta(start, hi))),
  };
}

export function mirrorJoint(j: Joint, target: Joint, center: number): Joint {
  const flip = ([x, y, z]: Point): Point => [+(2 * center - x).toPrecision(8), y, z];
  const delta = ([x, y, z]: Point): Point => [-x, y, z];
  const mechanism = j.mechanism && {
    ...j.mechanism,
    nodes: j.mechanism.mode === target.mechanism?.mode ? target.mechanism.nodes : undefined,
  };
  if (mechanism)
    for (const key of Object.keys(pinNames) as (keyof typeof pinNames)[])
      if (mechanism[key]) mechanism[key] = flip(mechanism[key]);
  return {
    ...j,
    node: target.node,
    pivot: flip(j.pivot),
    grip: flip(j.grip),
    travel: delta(j.travel),
    direction: j.direction && delta(j.direction),
    reverse: j.direction || j.axis !== 'x' ? !j.reverse : j.reverse,
    mechanism,
  };
}
