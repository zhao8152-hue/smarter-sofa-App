import { smartRegion } from '../src/studio/smart';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { reduceGlb, unpack } from '../src/studio/reduce';
import { loadRig, problem } from '../src/studio/binding';
import { sample } from '../src/studio/catalog';
import { region } from '../src/studio/paint';
import * as T from 'three';

const file = (path = 'public/models/sofa_recliner.glb') => Uint8Array.from(readFileSync(path)).buffer;
const run = (bytes: ArrayBuffer, masks = new Map<string, Uint8Array>()) =>
  reduceGlb({ bytes, masks, sample: false, percent: 50 });
test('GLB 减面后节点、材质、限位绑定和包围盒保留，源文件无修改', async () => {
  const bytes = file(),
    copy = bytes.slice(0);
  const { bytes: out, stats } = await run(bytes);
  assert.equal(stats.before, 28564);
  assert(stats.after < stats.before * 0.55 && stats.after > stats.before * 0.45);
  assert(out.byteLength < bytes.byteLength);
  assert.deepEqual(bytes, copy);
  const a = unpack(bytes).doc,
    b = unpack(out).doc;
  assert.deepEqual(a.nodes, b.nodes);
  assert.deepEqual(a.materials, b.materials);
  const original = await loadRig(bytes),
    reduced = await loadRig(out);
  assert.equal(problem(sample, reduced), '');
  assert.equal(reduced.surfaces.size, 10);
  assert.deepEqual(reduced.size, original.size);
  for (const [mesh, key] of reduced.surfaces) {
    const g = mesh.geometry;
    assert(g.attributes.uv && g.attributes.normal);
    for (const i of g.index!.array) assert(i < g.attributes.position.count);
    assert([...original.surfaces.values()].includes(key));
  }
  reduced.dispose();
  original.dispose();
});
test('局部满权重保留选中面的全部顶点，未选中区域仍可减面', async () => {
  const bytes = file();
  const r = await loadRig(bytes);
  const g = (r.nodes.get('backrest_left') as T.Mesh).geometry;
  const n = g.index!.count / 3;
  const mask = new Uint8Array(n);
  mask.fill(100, 0, 700);
  const { bytes: out, stats } = await run(bytes, new Map([['0:0', mask]]));
  const next = await loadRig(out);
  const reduced = (next.nodes.get('backrest_left') as T.Mesh).geometry;
  const key = (a: T.BufferGeometry, i: number) =>
    new T.Vector3().fromBufferAttribute(a.attributes.position, a.index!.getX(i)).toArray().join(',');
  const vertices = new Set(Array.from({ length: reduced.index!.count }, (_, i) => key(reduced, i)));
  for (let i = 0; i < 2100; i++) assert(vertices.has(key(g, i)));
  assert(reduced.index!.count < g.index!.count);
  assert.equal(stats.painted, 700);
  next.dispose();
  r.dispose();
});
test('整块保护权重越高保留越多，满权重网格无损', async () => {
  const bytes = file();
  const results = [];
  for (const w of [0, 40, 100]) {
    const { bytes: out } = await run(bytes, new Map([['0:0', new Uint8Array(5291).fill(w)]]));
    const doc = unpack(out).doc;
    results.push(doc.accessors[doc.meshes[0].primitives[0].indices!].count / 3);
  }
  assert(results[0] < results[1] && results[1] < results[2]);
  assert.equal(results[2], 5291);
});
test('画笔不穿透到后面的独立面', () => {
  const mesh = new T.Mesh(new T.BoxGeometry(1, 1, 0.001));
  const brush = region(mesh, 8, new T.Vector3(0, 0, 0.0005), 2, new T.Vector3(0, 0, -1));
  assert.deepEqual(
    brush.sort((a, b) => a - b),
    [8, 9],
  );
  mesh.geometry.dispose();
  mesh.material.dispose();
});
test('异常文件、错误权重、无效比例被拒绝', async () => {
  await assert.rejects(run(new ArrayBuffer(8)));
  await assert.rejects(run(file(), new Map([['0:0', new Uint8Array(1)]])));
  await assert.rejects(reduceGlb({ bytes: file(), percent: 101, masks: new Map(), sample: false }));
});
test('原款连接皮面、自定义属性与全部组保留', { skip: !existsSync('release/Cognac-Duo.glb') }, async () => {
  const bytes = file('release/Cognac-Duo.glb');
  const { bytes: out, stats } = await run(bytes);
  assert.equal(stats.before, 172392);
  assert(stats.after < stats.before * 0.6);
  const a = unpack(bytes).doc,
    b = unpack(out).doc;
  assert.deepEqual(a.nodes, b.nodes);
  for (const { mesh, name } of b.nodes) {
    if (mesh == null) continue;
    const p = b.meshes[mesh].primitives[0],
      old = a.meshes[mesh].primitives[0];
    assert.deepEqual(Object.keys(p.attributes), Object.keys(old.attributes));
    if (name?.includes('knee_wrap'))
      assert.equal(b.accessors[p.indices!].count, a.accessors[old.indices!].count);
  }
  const r = await loadRig(out);
  assert.equal(r.surfaces.size, 38);
  r.dispose();
});
test('无索引三角面支持交错属性，打包后保留图像字节及顶点颜色', async () => {
  const g = new T.PlaneGeometry(1, 1, 20, 20).toNonIndexed();
  const positions = g.attributes.position;
  const raw = new Uint8Array(positions.count * 16 + 4);
  const dv = new DataView(raw.buffer);
  for (let i = 0; i < positions.count; i++) {
    dv.setFloat32(i * 16, positions.getX(i), true);
    dv.setFloat32(i * 16 + 4, positions.getY(i), true);
    raw.set([10, 28, 145, 255], i * 16 + 12);
  }
  raw.set([7, 8, 9, 10], positions.count * 16);
  const doc = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: raw.length }],
    bufferViews: [
      { buffer: 0, byteLength: raw.length - 4, byteStride: 16, target: 34962 },
      { buffer: 0, byteOffset: raw.length - 4, byteLength: 4 },
    ],
    accessors: [
      {
        bufferView: 0,
        count: positions.count,
        type: 'VEC3',
        componentType: 5126,
        min: [-0.5, -0.5, 0],
        max: [0.5, 0.5, 0],
      },
      {
        bufferView: 0,
        count: positions.count,
        type: 'VEC4',
        byteOffset: 12,
        componentType: 5121,
        normalized: true,
      },
    ],
    images: [{ bufferView: 1, mimeType: 'image/png' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 } }] }],
    nodes: [{ mesh: 0 }],
  };
  const text = new TextEncoder().encode(JSON.stringify(doc)),
    len = Math.ceil(text.length / 4) * 4;
  const bytes = new ArrayBuffer(28 + len + raw.length),
    header = new DataView(bytes);
  [0x46546c67, 2, bytes.byteLength, len, 0x4e4f534a].forEach((n, i) => header.setUint32(4 * i, n, true));
  new Uint8Array(bytes, 20, len).fill(32).set(text);
  header.setUint32(20 + len, raw.length, true);
  header.setUint32(24 + len, 0x004e4942, true);
  new Uint8Array(bytes, 28 + len).set(raw);
  const out = await run(bytes);
  assert(out.stats.after < 800);
  const { doc: d, binary } = unpack(out.bytes);
  const image = d.bufferViews[d.images![0].bufferView!].byteOffset!;
  assert.deepEqual([...binary.slice(image, image + 4)], [7, 8, 9, 10]);
  const colors = d.bufferViews[d.accessors[1].bufferView].byteOffset!;
  assert.deepEqual([...binary.slice(colors, colors + 4)], [10, 28, 145, 255]);
  assert.equal(d.accessors[1].count, d.accessors[0].count);
  g.dispose();
});

test('智能选区不会越过直角、材质分组和仅一个顶点相连的面', () => {
  const box = new T.BoxGeometry(1, 1, 1, 6, 6, 6);
  box.clearGroups();
  const mesh = new T.Mesh(box);
  const ray = new T.Vector3(0, 0, -1);
  const seed = 4 * 72;
  assert.equal(smartRegion(mesh, seed, ray).length, 72);
  const g = new T.BufferGeometry();
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 2, 0, 0, 2, 1, 0], 3),
  );
  g.setIndex([0, 1, 2, 0, 2, 3, 2, 4, 5]);
  const panel = new T.Mesh(g);
  assert.deepEqual(smartRegion(panel, 0, ray), [0, 1]);
  const split = g.clone();
  split.addGroup(0, 3, 0);
  split.addGroup(3, 6, 1);
  assert.deepEqual(smartRegion(new T.Mesh(split), 0, ray), [0]);
  const flat = g.toNonIndexed();
  assert.equal(smartRegion(new T.Mesh(flat), 0, ray).length, 2);
});

for (const source of ['public/models/sofa_recliner.glb', 'release/Cognac-Duo.glb']) {
  test('同一网格内识别头枕与靠背，腿托选区不绕至背面 ' + source, { skip: !existsSync(source) }, async () => {
    const rig = await loadRig(file(source));
    const pick = (name: string, y: number) => {
      const surface = [...rig.surfaces.keys()].find((o) => o.name === name)!;
      const m = new T.Mesh(surface.geometry, new T.MeshBasicMaterial({ side: T.DoubleSide }));
      const box = new T.Box3().setFromObject(m);
      const origin = box.getCenter(new T.Vector3());
      origin.y = box.min.y + (box.max.y - box.min.y) * y;
      origin.z = box.max.z + 1;
      const r = new T.Raycaster(origin, new T.Vector3(0, 0, -1));
      const f = r.intersectObject(m, false)[0].faceIndex!;
      const area = smartRegion(m, f, r.ray.direction);
      assert(area.length > 90);
      assert(smartRegion(m, f, r.ray.direction, 'small').length <= area.length);
      assert(smartRegion(m, f, r.ray.direction, 'wide').length >= area.length);
      m.material.dispose();
      return area;
    };
    const back = source.startsWith('public') ? 'backrest_left' : 'back';
    const head = new Set(pick(back, 0.79)),
      lower = pick(back, 0.48);
    assert(!lower.some((f) => head.has(f)));
    const foot = source.startsWith('public') ? 'legrest_left' : 'foot';
    const zone = pick(foot, 0.5),
      mesh = [...rig.surfaces.keys()].find((o) => o.name === foot)!;
    const g = mesh.geometry,
      p = g.attributes.position;
    const z = new T.Box3().setFromBufferAttribute(p as T.BufferAttribute).getCenter(new T.Vector3()).z;
    for (const f of zone) assert(p.getZ(g.index!.getX(f * 3)) > z);
    rig.dispose();
  });
}
