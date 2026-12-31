import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { motors } from '../models';
import type { Binding, ModelConfig, Point, Drive } from '../types';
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
export function fraction(d: Drive, u: number) {
  return u <= 0.5 ? 2 * u * d.mid : d.mid + (2 * u - 1) * (1 - d.mid);
}
export function extension(d: Drive, f: number) {
  return f <= d.mid ? (0.5 * f) / d.mid : 0.5 + (0.5 * (f - d.mid)) / (1 - d.mid);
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
  pose(model: ModelConfig, poses: Pose[], yaw: number) {
    const scale = this.scale * model.zoom;
    this.root.scale.setScalar(scale);
    this.root.rotation.y = yaw;
    this.root.position.y = 0.495 + Math.max(0, this.size.y * scale - 0.94) * 0.44 - (this.size.y * scale) / 2;
    for (const [node, r] of this.rest) node.matrix.copy(r.local);
    model.seats.forEach((b, i) => {
      for (const k of motors) {
        const j = b.joints[k],
          drive = model.drives[k];
        if (!j || !drive) continue;
        const node = this.nodes.get(j.node),
          r = this.rest.get(node);
        if (!r) continue;
        const [min, max] = range(model, k),
          angle = poses[i][k] - min;
        const pivot = vector(j.pivot),
          shift = vector(j.travel).multiplyScalar(extension(drive, angle / (max - min)));
        // Express the hinge delta in the rest parent's space. Nested joints inherit it once.
        node.matrix
          .copy(r.inv)
          .multiply(new T.Matrix4().makeTranslation(shift.add(pivot)))
          .multiply(
            new T.Matrix4().makeRotationAxis(
              axis[j.axis],
              T.MathUtils.degToRad(angle) * (j.reverse ? -1 : 1),
            ),
          )
          .multiply(new T.Matrix4().makeTranslation(pivot.negate()))
          .multiply(r.parent)
          .multiply(r.local);
      }
    });
    this.root.updateMatrixWorld(true);
  }
  matrix(id?: string) {
    const obj = this.nodes.get(id),
      r = this.rest.get(obj);
    return r ? obj.matrixWorld.clone().multiply(r.world.clone().invert()) : this.offset.matrixWorld.clone();
  }
  project(camera: T.Camera, id: string, p: Point) {
    return vector(p).applyMatrix4(this.matrix(id)).project(camera);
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
