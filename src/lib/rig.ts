import { axisOf, motion } from './linkage';
import { SeatFront, CushionField, cushionSettings } from './seatFront';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { motors } from '../models';
import type { Binding, ModelConfig, Point, Drive, Joint } from '../types';
import { range, type Pose } from '../control';

export const axis = { x: new T.Vector3(1, 0, 0), y: new T.Vector3(0, 1, 0), z: new T.Vector3(0, 0, 1) };
export const driveDefault: Drive = { stroke: 120, speed: 44, mid: 0.5 };
export const vector = (p: Point) => new T.Vector3(...p);
export const point = (v: T.Vector3) => v.toArray().map((x) => +x.toPrecision(6)) as Point;
export const keys = {
  headAngle: '靠背',
  legAngle: '腿托',
  neckAngle: '头枕',
  waistAngle: '腰托',
  seat: '坐垫',
  arm: '扶手',
};
export type Role = keyof typeof keys;

// Interpolate the measured angles at zero, half and full actuator extension.
export function fraction(d: Drive, u: number, j?: Joint) {
  const path = motion(j, d.stroke).path;
  if (path) return path.fraction(u);
  return u <= 0.5 ? 2 * u * d.mid : d.mid + (2 * u - 1) * (1 - d.mid);
}
export function extension(d: Drive, f: number, j?: Joint) {
  const path = motion(j, d.stroke).path;
  if (path) return path.extension(f);
  return f <= d.mid ? (0.5 * f) / d.mid : 0.5 + (0.5 * (f - d.mid)) / (1 - d.mid);
}
// The Studio sweep and the rendered model use exactly the same rest-space delta.
export function jointTransforms(j: Joint, drive: Drive, angle: number, span: number) {
  const transforms = new Map<string, T.Matrix4>();
  const p = j.mechanism;
  const path = p && motion(j, drive.stroke).path;
  if (!path || !p.nodes || !Object.values(p.nodes).some(Boolean)) {
    transforms.set(j.node, jointDelta(j, drive, angle, span));
    return transforms;
  }
  const sample = path.at(path.extension(angle / span));
  transforms.set(j.node, sample.matrix);
  // The two crank bodies rotate around fixed pins. Barrel and rod align
  // with the actuator but stay anchored to opposite ends, without scaling.
  const { input, follower, barrel, rod } = p.nodes;
  const pins = sample.pins;
  const n = axisOf(j);
  const attach = (name: string, from: T.Vector3, to: T.Vector3, q: T.Quaternion) => {
    if (name)
      transforms.set(
        name,
        new T.Matrix4()
          .makeRotationFromQuaternion(q)
          .setPosition(to.clone().sub(from.clone().applyQuaternion(q))),
      );
  };
  function crank(name: string, base: T.Vector3, start: Point, end: T.Vector3) {
    if (!name) return;
    const before = vector(start).sub(base).projectOnPlane(n);
    const after = end.clone().sub(base).projectOnPlane(n);
    const turn = Math.atan2(n.dot(before.clone().cross(after)), before.dot(after));
    attach(name, base, base, new T.Quaternion().setFromAxisAngle(n, turn));
  }
  if (p.mode === 'four') {
    crank(input, pins.a, p.c, pins.c);
    crank(follower, pins.b, p.d, pins.d);
  }
  const q = new T.Quaternion().setFromUnitVectors(
    vector(p.f).sub(pins.e).normalize(),
    pins.f.clone().sub(pins.e).normalize(),
  );
  attach(barrel, pins.e, pins.e, q);
  attach(rod, vector(p.f), pins.f, q);
  return transforms;
}
export function jointDelta(j: Joint, drive: Drive, angle: number, span: number) {
  if (j.mechanism) {
    const path = motion(j, drive.stroke).path;
    if (!path || angle === 0) return new T.Matrix4();
    return path.at(path.extension(angle / span)).matrix;
  }
  const pivot = vector(j.pivot);
  const shift = vector(j.travel).multiplyScalar(extension(drive, angle / span));
  const axis = axisOf(j);
  if (!axis.lengthSq()) return new T.Matrix4();
  return new T.Matrix4()
    .makeTranslation(shift.add(pivot))
    .multiply(new T.Matrix4().makeRotationAxis(axis, T.MathUtils.degToRad(angle) * (j.reverse ? -1 : 1)))
    .multiply(new T.Matrix4().makeTranslation(pivot.negate()));
}
export async function loadRig(bytes: ArrayBuffer) {
  return new Rig(await parseScene(bytes));
}
export async function parseScene(bytes: ArrayBuffer, identify?: (mesh: T.Mesh, key: string) => void) {
  const view = new DataView(bytes);
  if (
    bytes.byteLength < 20 ||
    view.getUint32(0, true) !== 0x46546c67 ||
    view.getUint32(4, true) !== 2 ||
    view.getUint32(8, true) !== bytes.byteLength ||
    view.getUint32(16, true) !== 0x4e4f534a
  )
    throw Error('需要完整的 GLB 2.0 文件');
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, view.getUint32(12, true))));
  if ([...(json.buffers || []), ...(json.images || [])].some((x) => x.uri != null && !/^data:/i.test(x.uri)))
    throw Error('请把材质和缓冲区嵌入 GLB');
  const manager = new T.LoadingManager();
  manager.setURLModifier((url) => {
    if (!/^(data:|blob:)/i.test(url)) throw Error('不支持外部资源');
    return url;
  });
  const gltf = await new GLTFLoader(manager).parseAsync(bytes, '');
  if (identify)
    gltf.scene.traverse((obj) => {
      const link = gltf.parser.associations.get(obj) as { meshes?: number; primitives?: number };
      if ((obj as T.Mesh).isMesh && link?.meshes != null && link.primitives != null)
        identify(obj as T.Mesh, link.meshes + ':' + link.primitives);
    });
  return gltf.scene;
}
export class Rig {
  private fields = new WeakMap<Binding, CushionField>();
  private cushions = new Map<string, { field: CushionField; delta: T.Matrix4; back: number; leg: number }>();
  private fronts = new Map<T.Mesh, SeatFront>();
  restGeometry(mesh: T.Mesh) {
    return this.fronts.get(mesh)?.source ?? mesh.geometry;
  }
  private restoreFronts(model?: ModelConfig) {
    for (const [mesh, bend] of this.fronts) {
      if (
        model &&
        model.seats.some((b) => b === bend.field.binding && this.nodes.get(b.seat)?.getObjectById(mesh.id))
      )
        continue;
      if (mesh.geometry === bend.geometry) mesh.geometry = bend.source;
      bend.geometry.dispose();
      this.fronts.delete(mesh);
    }
  }
  root = new T.Group();
  offset = new T.Group();
  nodes = new Map<string, T.Object3D>();
  ids = new Map<T.Object3D, string>();
  rest = new Map<T.Object3D, { local: T.Matrix4; world: T.Matrix4; parent: T.Matrix4; inv: T.Matrix4 }>();
  size: T.Vector3;
  scale: number;
  constructor(public scene: T.Group) {
    scene.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(scene);
    this.size = box.getSize(new T.Vector3());
    const center = box.getCenter(new T.Vector3());
    this.scale = Math.min(1.94 / this.size.x, 1.17 / this.size.y, 1.65 / this.size.z);
    if (box.isEmpty() || !Number.isFinite(this.scale) || !this.scale) throw Error('模型中没有可见几何体');
    const visit = (obj: T.Object3D, path: string): boolean => {
      let usable = !!(obj as T.Mesh).isMesh;
      obj.children.forEach((child, i) => {
        if (visit(child, path + '.' + i)) usable = true;
      });
      if (!usable || obj === scene) return usable;
      let id = obj.name || path;
      while (this.nodes.has(id)) id += '@' + path;
      this.nodes.set(id, obj);
      this.ids.set(obj, id);
      const parent = obj.parent!.matrixWorld.clone();
      this.rest.set(obj, {
        local: obj.matrix.clone(),
        world: obj.matrixWorld.clone(),
        parent,
        inv: parent.clone().invert(),
      });
      obj.matrixAutoUpdate = false;
      return true;
    };
    visit(scene, '@');
    this.root.add(this.offset);
    this.offset.add(scene);
    this.offset.position.set(-center.x, -box.min.y, -center.z);
  }
  private boxOf(id: string) {
    const node = this.nodes.get(id);
    if (!node) return;
    const box = new T.Box3();
    node.traverse((o) => {
      if (!(o instanceof T.Mesh) || !this.rest.has(o)) return;
      const g = this.restGeometry(o);
      if (!g.boundingBox) g.computeBoundingBox();
      box.union(g.boundingBox.clone().applyMatrix4(this.rest.get(o).world));
    });
    return box.isEmpty() ? undefined : box;
  }
  field(b: Binding, sculpting = false) {
    if (!sculpting && !b.shape && !cushionSettings(b) && !b.joints.legAngle?.front) return;
    let field = this.fields.get(b);
    if (!field) {
      const box = this.boxOf(b.seat);
      if (!box) return;
      field = new CushionField(b, box, this.boxOf(b.joints.legAngle?.node));
      this.fields.set(b, field);
    }
    return field;
  }
  surfacePoint(id: string, p: T.Vector3) {
    const state = this.cushions.get(id);
    if (state)
      state.field.apply(p, state.field.weights(p), state.back, state.leg, state.delta, new T.Vector3());
    return p;
  }
  pose(model: ModelConfig, poses: Pose[], yaw: number, preview?: { seat: string; shape: number[] }) {
    if (this.fronts.size) this.restoreFronts(model);
    const scale = this.scale * model.zoom;
    this.root.scale.setScalar(scale);
    this.root.rotation.y = yaw;
    this.root.position.y = 0.495 + Math.max(0, this.size.y * scale - 0.94) * 0.44 - (this.size.y * scale) / 2;
    for (const [node, r] of this.rest) node.matrix.copy(r.local);
    this.cushions.clear();
    model.seats.forEach((b, i) => {
      let back = 0,
        leg = 0,
        pad: T.Matrix4 | undefined;
      for (const k of motors) {
        const j = b.joints[k],
          drive = model.drives[k];
        if (!j || !drive) continue;
        const [min, max] = range(model, k);
        const amount = extension(drive, T.MathUtils.clamp((poses[i][k] - min) / (max - min), 0, 1), j);
        if (k === 'headAngle') back = amount;
        if (k === 'legAngle') leg = amount;
        for (const [id, delta] of jointTransforms(j, drive, poses[i][k] - min, max - min)) {
          const node = this.nodes.get(id),
            r = this.rest.get(node);
          if (r) node.matrix.copy(r.inv).multiply(delta).multiply(r.parent).multiply(r.local);
          if (k === 'legAngle' && id === j.node) pad = delta;
        }
      }
      const shape = preview?.seat === b.seat ? preview.shape : b.shape;
      const field = this.field(b, !!shape);
      if (!field) return;
      if (!cushionSettings(b)) {
        back = 0;
        if (!b.joints.legAngle?.front) {
          leg = 0;
          pad = undefined;
        }
      }
      const delta = pad ?? new T.Matrix4();
      if (back || leg || shape) this.cushions.set(b.seat, { field, delta, back, leg });
      this.nodes.get(b.seat)?.traverse((obj) => {
        if (!(obj instanceof T.Mesh) || !this.rest.has(obj)) return;
        let bend = this.fronts.get(obj);
        if (!back && !leg && !shape) {
          if (bend && obj.geometry === bend.geometry) obj.geometry = bend.source;
          return;
        }
        if (!bend) {
          bend = new SeatFront(obj.geometry, this.rest.get(obj).world, field);
          this.fronts.set(obj, bend);
        }
        bend.update(delta, back, leg, shape);
        obj.geometry = bend.geometry;
      });
    });
    this.root.updateMatrixWorld(true);
  }
  matrix(id?: string) {
    const obj = this.nodes.get(id),
      r = this.rest.get(obj);
    return r ? obj.matrixWorld.clone().multiply(r.world.clone().invert()) : this.offset.matrixWorld.clone();
  }
  project(camera: T.Camera, id: string, p: Point) {
    return this.surfacePoint(id, vector(p)).applyMatrix4(this.matrix(id)).project(camera);
  }
  zones(camera: T.Camera, b: Binding) {
    const sample = (node: string, p: Point, x = 0, z = 0) => {
      const v = this.project(camera, node, [p[0] + x, p[1], p[2] + z]);
      return { x: 500 * (1 + v.x), y: 375 * (1 - v.y) };
    };
    const band = (id: string, p: Point) => {
      const a = sample(id, p, -b.width / 2),
        d = sample(id, p, b.width / 2);
      return { x: (a.x + d.x) / 2, y: (a.y + d.y) / 2, dx: (d.x - a.x) / 2, dy: (d.y - a.y) / 2 };
    };
    const cushion = band(b.seat, b.cushion),
      edge = sample(b.seat, b.cushion, 0, b.width * 0.31),
      back = b.joints.headAngle?.node;
    return {
      top: band(back, b.top),
      lumbar: band(back, b.lumbar),
      cushion,
      depth: { x: edge.x - cushion.x, y: edge.y - cushion.y },
    };
  }
  dispose() {
    this.restoreFronts();
    const mats = new Set<T.Material>(),
      textures = new Set<T.Texture>();
    this.scene.traverse((obj: T.Mesh) => {
      obj.geometry?.dispose();
      if (obj.material) for (const mat of [obj.material].flat()) mats.add(mat);
    });
    for (const mat of mats) {
      for (const value of Object.values(mat)) if (value instanceof T.Texture) textures.add(value);
      mat.dispose();
    }
    for (const map of textures) {
      map.dispose();
      (map.image as ImageBitmap)?.close?.();
    }
  }
}
