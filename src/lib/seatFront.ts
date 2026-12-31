import * as T from 'three';
import type { Binding, CushionMotion } from '../types';
import { suppression, sampleGrid, faceWeight } from './cushionWeights';

export const defaultCushion: CushionMotion = { slide: 9, rise: 18, sink: 11 };
export function cushionSettings(b: Binding) {
  return b.motion ?? (b.joints.legAngle?.front ? defaultCushion : false);
}
const smooth = T.MathUtils.smoothstep;
const v3 = () => new T.Vector3();

// Distances in the original scene, independent of the viewport, parent transforms
// and model units. The two action channels are sampled separately, even during
// simultaneous motion. The seam stays in the same rest-space frame as the pad.
export class CushionField {
  private readonly size: T.Vector3;
  private readonly center: T.Vector3;
  private readonly seamY: number;
  private readonly seamZ: number;
  private readonly transition: number;
  private readonly profile: CushionMotion | false;
  private readonly fold: boolean;
  constructor(
    readonly binding: Binding,
    private box: T.Box3,
    pad?: T.Box3,
  ) {
    const leg = binding.joints.legAngle,
      front = leg?.front;
    this.size = box.getSize(v3()).max(new T.Vector3(1e-8, 1e-8, 1e-8));
    this.center = box.getCenter(v3());
    this.profile = cushionSettings(binding);
    this.fold = !!front;
    this.seamY = front?.seamY ?? pad?.max.y ?? box.min.y;
    this.seamZ = front?.seamZ ?? Math.min(pad?.max.z ?? box.max.z, box.max.z) - this.size.z * 0.105;
    this.transition = front?.depth ?? this.size.z * 0.24;
  }
  private offset(p: T.Vector3, shape: number[]) {
    const x = (p.x - this.box.min.x) / this.size.x,
      z = (p.z - this.box.min.z) / this.size.z,
      h = (p.y - this.box.min.y) / this.size.y;
    return (sampleGrid(shape, x, z) / 10000) * this.size.y * faceWeight(x, h, z);
  }
  weights(p: T.Vector3) {
    const s = this.size;
    const t = (p.z - this.box.min.z) / s.z;
    const h = (p.y - this.box.min.y) / s.y;
    const x = ((p.x - this.center.x) * 2) / s.x;
    const surface = smooth(h, 0.14, 0.94);
    const center = 1 - 0.6 * smooth(Math.abs(x), 0.38, 1);
    const mid = smooth(t, 0.02, 0.4) * (1 - smooth(t, 0.49, 0.84));
    const front = smooth(t, 0.29, 0.79);
    const roll = smooth(t, 0.02, 0.48) * (1 - 0.8 * smooth(t, 0.71, 1));
    const high = this.fold ? this.binding.joints.legAngle.pivot[1] : this.box.max.y;
    const height = Math.max(high - this.seamY, this.transition * 0.15);
    const edge = smooth(p.z, this.seamZ - this.transition, this.seamZ);
    const w =
      edge *
      (this.fold
        ? smooth(high - p.y, -height * 0.18, height * 0.44)
        : smooth(high - p.y, height * 0.1, height));
    const k = this.profile;
    return {
      follow: this.profile || this.fold ? w : 0,
      offset: this.binding.shape ? this.offset(p, this.binding.shape) : 0,
      relief: k ? suppression(k.relief, (x + 1) * 0.5, t) * smooth(h, 0.38, 0.78) : 0,
      // For a low hinge, propagate seam displacement upwards without
      // rigidly rotating the whole foam block through the cushion.
      pinY: this.fold ? p.y : Math.min(p.y, this.seamY),
      slide: k ? s.z * k.slide * 0.01 * surface * roll : 0,
      rise: k ? s.y * k.rise * 0.01 * surface * front * (1 - 0.76 * smooth(t, 0.75, 1)) : 0,
      sink: k ? s.y * k.sink * 0.01 * surface * mid * center : 0,
    };
  }
  apply(
    p: T.Vector3,
    w: ReturnType<CushionField['weights']>,
    back: number,
    leg: number,
    delta: T.Matrix4,
    tmp: T.Vector3,
    shape = this.binding.shape,
  ) {
    // Committed shapes are sampled once per vertex. Only the live Studio
    // stroke needs a fresh lookup between pointer events.
    p.y += shape === this.binding.shape ? w.offset : this.offset(p, shape);
    const forward = back + 0.78 * leg - 0.78 * back * leg;
    const lift = leg + 0.62 * back - 0.62 * leg * back;
    const load = back + 0.48 * leg - 0.48 * leg * back;
    if (w.follow) {
      tmp.set(p.x, w.pinY, p.z).applyMatrix4(delta);
      tmp.y += p.y - w.pinY;
    }
    p.z += w.slide * forward;
    // Only attenuate upward foam displacement. Preserve the pan's glide,
    // compression, and the independent legrest attachment at the seam.
    const rise = w.rise * lift - w.sink * load;
    const originalY = p.y;
    p.y += rise;
    if (w.follow) p.lerp(tmp, w.follow);
    const available = Math.min(p.y - originalY, rise * (1 - w.follow));
    p.y -= Math.max(0, available) * w.relief;
    return p;
  }
}

// Work on private dynamic attributes only. All vertices use the original
// positions on every frame, so reversal and repeated cycles cannot accumulate drift.
export class SeatFront {
  readonly geometry: T.BufferGeometry;
  private readonly rows: ReturnType<CushionField['weights']>[] = [];
  private readonly inverse: T.Matrix4;
  private readonly last = new T.Matrix4();
  private previousBack = -1;
  private previousLeg = -1;
  private readonly correction: Float32Array;
  constructor(
    readonly source: T.BufferGeometry,
    readonly rest: T.Matrix4,
    readonly field: CushionField,
  ) {
    const p = source.attributes.position,
      v = v3();
    for (let i = 0; i < p.count; i++)
      this.rows.push(field.weights(v.fromBufferAttribute(p, i).applyMatrix4(rest)));
    this.inverse = rest.clone().invert();
    this.geometry = source.clone();
    const position = new T.BufferAttribute(new Float32Array(p.count * 3), 3).setUsage(T.DynamicDrawUsage);
    for (let i = 0; i < p.count; i++) position.setXYZ(i, p.getX(i), p.getY(i), p.getZ(i));
    this.geometry.setAttribute('position', position);
    this.geometry.setAttribute(
      'normal',
      new T.BufferAttribute(new Float32Array(p.count * 3), 3).setUsage(T.DynamicDrawUsage),
    );
    this.geometry.computeVertexNormals();
    // Preserve authored smoothing at UV splits when rebuilding the surface normals.
    const original = source.attributes.normal,
      n = this.geometry.attributes.normal;
    this.correction = new Float32Array(p.count * 3);
    if (original)
      for (let i = 0; i < p.count; i++) {
        this.correction[3 * i] = original.getX(i) - n.getX(i);
        this.correction[3 * i + 1] = original.getY(i) - n.getY(i);
        this.correction[3 * i + 2] = original.getZ(i) - n.getZ(i);
      }
  }
  private previousShape?: number[];
  update(delta: T.Matrix4, back: number, leg: number, shape = this.field.binding.shape) {
    if (
      shape === this.previousShape &&
      back === this.previousBack &&
      leg === this.previousLeg &&
      delta.equals(this.last)
    )
      return;
    this.previousShape = shape;
    this.previousBack = back;
    this.previousLeg = leg;
    this.last.copy(delta);
    const v = v3(),
      tmp = v3(),
      p = this.source.attributes.position,
      dest = this.geometry.attributes;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(this.rest);
      this.field.apply(v, this.rows[i], back, leg, delta, tmp, shape).applyMatrix4(this.inverse);
      dest.position.setXYZ(i, v.x, v.y, v.z);
    }
    dest.position.needsUpdate = true;
    this.geometry.computeVertexNormals();
    const n = dest.normal;
    for (let i = 0; i < n.count; i++) {
      v.fromBufferAttribute(n, i)
        .add(tmp.fromArray(this.correction, i * 3))
        .normalize();
      n.setXYZ(i, v.x, v.y, v.z);
    }
    n.needsUpdate = true;
    this.geometry.computeBoundingBox();
    this.geometry.computeBoundingSphere();
  }
}
