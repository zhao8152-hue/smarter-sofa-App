import * as T from 'three';

// Ring of vertices across the visible face and part way down each side.
// Store the actual edge indices so both ends stay flush at every angle.
export type Ring = number[];
export function ringIndex(x: number, around: number, width: number, returns: number) {
  return returns + Math.round(((x + 1) * width) / 2) + Math.sign(x) * Math.round(around * returns);
}

export function kneeWrap(
  seat: T.Mesh,
  pad: T.Mesh,
  seatEdge: Ring,
  padEdge: Ring,
  material: T.Material,
  compact: boolean,
  live: boolean,
  side: number,
) {
  const width = seatEdge.length;
  if (
    width !== padEdge.length ||
    !width ||
    Array.from(seatEdge).some((i) => i == null) ||
    Array.from(padEdge).some((i) => i == null)
  )
    throw Error('Incomplete leather edge');
  const rows = compact ? 16 : 24;
  const join = (rows * 5) / 8;
  const count = width * (rows + 1);
  const g = new T.BufferGeometry();
  const attr = (name: string, size = 3) => {
    const a = new T.BufferAttribute(new Float32Array(count * size), size);
    g.setAttribute(name, a);
    return a;
  };
  const position = attr('position').setUsage(T.DynamicDrawUsage);
  const color = attr('color'),
    uv = attr('uv', 2),
    panel = attr('panel'),
    seam = attr('seam');
  const indices: number[] = [];
  const top = seat.geometry.attributes,
    bottom = pad.geometry.attributes;
  const columns = seatEdge.map((a, i) => {
    const b = padEdge[i];
    const start = new T.Vector3().fromBufferAttribute(top.position, a).add(seat.position);
    const end = new T.Vector3().fromBufferAttribute(bottom.position, b).add(pad.position);
    const edge = Math.min(1, Math.max(0, (Math.abs(end.x) - 0.344) / 0.0625));
    const turn = Math.max(0, 0.041 - end.z);
    const x = end.x;
    const thick = 0.059 - 0.007 * (x / 0.403) ** 2 - turn;
    for (let row = 0; row <= rows; row++) {
      const j = row * width + i;
      if (i + 1 < width && row < rows) indices.push(j, j + width, j + 1, j + 1, j + width, j + width + 1);
      const up = row <= join;
      const t = up ? row / join : (row - join) / (rows - join);
      const dist = up ? (t - 1) * 0.215 : t * 0.12;
      const blend = row / rows;
      const tone = T.MathUtils.lerp(top.color.getX(a), bottom.color.getX(b), blend);
      const ao = tone * (row === join ? 0.77 : 1);
      color.setXYZ(j, ao, ao, ao);
      uv.setXY(
        j,
        T.MathUtils.lerp(start.x, end.x, blend) * 1.9,
        up ? top.uv.getY(a) + 0.215 * t * 1.9 : bottom.uv.getY(b) + 0.12 * (1 - t) * 1.9,
      );
      seam.setXYZ(j, dist, x, 1 - T.MathUtils.smoothstep(turn, 0.012, 0.04));
      if (live) {
        const u = up
          ? T.MathUtils.lerp(top.panel.getX(a), (side > 0 ? 908 : 489) / 1448 + x * 0.29, t)
          : bottom.panel.getX(b);
        const v = up
          ? T.MathUtils.lerp(top.panel.getY(a), 1 - 647 / 1086, t)
          : T.MathUtils.lerp(1 - 669 / 1086, bottom.panel.getY(b), t);
        const weight = up
          ? T.MathUtils.lerp(top.panel.getZ(a), 0.42, t)
          : T.MathUtils.lerp(0.68, bottom.panel.getZ(b), t);
        panel.setXYZ(j, u, v, weight);
      }
    }
    return { start, end, thick, edge, x, a, b };
  });
  g.setIndex(indices);
  const mesh = new T.Mesh(g, material);
  mesh.name = 'knee_wrap';
  mesh.castShadow = mesh.receiveShadow = !compact;
  g.boundingSphere = new T.Sphere(new T.Vector3(0, 0.4, 0.45), 0.58);
  const p = new T.Vector3(),
    knee = new T.Vector3(),
    end = new T.Vector3();
  const p1 = new T.Vector3(),
    p2 = new T.Vector3(),
    n = new T.Vector3();
  let previous = NaN;
  function bend(foot: T.Group) {
    const theta = -foot.rotation.x;
    if (theta === previous) return;
    previous = theta;
    const c = Math.cos(theta),
      s = Math.sin(theta);
    const ny = foot.position.y + 0.043 * c - 0.007 * s,
      nz = foot.position.z - 0.043 * s - 0.007 * c;
    // Two cubic spans share the tangent at the stitched turnover. The
    // upper span rounds over the seat, the lower one follows the leg board.
    for (let i = 0; i < width; i++) {
      const { start, end: local, thick, edge, x } = columns[i];
      end.copy(local).applyQuaternion(foot.quaternion).add(foot.position);
      const drop = 0.019 - 0.002 * edge;
      knee.set(x, ny + thick * s - drop * c, nz + thick * c + drop * s);
      for (let row = 0; row <= rows; row++) {
        const up = row <= join;
        const t = up ? row / join : (row - join) / (rows - join),
          u = 1 - t;
        const from = up ? start : knee,
          to = up ? knee : end;
        if (up) {
          p1.set(start.x, start.y - 0.016 * (1 - edge), start.z + 0.102 - 0.033 * s);
          const reach = 0.058 - 0.01 * edge;
          p2.set(x, knee.y + reach * c + 0.004 * s, knee.z - reach * s + 0.004 * c);
        } else {
          p1.set(x, knee.y - 0.038 * c + 0.005 * s, knee.z + 0.038 * s + 0.005 * c);
          p2.set(end.x, end.y + 0.042 * c - 0.002 * s, end.z - 0.042 * s - 0.002 * c);
        }
        p.copy(from)
          .multiplyScalar(u * u * u)
          .addScaledVector(p1, 3 * t * u * u)
          .addScaledVector(p2, 3 * t * t * u)
          .addScaledVector(to, t * t * t);
        if (row === join) p.addScaledVector(n.set(0, s, c), -0.0018);
        position.setXYZ(row * width + i, p.x, p.y, p.z);
      }
    }
    position.needsUpdate = true;
    g.computeVertexNormals();
    for (let i = 0; i < width; i++) {
      const { a, b } = columns[i];
      n.fromBufferAttribute(top.normal, a);
      g.attributes.normal.setXYZ(i, n.x, n.y, n.z);
      n.fromBufferAttribute(bottom.normal, b).applyQuaternion(foot.quaternion);
      g.attributes.normal.setXYZ(rows * width + i, n.x, n.y, n.z);
    }
  }
  return { mesh, bend, seatEdge, padEdge, join };
}
