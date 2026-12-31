import { angleAt, travelAt, LegDrive, closedLength, maxStroke } from '../src/lib/legDrive';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, Vector3, Texture } from 'three';
import { buildSofa, positionSeat } from '../src/lib/upholstery';

type Edge = [Vector3, Vector3];
// Cut through actual triangles at a fixed lateral offset. Both hinges are
// parallel to X so each section only needs to be constructed once.
function section(mesh: Mesh, x: number) {
  const g = mesh.geometry;
  const xyz = g.attributes.position;
  const idx = g.index!;
  const lines: Edge[] = [];
  const triangle = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < idx.count; i += 3) {
    triangle.forEach((v, j) => v.fromBufferAttribute(xyz, idx.getX(i + j)));
    const cut: Vector3[] = [];
    for (let j = 0; j < 3; j++) {
      const a = triangle[j],
        b = triangle[(j + 1) % 3];
      if (a.x < x !== b.x < x) cut.push(a.clone().lerp(b, (x - a.x) / (b.x - a.x)));
    }
    if (cut.length === 2) lines.push([cut[0], cut[1]]);
  }
  return lines;
}
function profile(mesh: Mesh, edges: Edge[]) {
  const a = new Vector3(),
    b = new Vector3();
  const lo = new Float64Array(52).fill(Infinity);
  const hi = new Float64Array(52).fill(-Infinity);
  for (const [p, q] of edges) {
    a.copy(p).applyMatrix4(mesh.matrixWorld);
    b.copy(q).applyMatrix4(mesh.matrixWorld);
    for (let k = 0; k < lo.length; k++) {
      const y = 0.3 + 0.004 * k;
      if (a.y < y === b.y < y) continue;
      const z = a.z + ((b.z - a.z) * (y - a.y)) / (b.y - a.y);
      lo[k] = Math.min(lo[k], z);
      hi[k] = Math.max(hi[k], z);
    }
  }
  return { lo, hi };
}
for (const compact of [true, false]) {
  test((compact ? '触屏' : '标准') + '模型在整个腿托行程中保持软包衔接，连杆两端跟随各自的安装点', () => {
    const { seats } = buildSofa(undefined, undefined, compact);
    const seat = seats[0];
    const foot = seat.foot.getObjectByName('foot') as Mesh;
    const sections = [-0.37, -0.3, -0.15, 0.0001, 0.15, 0.3, 0.37].map((x) => ({
      x,
      pad: section(foot, x),
      seat: section(seat.seat, x),
    }));
    for (let angle = 0; angle <= 90; angle++) {
      positionSeat(seat, 0, angle);
      seat.part.updateWorldMatrix(true, true);
      for (const cut of sections) {
        const pad = profile(foot, cut.pad),
          base = profile(seat.seat, cut.seat);
        const contact = pad.lo.some((z, k) => Math.min(pad.hi[k], base.hi[k]) > Math.max(z, base.lo[k]));
        assert.ok(contact, 'joint opens at ' + angle + '°, x=' + cut.x);
      }
      const frame = new Vector3(0, -0.146, 0).applyMatrix4(seat.sleeve.matrix);
      const end = new Vector3(0, 0.1085, 0).applyMatrix4(seat.piston.matrix);
      const pin = end.clone().applyMatrix4(seat.foot.matrix.clone().invert());
      assert.ok(frame.distanceTo(new Vector3(0, 0.202, 0.095)) < 1e-6);
      assert.ok(pin.distanceTo(new Vector3(0, -0.042, -0.059)) < 1e-6);
      assert.ok(Math.abs(frame.distanceTo(end) * 1000 - closedLength - travelAt(angle)) < 1e-6);
    }
  });
}
for (const compact of [true, false]) {
  test((compact ? '触屏' : '标准') + '模型的连接皮面全程与坐垫、腿托共边，走线保持在折弯处', () => {
    const { seats } = buildSofa(undefined, new Texture(), compact);
    const seat = seats[0];
    const pad = seat.foot.getObjectByName('foot') as Mesh;
    const { mesh, seatEdge, padEdge, join } = seat.wrap;
    const { position, seam } = mesh.geometry.attributes;
    const width = seatEdge.length;
    const last = position.count - width;
    const p = new Vector3(),
      q = new Vector3();
    for (let a = 0; a <= 90; a++) {
      positionSeat(seat, 0, a);
      seat.part.updateWorldMatrix(true, true);
      for (let i = 0; i < width; i++) {
        p.fromBufferAttribute(position, i);
        q.fromBufferAttribute(seat.seat.geometry.attributes.position, seatEdge[i]).add(seat.seat.position);
        assert.ok(p.distanceTo(q) < 1e-6, 'seat edge ' + a + '°');
        p.fromBufferAttribute(position, last + i);
        q.fromBufferAttribute(pad.geometry.attributes.position, padEdge[i])
          .add(pad.position)
          .applyMatrix4(seat.foot.matrix);
        assert.ok(p.distanceTo(q) < 1e-6, 'pad edge ' + a + '°');
        assert.equal(seam.getX(join * width + i), 0);
        for (let j = i + width; j < position.count; j += width) {
          const span = p
            .fromBufferAttribute(position, j)
            .distanceTo(q.fromBufferAttribute(position, j - width));
          assert.ok(span > 0 && span < 0.046, 'broken curve at ' + a + '°, ' + j);
          assert.ok(seam.getX(j) > seam.getX(j - width));
        }
      }
    }
  });
}
test('行程单调、角度可逆，套筒与杆身始终存在重叠', () => {
  let prev = -1;
  for (let i = 0; i <= 900; i++) {
    const a = i / 10,
      d = travelAt(a);
    assert.ok(d > prev);
    assert.ok(Math.abs(angleAt(d) - a) < 1e-8);
    assert.ok(closedLength + d < 292 + 217);
    prev = d;
  }
  assert.ok(Math.abs(maxStroke - 139.81) < 0.1);
});
test('预设按行程限速，运动中反向也不越过端点', () => {
  const drive = new LegDrive(0);
  let last = 0;
  for (let i = 0; i < 200; i++) {
    const angle = drive.advance(i < 65 ? 90 : 0, 1 / 60);
    const stroke = travelAt(angle);
    assert.ok(Math.abs(stroke - last) <= 165 / 60 + 1e-6);
    assert.ok(angle >= 0 && angle <= 90);
    if (i === 64) assert.equal(angle, 90);
    last = stroke;
  }
  assert.equal(last, 0);
  assert.ok(Math.abs(drive.advance(45, 0.016, true) - 45) < 1e-6);
});
test('展开途中要求收回时保持行程连续，最终回到零位', () => {
  const leg = new LegDrive(0);
  let prev = 0;
  for (let i = 0; i < 125; i++) {
    const travel = travelAt(leg.advance(i < 26 ? 90 : 0, 1 / 60));
    assert.ok(Math.abs(travel - prev) <= 165 / 60 + 1e-6);
    assert.ok(travel < maxStroke);
    prev = travel;
  }
  assert.equal(prev, 0);
});
