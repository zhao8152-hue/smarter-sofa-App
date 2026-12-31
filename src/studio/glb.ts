type Accessor = {
  bufferView: number;
  byteOffset?: number;
  count: number;
  componentType: number;
  type: string;
  min?: number[];
  max?: number[];
  normalized?: boolean;
  sparse?: unknown;
};
type View = { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; target?: number };
export type Primitive = {
  indices?: number;
  mode?: number;
  attributes: Record<string, number>;
  targets?: unknown[];
  material?: number;
};
export type Doc = {
  buffers: { byteLength: number; uri?: string }[];
  bufferViews: View[];
  accessors: Accessor[];
  meshes: { name?: string; primitives: Primitive[] }[];
  nodes: {
    mesh?: number;
    name?: string;
    children?: number[];
    translation?: number[];
    rotation?: number[];
    scale?: number[];
    matrix?: number[];
  }[];
  scenes: { nodes?: number[] }[];
  materials?: { name?: string }[];
  extensionsUsed?: string[];
  animations?: unknown[];
  skins?: unknown[];
  images?: { bufferView?: number; uri?: string }[];
};
const align = (n: number) => Math.ceil(n / 4) * 4;
const widths: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const sizes: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

export function unpack(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  if (
    bytes.byteLength < 28 ||
    view.getUint32(0, true) !== 0x46546c67 ||
    view.getUint32(4, true) !== 2 ||
    view.getUint32(8, true) !== bytes.byteLength ||
    view.getUint32(16, true) !== 0x4e4f534a
  )
    throw Error('需要 GLB 2.0 文件');
  const len = view.getUint32(12, true),
    off = 20 + len;
  const doc: Doc = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, len)));
  if (
    off + 8 > bytes.byteLength ||
    view.getUint32(off + 4, true) !== 0x004e4942 ||
    off + 8 + view.getUint32(off, true) !== bytes.byteLength ||
    doc.buffers?.length !== 1 ||
    doc.buffers[0].uri ||
    doc.images?.some((i) => i.uri && !i.uri.startsWith('data:'))
  )
    throw Error('请先将数据和贴图嵌入单个 GLB');
  if (
    doc.skins?.length ||
    doc.animations?.length ||
    doc.meshes.some((m) => m.primitives.some((p) => p.targets?.length || 'JOINTS_0' in p.attributes))
  )
    throw Error('暂不支持带骨骼、形变或动画的模型，请先导出静态分件');
  if (
    doc.extensionsUsed?.some((k) => /draco|meshopt|instancing|structural_metadata|mesh_features/i.test(k)) ||
    doc.accessors.some((a) => a.sparse)
  )
    throw Error('请先展开压缩、实例或稀疏数据再减面');
  return { doc, binary: new Uint8Array(bytes, off + 8, view.getUint32(off, true)) };
}

// Preserve the full JSON graph and bin payloads such as embedded textures. Replace
// only primitive accessors, even when the source uses interleaved/shared buffers.
function pack(doc: Doc, binary: Uint8Array, updated: Map<number, Uint8Array>, obsolete: Set<number>) {
  const refs = new Set(doc.accessors.map((a) => a.bufferView));
  for (const image of doc.images ?? []) if (image.bufferView != null) refs.add(image.bufferView);
  const views: View[] = [],
    chunks: Uint8Array[] = [],
    map = new Map<number, number>();
  let length = 0;
  doc.bufferViews.forEach((v, i) => {
    if (obsolete.has(i) && !refs.has(i)) return;
    const offset = v.byteOffset ?? 0;
    const chunk = updated.get(i) ?? binary.subarray(offset, offset + v.byteLength);
    if (chunk.length !== v.byteLength) throw Error('模型缓冲区不完整');
    map.set(i, views.length);
    views.push({ ...v, byteOffset: length });
    chunks.push(chunk);
    length += align(chunk.length);
  });
  for (const a of doc.accessors) a.bufferView = map.get(a.bufferView)!;
  for (const image of doc.images ?? [])
    if (image.bufferView != null) image.bufferView = map.get(image.bufferView)!;
  doc.bufferViews = views;
  doc.buffers[0].byteLength = length;
  const json = new TextEncoder().encode(JSON.stringify(doc)),
    padded = align(json.length),
    offset = 28 + padded;
  const bytes = new ArrayBuffer(offset + length),
    dv = new DataView(bytes);
  const write = (i: number, n: number) => dv.setUint32(i, n, true);
  write(0, 0x46546c67);
  write(4, 2);
  write(8, bytes.byteLength);
  write(12, padded);
  write(16, 0x4e4f534a);
  new Uint8Array(bytes, 20, padded).fill(32).set(json);
  write(20 + padded, length);
  write(24 + padded, 0x004e4942);
  chunks.forEach((chunk, i) => new Uint8Array(bytes, offset + views[i].byteOffset!, chunk.length).set(chunk));
  return bytes;
}

export function field(doc: Doc, binary: Uint8Array, index: number) {
  const a = doc.accessors[index],
    v = doc.bufferViews[a.bufferView],
    dim = widths[a.type],
    size = sizes[a.componentType];
  const width = dim * size,
    stride = v?.byteStride ?? width,
    start = (v?.byteOffset ?? 0) + (a.byteOffset ?? 0);
  if (
    !v ||
    !width ||
    stride < width ||
    a.count < 1 ||
    start < 0 ||
    start + stride * (a.count - 1) + width > Math.min(binary.byteLength, (v.byteOffset ?? 0) + v.byteLength)
  )
    throw Error('顶点格式异常，无法处理');
  const dv = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
  function at(i: number, k = 0) {
    const offset = start + i * stride + k * size;
    switch (a.componentType) {
      case 5126:
        return dv.getFloat32(offset, true);
      case 5125:
        return dv.getUint32(offset, true);
      case 5123:
        return dv.getUint16(offset, true);
      case 5122:
        return dv.getInt16(offset, true);
      case 5121:
        return dv.getUint8(offset);
      default:
        return dv.getInt8(offset);
    }
  }
  return {
    a,
    dim,
    width,
    start,
    stride,
    at,
    value(i: number, k: number) {
      const raw = at(i, k);
      if (!a.normalized) return raw;
      return Math.max(-1, raw / ({ 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] ?? 1));
    },
  };
}

export function writer(doc: Doc, binary: Uint8Array, sample: boolean) {
  const updated = new Map<number, Uint8Array>(),
    obsolete = new Set<number>(),
    uses = new Map<number, number>();
  const primitives = doc.meshes.flatMap((m, mi) =>
    m.primitives.map((p, pi) => ({ m, mi, p, key: mi + ':' + pi })),
  );
  for (const { p } of primitives)
    for (const id of [...Object.values(p.attributes), p.indices])
      if (id != null) uses.set(id, (uses.get(id) ?? 0) + 1);
  // Only the bundled studio sample has a diagnostic orange seat material.
  if (sample) {
    const left = doc.nodes.find((n) => n.name === 'seat_left')?.mesh,
      right = doc.nodes.find((n) => n.name === 'seat_right')?.mesh;
    if (left != null && right != null)
      doc.meshes[right].primitives[0].material = doc.meshes[left].primitives[0].material;
  }
  const replace = (old: number | undefined, desc: Accessor, data: Uint8Array, target: number) => {
    const id = doc.bufferViews.length;
    doc.bufferViews.push({ buffer: 0, byteLength: data.length, target });
    updated.set(id, data);
    const accessor = { ...desc, byteOffset: 0, bufferView: id };
    if (old != null) {
      obsolete.add(doc.accessors[old].bufferView);
      const count = uses.get(old)!;
      uses.set(old, count - 1);
      if (count === 1) {
        doc.accessors[old] = accessor;
        return old;
      }
    }
    return doc.accessors.push(accessor) - 1;
  };

  function compact(src: Primitive, reduced: Uint32Array, reuse = true) {
    const p = { ...src, attributes: { ...src.attributes } };
    const n = doc.accessors[p.attributes.POSITION].count;
    const fields = Object.entries(p.attributes).map(([name, index]) => ({
      name,
      index,
      ...field(doc, binary, index),
    }));
    if (fields.some((f) => f.a.count !== n)) throw Error('顶点属性数量不匹配');
    // The compact index stream addresses original vertices; preserve every attribute bit.
    const remap = new Int32Array(n).fill(-1),
      original: number[] = [];
    for (let i = 0; i < reduced.length; i++) {
      const j = reduced[i];
      if (remap[j] === -1) {
        remap[j] = original.length;
        original.push(j);
      }
      reduced[i] = remap[j];
    }
    const small = original.length <= 65535;
    const indices = small ? Uint16Array.from(reduced) : reduced;
    p.indices = replace(
      reuse ? p.indices : undefined,
      {
        bufferView: 0,
        componentType: small ? 5123 : 5125,
        type: 'SCALAR',
        count: indices.length,
        min: [0],
        max: [original.length - 1],
      },
      new Uint8Array(indices.buffer, indices.byteOffset, indices.byteLength),
      34963,
    );
    for (const f of fields) {
      const stride = align(f.width),
        data = new Uint8Array(stride * original.length);
      const min = Array(f.dim).fill(Infinity),
        max = Array(f.dim).fill(-Infinity);
      original.forEach((j, i) => {
        const offset = f.start + j * f.stride;
        data.set(binary.subarray(offset, offset + f.width), i * stride);
        if (f.a.min || f.a.max)
          for (let k = 0; k < f.dim; k++) {
            const v = f.at(j, k);
            min[k] = Math.min(min[k], v);
            max[k] = Math.max(max[k], v);
          }
      });
      const id = replace(
        reuse ? f.index : undefined,
        { ...f.a, count: original.length, min: f.a.min ? min : undefined, max: f.a.max ? max : undefined },
        data,
        34962,
      );
      p.attributes[f.name] = id;
      if (stride !== f.width) doc.bufferViews[doc.accessors[id].bufferView].byteStride = stride;
    }
    return p;
  }
  return { compact, primitives, finish: () => pack(doc, binary, updated, obsolete) };
}
