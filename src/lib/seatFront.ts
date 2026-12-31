import * as T from 'three';
import type { Joint } from '../types';

// The source GLB stays untouched. In rest space the upper seat is fixed;
// the lip closest to the legrest shares its transform, including the seam.
export class SeatFront {
  readonly geometry: T.BufferGeometry;
  private readonly rows: { i: number; weight: number }[] = [];
  private readonly inverse: T.Matrix4;
  private readonly last = new T.Matrix4();
  private ready = false;
  constructor(
    readonly source: T.BufferGeometry,
    readonly rest: T.Matrix4,
    readonly joint: Joint,
  ) {
    const { seamY, seamZ, depth } = joint.front;
    const p = source.attributes.position;
    const v = new T.Vector3();
    const height = Math.max(joint.pivot[1] - seamY, depth * 0.15);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(rest);
      const across = T.MathUtils.smoothstep(v.z, seamZ - depth, seamZ);
      const down = T.MathUtils.smoothstep(joint.pivot[1] - v.y, -height * 0.18, height * 0.44);
      if (across * down > 0) this.rows.push({ i, weight: across * down });
    }
    this.inverse = rest.clone().invert();
    this.geometry = source.clone();
    // A private buffer also supports interleaved and quantized input meshes.
    for (const key of ['position', 'normal']) {
      const input = source.attributes[key];
      if (!input) continue;
      const attr = new T.BufferAttribute(new Float32Array(input.count * 3), 3).setUsage(T.DynamicDrawUsage);
      for (let i = 0; i < input.count; i++) attr.setXYZ(i, input.getX(i), input.getY(i), input.getZ(i));
      this.geometry.setAttribute(key, attr);
    }
  }
  update(delta: T.Matrix4) {
    if (this.ready && delta.equals(this.last)) return;
    this.ready = true;
    this.last.copy(delta);
    const local = this.inverse.clone().multiply(delta).multiply(this.rest);
    const normals = new T.Matrix3().getNormalMatrix(local);
    const v = new T.Vector3(),
      moved = new T.Vector3();
    const src = this.source.attributes,
      dest = this.geometry.attributes;
    for (const { i, weight } of this.rows) {
      v.fromBufferAttribute(src.position, i);
      v.lerp(moved.copy(v).applyMatrix4(local), weight);
      dest.position.setXYZ(i, v.x, v.y, v.z);
      if (src.normal) {
        v.fromBufferAttribute(src.normal, i);
        v.lerp(moved.copy(v).applyMatrix3(normals), weight).normalize();
        dest.normal.setXYZ(i, v.x, v.y, v.z);
      }
    }
    dest.position.needsUpdate = true;
    if (dest.normal) dest.normal.needsUpdate = true;
    this.geometry.computeBoundingBox();
    this.geometry.computeBoundingSphere();
  }
}
