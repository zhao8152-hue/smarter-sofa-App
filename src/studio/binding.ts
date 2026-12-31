import { motion } from '../lib/linkage';
import { validWeights, validShape } from '../lib/cushionWeights';
import * as T from 'three';
import { motors } from '../models';
import type { Binding, Joint, ModelConfig, Point } from '../types';
import { Rig as RuntimeRig, point, type Role, parseScene, keys } from '../lib/rig';
import { sample } from './catalog';
export class Rig extends RuntimeRig {
  sculptPreview?: { seat: string; shape: number[] };
  surfaces = new Map<T.Mesh, string>();
  private boxes = new Map<T.Object3D, T.Box3>();
  constructor(scene: T.Group) {
    super(scene);
    // Cache bounds before a preview changes any joint.
    for (const obj of this.nodes.values()) this.boxes.set(obj, new T.Box3().setFromObject(obj));
  }
  idOf(target: T.Object3D, preferred?: string) {
    let obj: T.Object3D | null = target;
    while (obj && obj !== this.scene) {
      if (this.ids.has(obj) && (obj.name || this.ids.get(obj) === preferred)) return this.ids.get(obj);
      obj = obj.parent;
    }
    return this.ids.get(target);
  }
  bounds(node: string) {
    return this.boxes.get(this.nodes.get(node));
  }
  bind(b: Binding, role: Role, node: string): Binding {
    const box = this.bounds(node);
    if (role === 'arm') return { ...b, arm: node };
    if (!box) {
      if (role === 'seat') return { ...b, seat: '', shape: undefined };
      const joints = { ...b.joints };
      delete joints[role];
      return { ...b, joints };
    }
    const c = box.getCenter(new T.Vector3()),
      size = box.getSize(new T.Vector3());
    const face = (u: number) => point(new T.Vector3(c.x, box.min.y + size.y * u, box.max.z));
    if (role === 'seat')
      return {
        ...b,
        seat: node,
        shape: b.seat === node ? b.shape : undefined,
        cushion: point(new T.Vector3(c.x, box.max.y, c.z + size.z * 0.18)),
        width: +(size.x * 0.82).toPrecision(6) || b.width,
      };
    const joint: Joint = {
      node,
      axis: 'x',
      reverse: true,
      grip: face(0.5),
      pivot: point(new T.Vector3(c.x, role === 'legAngle' ? box.max.y : box.min.y, c.z)),
      travel: [0, 0, 0],
    };
    return {
      ...b,
      ...(role === 'headAngle' ? { top: face(0.84), lumbar: face(0.21) } : {}),
      joints: { ...b.joints, [role]: joint },
    };
  }
  auto(n: number, i: number) {
    const z: Point = [0, 0, 0];
    let b: Binding = {
      seat: '',
      arm: '',
      top: z,
      lumbar: z,
      cushion: z,
      width: (this.size.x / n) * 0.7,
      joints: {},
    };
    const suffix = i === 0 ? 'left' : i === n - 1 ? 'right' : i === 1 ? 'middle' : 'middle2';
    const aliases = {
      seat: ['seat', 'cushion', '坐垫'],
      arm: ['armrest', 'arm', '扶手'],
      headAngle: ['backrest', 'back', '靠背'],
      legAngle: ['legrest', 'footrest', '腿托'],
      neckAngle: ['headrest', '头枕'],
      waistAngle: ['lumbar', '腰托'],
    };
    for (const role of Object.keys(aliases) as Role[]) {
      const names = aliases[role].flatMap((a) => [
        a + suffix,
        suffix + a,
        a + (i + 1),
        ...(n === 1 ? [a] : []),
      ]);
      const id = [...this.nodes.keys()].find((k) => names.includes(k.toLowerCase().replace(/[_ .-]/g, '')));
      if (id) b = this.bind(b, role, id);
    }
    return b;
  }
}
export async function loadRig(bytes: ArrayBuffer) {
  const surfaces = new Map<T.Mesh, string>();
  const rig = new Rig(await parseScene(bytes, (mesh, key) => surfaces.set(mesh, key)));
  rig.surfaces = surfaces;
  return rig;
}
export function newProduct(rig: Rig, name: string, bytes: Blob) {
  const base = structuredClone(sample);
  const n = rig.auto(2, 1).joints.headAngle ? 2 : 1;
  return {
    ...base,
    bytes,
    name: name.slice(0, 32),
    code: 'CUSTOM',
    seats: Array.from({ length: n }, (_, i) => rig.auto(n, i)),
  };
}
export function profile(m: ModelConfig) {
  const { version, engine, name, code, zoom, seats, seatConfig, drives, features } = m;
  const config = { version, engine, name, code, zoom, seats, seatConfig, drives, features };
  return config;
}
const ok = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const coords = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every((x) => ok(x, -1e6, 1e6));
export function problem(m: ModelConfig, rig: Rig) {
  try {
    if (
      m.version !== 1 ||
      m.engine !== 'glb' ||
      typeof m.name !== 'string' ||
      !m.name.trim() ||
      m.name.length > 32 ||
      typeof m.code !== 'string' ||
      !m.code.trim() ||
      m.code.length > 24 ||
      !ok(m.zoom, 0.6, 1.35) ||
      !Array.isArray(m.seats) ||
      !ok(m.seats.length, 1, 4)
    )
      return '检查型号名称、编号和座位数';
    const f = m.features;
    if (
      !['rgb', 'audio'].every((k) => typeof f[k] === 'boolean') ||
      ![f.heating, f.ventilation, f.massage].every((v) => Number.isInteger(v) && ok(v, 0, 5))
    )
      return '功能档位应在 0 至 5 之间';
    if (!m.seatConfig || typeof m.seatConfig !== 'object' || !m.drives || typeof m.drives !== 'object')
      return '缺少电机配置';
    if (!m.drives.headAngle && !m.drives.legAngle) return '至少启用靠背或腿托';
    for (const k of motors) {
      const d = m.drives[k];
      if (!d) continue;
      const pair = m.seatConfig[k + 'Range'];
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !pair.every(Number.isInteger) ||
        !ok(pair[0], 0, 179) ||
        !ok(pair[1], pair[0] + 1, 180) ||
        !ok(d.stroke, 1, 1000) ||
        !ok(d.speed, 1, 500) ||
        !ok(d.mid, 0.05, 0.95)
      )
        return '请检查' + keys[k] + '角度与推杆参数';
    }
    const used = new Set<string>(),
      chairs = new Set<string>();
    const hardware: string[] = [];
    for (const [i, b] of m.seats.entries()) {
      const label = '座位 ' + (i + 1) + ' · ';
      if (!rig.nodes.has(b.seat) || (b.arm !== '' && !rig.nodes.has(b.arm)))
        return label + '请检查坐垫和扶手绑定';
      if (
        b.motion !== undefined &&
        b.motion !== false &&
        (!b.motion ||
          !ok(b.motion.slide, 0, 16) ||
          !ok(b.motion.rise, 0, 28) ||
          !ok(b.motion.sink, 0, 20) ||
          !validWeights(b.motion.relief))
      )
        return label + '检查坐垫联动参数';
      if (!validShape(b.shape)) return label + '坐垫平滑数据无效';
      if (chairs.has(b.seat)) return label + '坐垫已绑定到其他座位';
      chairs.add(b.seat);
      if (![b.cushion, b.top, b.lumbar].every(coords) || !ok(b.width, 1e-8, 1e6))
        return label + '检查特效位置和宽度';
      for (const k of motors) {
        const j = b.joints[k];
        if (!m.drives[k] && !j) continue;
        if (!j || !rig.nodes.has(j.node)) return label + '请绑定' + keys[k];
        if (
          ![j.pivot, j.grip, j.travel].every(coords) ||
          !['x', 'y', 'z'].includes(j.axis) ||
          typeof j.reverse !== 'boolean'
        )
          return label + '检查' + keys[k] + '转轴';
        if (j.direction !== undefined && (!coords(j.direction) || Math.hypot(...j.direction) < 1e-8))
          return label + keys[k] + '定轴两点不能重合';
        if (
          j.front &&
          (k !== 'legAngle' ||
            j.mechanism ||
            !ok(j.front.seamY, -1e6, 1e6) ||
            !ok(j.front.seamZ, -1e6, 1e6) ||
            !ok(j.front.depth, 1e-8, 1e6) ||
            j.pivot[1] <= j.front.seamY)
        )
          return label + '请将腿托起翻轴放在坐垫前沿、腿托接缝上方';
        if (j.mechanism) {
          const p = j.mechanism;
          if (
            !['direct', 'four'].includes(p.mode) ||
            typeof p.retract !== 'boolean' ||
            !ok(p.units, 0.001, 1e6) ||
            ![p.e, p.f, ...(p.mode === 'four' ? [p.a, p.b, p.c, p.d] : [])].every(coords)
          )
            return label + keys[k] + '检查推杆安装点和单位';
          if (m.drives[k]) {
            if (p.nodes) {
              const allowed = p.mode === 'four' ? ['input', 'follower', 'barrel', 'rod'] : ['barrel', 'rod'];
              for (const [key, node] of Object.entries(p.nodes)) {
                if (!allowed.includes(key) || !rig.nodes.has(node)) return label + '检查机构零件绑定';
                hardware.push(node);
              }
            }
            const issue = motion(j, m.drives[k].stroke).error;
            if (issue) return label + keys[k] + ' · ' + issue;
          }
        }
        if (m.drives[k]) {
          if (used.has(j.node) || m.seats.some((x) => x.seat === j.node || x.arm === j.node))
            return label + keys[k] + '节点重复';
          const selected = rig.nodes.get(j.node);
          for (const [otherIndex, other] of m.seats.entries()) {
            const contains = (id: string) => {
              let node = rig.nodes.get(id);
              while (node) {
                if (node === selected) return true;
                node = node.parent;
              }
              return false;
            };
            if (contains(other.seat) || contains(other.arm))
              return label + '请缩小部件范围，避免带动坐垫或扶手';
            for (const child of motors) {
              if (!m.drives[child] || !other.joints[child] || (otherIndex === i && child === k)) continue;
              if (
                contains(other.joints[child].node) &&
                !(otherIndex === i && k === 'headAngle' && (child === 'neckAngle' || child === 'waistAngle'))
              )
                return label + '运动部件范围重叠';
            }
          }
          used.add(j.node);
        }
      }
    }
    const overlaps = (a: string, b: string) => {
      let obj = rig.nodes.get(a);
      while (obj) {
        if (obj === rig.nodes.get(b)) return true;
        obj = obj.parent;
      }
      return false;
    };
    for (const node of hardware) {
      if (
        [...used, ...m.seats.flatMap((s) => [s.seat, s.arm]).filter(Boolean)].some(
          (id) => overlaps(id, node) || overlaps(node, id),
        )
      )
        return '机构零件需绑定独立节点，检查 ' + node;
      used.add(node);
    }
    return '';
  } catch {
    return '型号配置格式不正确';
  }
}
