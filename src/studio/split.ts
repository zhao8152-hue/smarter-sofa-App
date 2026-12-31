import { field, unpack, writer, type Primitive, type Doc } from './glb';
export type Partition = { ids: Map<string, Uint32Array>; counts: number[] };
export type Method = 'islands' | 'materials';
export type Job = { bytes: ArrayBuffer; mesh: number; sample: boolean } & (
  { op: 'inspect'; method: Method } | { op: 'split'; groups: Partition; name: string }
);
function source(doc: Doc, mesh: number) {
  const nodes = doc.nodes.filter((n) => n.mesh === mesh);
  if (nodes.length !== 1) throw Error('此网格被多个节点共用。请在建模软件中先将实例转为独立网格。');
  const list = doc.meshes[mesh]?.primitives;
  if (!list?.length || list.some((p) => (p.mode ?? 4) !== 4)) throw Error('只支持三角面网格');
  return { list, node: nodes[0] };
}
function indices(doc: Doc, bin: Uint8Array, p: Primitive) {
  const pos = field(doc, bin, p.attributes.POSITION);
  const index = p.indices != null ? field(doc, bin, p.indices) : null;
  const count = index?.a.count ?? pos.a.count;
  if (pos.dim !== 3 || count % 3 || !count || (index && index.dim !== 1)) throw Error('三角面索引异常');
  const ids = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const id = index ? index.at(i) : i;
    if (!Number.isInteger(id) || id < 0 || id >= pos.a.count) throw Error('顶点索引越界');
    ids[i] = id;
  }
  return { pos, ids };
}

// Match whole edges by coordinates. UV boundaries and hard normals may duplicate
// vertex IDs, and two pieces touching only at one corner must stay independent.
export function inspectMesh(bytes: ArrayBuffer, mesh: number, method: Method): Partition {
  const { doc, binary } = unpack(bytes);
  const { list } = source(doc, mesh);
  const parts = list.map((p) => indices(doc, binary, p));
  const total = parts.reduce((sum, p) => sum + p.ids.length / 3, 0);
  const parent = new Int32Array(total).fill(-1);
  function root(i: number) {
    let r = i;
    while (parent[r] >= 0) r = parent[r];
    while (i !== r) {
      const next = parent[i];
      parent[i] = r;
      i = next;
    }
    return r;
  }
  function join(a: number, b: number) {
    let x = root(a),
      y = root(b);
    if (x === y) return;
    if (parent[x] > parent[y]) [x, y] = [y, x];
    parent[x] += parent[y];
    parent[y] = x;
  }
  const vertices = new Map<string, number>(),
    edges = new Map<number, number>(),
    materials = new Map<number, number>();
  const stride = parts.reduce((n, p) => n + p.pos.a.count, 0);
  if (!Number.isSafeInteger(stride * stride)) throw Error('顶点过多，请分批导入');
  let start = 0;
  for (const [i, { pos, ids }] of parts.entries()) {
    if (method === 'materials') {
      const mat = list[i].material ?? -1;
      if (!materials.has(mat)) materials.set(mat, start);
      for (let f = 0; f < ids.length / 3; f++) join(start + f, materials.get(mat)!);
    } else {
      const weld = new Uint32Array(pos.a.count);
      for (let v = 0; v < weld.length; v++) {
        const key = pos.at(v, 0) + ',' + pos.at(v, 1) + ',' + pos.at(v, 2);
        if (!vertices.has(key)) vertices.set(key, vertices.size);
        weld[v] = vertices.get(key)!;
      }
      for (let j = 0; j < ids.length; j += 3)
        for (let k = 0; k < 3; k++) {
          const a = weld[ids[j + k]],
            b = weld[ids[j + ((k + 1) % 3)]];
          if (a === b) continue;
          const key = Math.min(a, b) * stride + Math.max(a, b),
            other = edges.get(key);
          if (other == null) edges.set(key, start + j / 3);
          else join(other, start + j / 3);
        }
    }
    start += ids.length / 3;
  }
  const sorted: number[] = [];
  for (let i = 0; i < total; i++) if (parent[i] < 0) sorted.push(i);
  sorted.sort((a, b) => parent[a] - parent[b]);
  const labels = new Map(sorted.map((n, i) => [n, i]));
  const groups: Partition = { counts: sorted.map((f) => -parent[f]), ids: new Map() };
  start = 0;
  for (const [i, p] of parts.entries()) {
    const ids = new Uint32Array(p.ids.length / 3);
    for (let f = 0; f < ids.length; f++) ids[f] = labels.get(root(start++))!;
    groups.ids.set(mesh + ':' + i, ids);
  }
  return groups;
}

export function extract(bytes: ArrayBuffer, mesh: number, groups: Partition, name: string, sample = false) {
  const { doc, binary } = unpack(bytes);
  const { list, node } = source(doc, mesh);
  const { compact, finish } = writer(doc, binary, sample);
  if (groups.counts.length < 2 || groups.counts.some((n) => !Number.isInteger(n) || n <= 0))
    throw Error('选区必须包含部分面，并给原网格留下面。');
  if (groups.counts.length > 128) throw Error('分块超过 128 件，请改用选面拆件，合并小片后再拆。');
  const pieces: Primitive[][] = groups.counts.map(() => []);
  const counts = groups.counts.map(() => 0);
  for (const [pi, p] of list.entries()) {
    const { ids } = indices(doc, binary, p);
    const labels = groups.ids.get(mesh + ':' + pi);
    if (!labels || labels.length !== ids.length / 3) throw Error('选区与当前模型不匹配');
    const buckets = new Map<number, number[]>();
    for (let f = 0; f < labels.length; f++) {
      const id = labels[f];
      if (id >= pieces.length) throw Error('分块编号无效');
      if (!buckets.has(id)) buckets.set(id, []);
      buckets.get(id)!.push(ids[f * 3], ids[f * 3 + 1], ids[f * 3 + 2]);
      counts[id]++;
    }
    let remaining = buckets.size;
    for (const [id, triangles] of buckets) {
      // The last subset can reuse the original accessor slots. Each piece gets
      // independent vertex arrays, including a copy of any shared boundary vertex.
      pieces[id].push(buckets.size === 1 ? p : compact(p, Uint32Array.from(triangles), --remaining === 0));
    }
  }
  if (counts.some((n, i) => n !== groups.counts[i])) throw Error('三角面数量不一致，已取消拆件');
  const base = name
    .trim()
    .replace(/[^a-zA-Z0-9_\-\u3400-\u9fff]+/g, '_')
    .slice(0, 48);
  if (!base || !base.replace(/[_-]/g, '')) throw Error('请填写有效的部件名');
  const taken = new Set([...doc.nodes, ...doc.meshes].map((x) => x.name));
  const names: string[] = [];
  const original = doc.nodes.indexOf(node);
  const links = [...doc.nodes.map((n) => n.children), ...(doc.scenes ?? []).map((s) => s.nodes)].filter((a) =>
    a?.includes(original),
  );
  if (!links.length) throw Error('无法确定原网格所在的父节点');
  doc.meshes[mesh].primitives = pieces[0];
  for (let i = 1; i < pieces.length; i++) {
    const stem = pieces.length === 2 ? base : base + '_' + String(i).padStart(2, '0');
    let id = stem,
      n = 2;
    while (taken.has(id)) id = stem + '_' + n++;
    names.push(id);
    taken.add(id);
    const newMesh = doc.meshes.push({ name: id, primitives: pieces[i] }) - 1;
    const { matrix, translation, rotation, scale } = node;
    const next = doc.nodes.push({ name: id, mesh: newMesh, matrix, translation, rotation, scale }) - 1;
    for (const siblings of links) siblings!.push(next);
  }
  return { bytes: finish(), names, counts };
}
