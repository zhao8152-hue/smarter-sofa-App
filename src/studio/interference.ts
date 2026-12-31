import * as T from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { fraction, jointTransforms, point } from '../lib/rig';
import type { Joint, Drive, Point, Binding } from '../types';
import type { Rig } from './binding';
import { SeatFront } from '../lib/seatFront';

export type Contact = { name: string; u: number; location: Point };
const trees = new WeakMap<T.BufferGeometry, MeshBVH>();
function tree(g: T.BufferGeometry) {
  let t = trees.get(g);
  if (!t) {
    // Never let the acceleration structure reorder the live mesh's face IDs.
    const proxy = new T.BufferGeometry();
    proxy.setAttribute('position', g.attributes.position);
    if (g.index) proxy.setIndex(g.index.clone());
    t = new MeshBVH(proxy);
    trees.set(g, t);
  }
  return t;
}

// All other joints are at rest. For a bound parent, test every mesh below
// that parent against the remaining geometry, including unbound trim.
export function* sweep(rig: Rig, joint: Joint, drive: Drive, span: number, steps = 40, binding?: Binding) {
  const root = rig.nodes.get(joint.node);
  if (!root) throw Error('先绑定待检查的部件');
  const moving = new Map<T.Object3D, string>();
  for (const id of [joint.node, ...Object.values(joint.mechanism?.nodes || {})] as string[])
    rig.nodes.get(id)?.traverse((obj) => moving.set(obj, id));
  const forBack = joint === binding?.joints.headAngle;
  const forLeg = joint === binding?.joints.legAngle;
  const field = binding && (forBack || forLeg) ? rig.field(binding) : undefined;
  const neutral = new T.Matrix4();
  const meshes = Array.from(rig.surfaces.keys(), (mesh) => {
    const rest = rig.rest.get(mesh).world;
    const source = rig.restGeometry(mesh);
    const bend =
      field && rig.nodes.get(binding.seat)?.getObjectById(mesh.id)
        ? new SeatFront(source, rest, field)
        : undefined;
    const g = bend?.geometry ?? source;
    if (!g.boundingBox) g.computeBoundingBox();
    return {
      mesh,
      g,
      bend,
      rest,
      owner: moving.get(mesh),
      box: g.boundingBox.clone().applyMatrix4(rest),
      world: rest,
    };
  });
  const fixed = meshes.filter((o) => !moving.has(o.mesh));
  const parts = meshes.filter((o) => moving.has(o.mesh));
  if (!fixed.length || !parts.length) throw Error('需要独立的运动部件和参照网格');
  const hits = new Map<string, Contact>();
  const line = new T.Line3(),
    center = new T.Vector3(),
    bounds = new T.Box3();
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const deltas = jointTransforms(joint, drive, fraction(drive, u, joint) * span, span);
    for (const part of fixed)
      if (part.bend) {
        part.bend.update(forLeg ? deltas.get(joint.node) : neutral, forBack ? u : 0, forLeg ? u : 0);
        part.box.copy(part.g.boundingBox).applyMatrix4(part.world);
        trees.get(part.g)?.refit();
      }
    for (const part of parts) {
      part.world = deltas.get(part.owner).clone().multiply(part.rest);
      part.box.copy(part.g.boundingBox).applyMatrix4(part.world);
    }
    for (const [p, part] of parts.entries()) {
      const world = part.world;
      bounds.copy(part.box);
      const inv = world.clone().invert();
      for (const other of [...fixed, ...parts.slice(p + 1)]) {
        if (other.owner === part.owner) continue;
        if (!bounds.intersectsBox(other.box)) continue;
        const name = (parts.length === 1 ? '' : part.owner + ' × ') + rig.ids.get(other.mesh);
        if (hits.has(name)) continue;
        const relative = inv.clone().multiply(other.world);
        const hit = tree(part.g).bvhcast(tree(other.g), relative, {
          intersectsTriangles(a, b) {
            // v0.8.3 supports suppressLog for coplanar contacts.
            if (
              !(a.intersectsTriangle as (t: T.Triangle, l: T.Line3, quiet: boolean) => boolean)(b, line, true)
            )
              return false;
            a.getMidpoint(center);
            if (line.start.distanceToSquared(line.end) > 1e-20) line.getCenter(center);
            return true;
          },
        });
        if (hit) hits.set(name, { name, u, location: point(center.applyMatrix4(world)) });
      }
    }
    yield { progress: u, hits: [...hits.values()] };
  }
}
