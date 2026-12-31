import { field, unpack, writer } from './glb';
export { unpack } from './glb';
import { MeshoptSimplifier as opt } from 'meshoptimizer/simplifier';

export type Masks = Map<string, Uint8Array>;
export type Job = { bytes: ArrayBuffer; percent: number; masks: Masks; sample: boolean };
export type Stats = { before: number; after: number; unchanged: number; painted: number };
export type Result = { bytes: ArrayBuffer; stats: Stats };
function threshold(i: number) {
  // Stable sampling makes the set of protected vertices grow monotonically with weight.
  i = Math.imul(i ^ (i >>> 16), 0x7feb352d);
  i = Math.imul(i ^ (i >>> 15), 0x846ca68b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
}

export async function reduceGlb(
  { bytes, percent, masks, sample }: Job,
  progress?: (percent: number) => void,
): Promise<Result> {
  if (!opt.supported) throw Error('当前浏览器不支持 WebAssembly');
  await opt.ready;
  if (!Number.isFinite(percent) || percent < 1 || percent > 95) throw Error('减面比例超出范围');
  const { doc, binary } = unpack(bytes);
  const stats: Stats = { before: 0, after: 0, unchanged: 0, painted: 0 };
  const { compact, primitives, finish } = writer(doc, binary, sample);
  for (const [order, { m, mi, p, key }] of primitives.entries()) {
    progress?.(Math.round((order * 100) / primitives.length));
    if ((p.mode ?? 4) !== 4) continue;
    const position = field(doc, binary, p.attributes.POSITION),
      n = position.a.count;
    const input = p.indices != null ? field(doc, binary, p.indices) : null;
    const count = input?.a.count ?? n,
      faces = count / 3;
    if (!Number.isInteger(faces) || position.dim !== 3 || (input && input.dim !== 1))
      throw Error('三角面或顶点格式有误');
    stats.before += faces;
    const mask = masks.get(key);
    let sum = 0;
    if (mask) {
      if (mask.length !== faces) throw Error('权重和模型不匹配，请重新涂抹');
      for (const w of mask) {
        if (w) stats.painted++;
        sum += w;
      }
    }
    const name = [
      m.name,
      doc.nodes.find((x) => x.mesh === mi)?.name,
      doc.materials?.[p.material!]?.name,
    ].join(' ');
    const skip = () => {
      stats.after += faces;
      stats.unchanged++;
    };
    if (
      faces <= 96 ||
      sum === 100 * faces ||
      /stitch|piping|seam|knee.wrap|piston|hinge|缝线|包边|转轴/i.test(name)
    ) {
      skip();
      continue;
    }
    const ids = new Uint32Array(count),
      weights = new Uint8Array(n),
      locks = new Uint8Array(n);
    for (let i = 0; i < count; i++) {
      const j = input ? input.at(i) : i;
      if (!Number.isInteger(j) || j < 0 || j >= n) throw Error('索引越界');
      ids[i] = j;
      if (mask) weights[j] = Math.max(weights[j], mask[Math.floor(i / 3)]);
    }
    const fields = Object.entries(p.attributes).map(([name, index]) => ({
      name,
      index,
      ...field(doc, binary, index),
    }));
    if (fields.some((f) => f.a.count !== n)) throw Error('顶点属性数量不匹配');
    const attrs = fields.filter((f) => ['NORMAL', 'TEXCOORD_0', 'COLOR_0'].includes(f.name));
    const importance = attrs.flatMap((f) =>
      Array(f.dim).fill(f.name === 'NORMAL' ? 0.45 : f.name === 'COLOR_0' ? 0.35 : 1),
    );
    if (mask) importance.push(2);
    if (!importance.length) importance.push(0);
    const xyz = new Float32Array(n * 3),
      values = new Float32Array(n * importance.length);
    const extrema = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        const v = position.value(i, k);
        if (!Number.isFinite(v)) throw Error('顶点坐标无效');
        xyz[i * 3 + k] = v;
        if (v < xyz[extrema[k] * 3 + k]) extrema[k] = i;
        if (v > xyz[extrema[k + 3] * 3 + k]) extrema[k + 3] = i;
      }
      let a = i * importance.length;
      for (const f of attrs) for (let k = 0; k < f.dim; k++) values[a++] = f.value(i, k);
      if (mask) {
        values[a] = weights[i] / 100;
        if (threshold(i) < weights[i] / 100) locks[i] = 1;
      }
    }
    for (const i of extrema) locks[i] = 1;
    // Triangle soup needs connectivity before simplification. Weld exact duplicates
    // only when all vertex attributes match, never across UV or shading seams.
    if (!input) {
      const first = new Map<string, number>();
      for (let i = 0; i < n; i++) {
        let key = '';
        for (const f of fields) for (let k = 0; k < f.dim; k++) key += f.at(i, k) + ',';
        const other = first.get(key);
        if (other == null) first.set(key, i);
        else {
          ids[i] = other;
          locks[other] |= locks[i];
          if (mask) {
            const j = (other + 1) * importance.length - 1;
            values[j] = Math.max(values[j], weights[i] / 100);
          }
        }
      }
    }
    const target = Math.max(24, Math.round(faces * (1 - (percent / 100) * (1 - sum / (100 * faces)))));
    const [reduced] = opt.simplifyWithAttributes(
      ids,
      xyz,
      3,
      values,
      importance.length,
      importance,
      locks,
      target * 3,
      0.025,
      input ? ['LockBorder'] : ['LockBorder', 'Sparse'],
    );
    if (reduced.length >= count || !reduced.length) {
      skip();
      continue;
    }
    stats.after += reduced.length / 3;
    Object.assign(p, compact(p, reduced));
  }
  if (!stats.before) throw Error('没有可处理的三角面');
  progress?.(100);
  return { bytes: stats.after === stats.before ? bytes : finish(), stats };
}
