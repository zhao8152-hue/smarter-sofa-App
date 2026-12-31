import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { makeFixture } from './splitFixture';
import { unpack } from '../src/studio/glb';
import { extract, inspectMesh } from '../src/studio/split';
import { loadRig, newProduct, problem, type Rig } from '../src/studio/binding';
import { reduceGlb } from '../src/studio/reduce';
import { preset } from '../src/control';

// Compare the multiset of triangles in scene space, including UVs and normals.
// This detects lost, duplicated or accidentally re-oriented faces and pivots.
function signatures(r: Rig) {
  const keys: string[] = [];
  for (const mesh of r.surfaces.keys()) {
    const g = mesh.geometry,
      p = g.attributes.position,
      uv = g.attributes.uv,
      n = g.attributes.normal;
    const world = r.rest.get(mesh)!.world,
      v = new T.Vector3();
    const verts = Array.from({ length: p.count }, (_, i) =>
      [
        ...v
          .fromBufferAttribute(p, i)
          .applyMatrix4(world)
          .toArray()
          .map((x) => x.toFixed(6)),
        uv.getX(i),
        uv.getY(i),
        n.getX(i),
        n.getY(i),
        n.getZ(i),
      ].join(','),
    );
    for (let i = 0; i < (g.index?.count ?? p.count); i += 3)
      keys.push([0, 1, 2].map((k) => verts[g.index?.getX(i + k) ?? i + k]).join('/'));
  }
  return keys.sort();
}
test('单网格沙发按共边连通块分离，保留父级、原始变换和每个三角面', async () => {
  const bytes = await makeFixture('nested'),
    copy = bytes.slice(0);
  const groups = inspectMesh(bytes, 0, 'islands');
  assert.equal(groups.counts.length, 32);
  const result = extract(bytes, 0, groups, 'Part');
  assert.deepEqual(bytes, copy);
  const before = await loadRig(bytes),
    after = await loadRig(result.bytes);
  assert.equal(after.surfaces.size, 32);
  assert.deepEqual(signatures(after), signatures(before));
  for (const name of result.names) assert.equal(after.nodes.get(name)!.parent!.name, 'assembly');
  before.dispose();
  after.dispose();
});
test('UV 接缝与硬边不拆散实体，按材质将同材质的多个图元归到同一节点', async () => {
  const bytes = await makeFixture('material');
  assert.deepEqual(inspectMesh(bytes, 0, 'islands').counts, [1200]);
  const groups = inspectMesh(bytes, 0, 'materials');
  assert.deepEqual(groups.counts, [600, 200, 200, 200]);
  const result = extract(bytes, 0, groups, 'mat');
  const { doc } = unpack(result.bytes);
  for (const m of doc.meshes) assert.equal(new Set(m.primitives.map((p) => p.material)).size, 1);
  const a = await loadRig(bytes),
    b = await loadRig(result.bytes);
  assert.deepEqual(signatures(b), signatures(a));
  a.dispose();
  b.dispose();
});
test('连续网格选面可反复拆出独立节点，靠背和腿托运动互不影响', async () => {
  const bytes = await makeFixture('cube');
  const split = (b: ArrayBuffer, total: number, name: string) =>
    extract(
      b,
      0,
      {
        counts: [total - 200, 200],
        ids: new Map([['0:0', Uint32Array.from({ length: total }, (_, i) => (i < 200 ? 1 : 0))]]),
      },
      name,
    );
  const first = split(bytes, 1200, 'backrest_left'),
    second = split(first.bytes, 1000, 'legrest_left');
  const r = await loadRig(second.bytes),
    before = await loadRig(bytes);
  assert.deepEqual(signatures(r), signatures(before));
  const product = newProduct(r, 'single', new Blob());
  product.seats[0] = r.bind(product.seats[0], 'seat', 'CustomerSofa');
  assert.equal(problem(product, r), '');
  const pose = preset(product, 'welcome');
  r.pose(product, [pose], 0);
  const back = r.matrix('backrest_left'),
    leg = r.matrix('legrest_left'),
    body = r.matrix('CustomerSofa');
  r.pose(product, [{ ...pose, headAngle: 40 }], 0);
  assert(!r.matrix('backrest_left').equals(back));
  assert(r.matrix('legrest_left').equals(leg));
  assert(r.matrix('CustomerSofa').equals(body));
  r.pose(product, [{ ...pose, legAngle: 60 }], 0);
  assert(r.matrix('backrest_left').equals(back));
  assert(!r.matrix('legrest_left').equals(leg));
  const light = await reduceGlb({ bytes: second.bytes, sample: false, percent: 50, masks: new Map() });
  const optimized = await loadRig(light.bytes);
  assert.equal(problem(product, optimized), '');
  r.dispose();
  before.dispose();
  optimized.dispose();
});
test('整片全选、损坏的面索引和重名处理', async () => {
  const bytes = await makeFixture('cube');
  const groups = inspectMesh(bytes, 0, 'islands');
  assert.throws(() => extract(bytes, 0, groups, 'all'));
  assert.throws(() => extract(bytes, 0, { counts: [600, 600], ids: new Map() }, 'invalid'));
  const result = extract(
    bytes,
    0,
    { counts: [600, 600], ids: new Map([['0:0', Uint32Array.from({ length: 1200 }, (_, i) => i % 2)]]) },
    'CustomerSofa',
  );
  assert.deepEqual(result.names, ['CustomerSofa_2']);
});
