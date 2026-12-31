import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3, CylinderGeometry, Matrix4, BoxGeometry, Group, Mesh } from 'three';
import { sample } from '../src/studio/catalog';
import { example, mirrorJoint, fromSeatFront } from '../src/studio/mechanics';
import { motion } from '../src/lib/linkage';
import { expandWeights, mirrorWeights, suppression, side } from '../src/lib/cushionWeights';
import { point, vector, fraction, extension, jointDelta, jointTransforms } from '../src/lib/rig';
import { problem, profile, loadRig, Rig } from '../src/studio/binding';
import { sweep } from '../src/studio/interference';
import { emptyShape, rasterize, sculptTargets } from '../src/studio/smooth';
import { rim } from '../src/studio/snap';
import { preset } from '../src/control';
const fixture = () => loadRig(Uint8Array.from(readFileSync('public/models/sofa_recliner.glb')).buffer);
const near = (a: number, b: number, tol = 1e-7) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);
test('both actuators drive independent cushion zones, reverse exactly and export their calibration', async () => {
  const rig = await fixture();
  try {
    const saved = JSON.parse(JSON.stringify(profile(sample)));
    const b = saved.seats[0],
      seat = rig.nodes.get(b.seat) as Mesh;
    // Exercise the original, unattenuated response as well as legacy profiles.
    delete b.motion.relief;
    const source = seat.geometry,
      rest = rig.rest.get(seat)!.world;
    const vertices = Array.from({ length: source.attributes.position.count }, (_, i) =>
      new Vector3().fromBufferAttribute(source.attributes.position, i).applyMatrix4(rest),
    );
    const poses = sample.seats.map(() => preset(sample, 'welcome'));
    function pose(headAngle: number, legAngle: number) {
      Object.assign(poses[0], { headAngle, legAngle });
      rig.pose(saved, poses, 0);
      return vertices.map((p, i) =>
        new Vector3().fromBufferAttribute(seat.geometry.attributes.position, i).applyMatrix4(rest).sub(p),
      );
    }
    const top = vertices
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.y > -0.125 && p.z > -0.06 && p.z < 0.38);
    for (const [head, leg] of [
      [60, 0],
      [0, 90],
      [60, 90],
    ]) {
      const delta = pose(head, leg);
      const shifts = top.map(({ i }) => delta[i]);
      assert.ok(shifts.reduce((n, v) => n + v.z, 0) / top.length > 0.035);
      assert.ok(Math.min(...shifts.map((v) => v.y)) < -0.008);
      assert.ok(Math.max(...shifts.map((v) => v.y)) > 0.02);
      const anchor = rig.surfacePoint(b.seat, vector(b.cushion));
      assert.ok(anchor.z > b.cushion[2] + 0.03);
      const mid = pose(30, 45);
      pose(0, 0);
      assert.equal(seat.geometry, source);
      const repeated = pose(30, 45);
      mid.forEach((v, i) => near(v.distanceTo(repeated[i]), 0));
    }
    const off = structuredClone(saved);
    off.seats[0].motion = false;
    rig.pose(off, poses, 0);
    assert.equal(seat.geometry, source);
    saved.seats[0].motion.slide = 200;
    assert.match(problem(saved, rig), /坐垫联动/);
  } finally {
    rig.dispose();
  }
});
test('front relief reduces only upward movement throughout extension and preserves seam and grip', async () => {
  const rig = await fixture();
  try {
    const raw = structuredClone(sample),
      b = raw.seats[0],
      leg = b.joints.legAngle!;
    b.joints.legAngle = fromSeatFront(leg, rig.bounds(b.seat)!, rig.bounds(leg.node)!);
    const adjusted = structuredClone(raw);
    assert.ok(b.motion);
    delete b.motion.relief;
    const seat = rig.nodes.get(b.seat) as Mesh,
      rest = rig.rest.get(seat)!.world;
    const points = () =>
      Array.from({ length: seat.geometry.attributes.position.count }, (_, i) =>
        new Vector3().fromBufferAttribute(seat.geometry.attributes.position, i).applyMatrix4(rest),
      );
    const before = points();
    const poses = raw.seats.map(() => preset(raw, 'welcome'));
    for (let a = 0; a <= 90; a += 5) {
      poses[0].legAngle = a;
      rig.pose(raw, poses, 0);
      const old = points(),
        pad = rig.matrix(leg.node);
      rig.pose(adjusted, poses, 0);
      const next = points();
      assert.ok(pad.equals(rig.matrix(leg.node)));
      let max = 0,
        prior = 0;
      before.forEach((p, i) => {
        near(old[i].x, next[i].x);
        near(old[i].z, next[i].z);
        if (p.y <= -0.2473 || p.z < 0 || old[i].y < p.y) near(old[i].y, next[i].y);
        assert.ok(next[i].y <= old[i].y + 1e-6);
        if (p.z > 0.18 && p.z < 0.39 && p.y > -0.105) {
          max = Math.max(max, next[i].y - p.y);
          prior = Math.max(prior, old[i].y - p.y);
        }
      });
      if (a) assert.ok(max < prior * 0.3);
      if (a === 90) assert.ok(max < 0.011 && prior > 0.04);
    }
    const mask = expandWeights(undefined);
    mask[36 * side + 12] = 87;
    near(suppression(mask, 0.25, 0.75), 0.87);
    near(suppression(mask, 0.75, 0.75), 0);
    near(suppression(mirrorWeights(mask), 0.75, 0.75), 0.87);
    assert.deepEqual(mirrorWeights(mirrorWeights(mask)), mask);
    b.motion.relief = mask;
    assert.equal(problem(JSON.parse(JSON.stringify(profile(raw))), rig), '');
    mask[1] = 101;
    assert.match(problem(raw, rig), /坐垫联动/);
    b.motion.relief = [0];
    assert.match(problem(raw, rig), /坐垫联动/);
  } finally {
    rig.dispose();
  }
});
function model() {
  const m = structuredClone(sample);
  for (const b of m.seats) {
    const leg = b.joints.legAngle!,
      back = b.joints.headAngle!;
    leg.mechanism = example(leg, 'four', 160, 90);
    back.mechanism = example(back, 'direct', 120, 60, 1000, false);
  }
  return m;
}

test('front fold deforms the seating surface, keeps its lower seam attached and restores rest geometry', async () => {
  const rig = await fixture();
  try {
    const m = structuredClone(sample),
      left = m.seats[0],
      prev = left.joints.legAngle!;
    left.joints.legAngle = fromSeatFront(prev, rig.bounds(left.seat)!, rig.bounds(prev.node)!);
    const saved = JSON.parse(JSON.stringify(profile(m)));
    const j = saved.seats[0].joints.legAngle;
    assert.equal(problem(saved, rig), '');
    assert.ok(j.pivot[1] > prev.pivot[1] + 0.1 && j.pivot[1] < -0.07);
    const seat = rig.nodes.get(left.seat) as Mesh,
      right = rig.nodes.get(m.seats[1].seat) as Mesh;
    const original = seat.geometry,
      other = right.geometry,
      source = original.attributes.position;
    const rest = rig.rest.get(seat)!.world;
    const poses = m.seats.map(() => preset(m, 'welcome'));
    const vertices = Array.from({ length: source.count }, (_, i) =>
      new Vector3().fromBufferAttribute(source, i).applyMatrix4(rest),
    );
    const seam = vertices
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.y <= j.front.seamY && p.z >= j.front.seamZ);
    const top = vertices
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.y > -0.125 && p.z > -0.06 && p.z < 0.38);
    const base = vertices.map((p, i) => ({ p, i })).filter(({ p }) => p.y < -0.29 && p.z < 0.05);
    assert.ok(base.length);
    assert.ok(seam.length > 8 && top.length > 100);
    for (let angle = 0; angle <= 90; angle += 3) {
      poses[0].legAngle = angle;
      rig.pose(saved, poses, 0.25);
      const delta = jointDelta(j, m.drives.legAngle!, angle, 90);
      const at = (i: number) =>
        new Vector3().fromBufferAttribute(seat.geometry.attributes.position, i).applyMatrix4(rest);
      for (const { p, i } of seam) near(at(i).distanceTo(p.clone().applyMatrix4(delta)), 0, 2e-6);
      for (const { p, i } of base) near(at(i).distanceTo(p), 0, 2e-6);
      if (angle > 0) {
        const shifts = top.map(({ p, i }) => at(i).sub(p));
        assert.ok(shifts.every((v) => v.z > 0));
        assert.ok(shifts.some((v) => v.y < 0) && shifts.some((v) => v.y > 0));
        assert.ok(shifts.every((v) => v.toArray().every(Number.isFinite)));
      }
      assert.equal(right.geometry, other);
      near(vector(j.pivot).applyMatrix4(delta).distanceTo(vector(j.pivot)), 0);
    }
    poses[0].legAngle = 0;
    rig.pose(saved, poses, 0);
    assert.equal(seat.geometry, original);
    poses[0].legAngle = 50;
    rig.pose(saved, poses, 0);
    const legacy = structuredClone(sample);
    delete legacy.seats[0].motion;
    rig.pose(legacy, poses, 0);
    assert.equal(seat.geometry, original);
  } finally {
    rig.dispose();
  }
});
test('1001 poses preserve actuator distance, lengths, plate attachments and both drive mappings', () => {
  const m = model();
  for (const k of ['legAngle', 'headAngle'] as const) {
    const j = m.seats[0].joints[k]!,
      d = m.drives[k]!,
      link = j.mechanism!;
    const { path, error } = motion(j, d.stroke);
    assert.ok(path, error);
    const start = path.at(0);
    const span = k === 'legAngle' ? 90 : 60;
    near(path.angle, -span, 0.01);
    for (let i = 0; i <= 1000; i++) {
      const u = i / 1000,
        s = path.at(u),
        p = s.pins;
      near(p.e!.distanceTo(p.f!) * link.units, start.length + u * d.stroke);
      near(p.a!.distanceTo(p.f!), start.pins.a!.distanceTo(start.pins.f!));
      const f = fraction(d, u, j);
      near(extension(d, f, j), u);
      const mat = jointDelta(j, d, f * span, span);
      if (k === 'legAngle') {
        for (const [a, b] of [
          ['a', 'c'],
          ['c', 'd'],
          ['b', 'd'],
          ['c', 'f'],
        ] as const)
          near(p[a]!.distanceTo(p[b]!), start.pins[a]!.distanceTo(start.pins[b]!));
        for (const key of ['c', 'd'] as const)
          near(vector(link[key]!).applyMatrix4(mat).distanceTo(p[key]!), 0);
      } else near(vector(link.f).applyMatrix4(mat).distanceTo(p.f!), 0);
    }
  }
});
test('mirror preserves node identity and trajectory, reversing actuator recovers the original pose', () => {
  const m = model();
  const j = m.seats[0].joints.legAngle!,
    other = m.seats[1].joints.legAngle!;
  const mirrored = mirrorJoint(j, other, -0.005);
  assert.equal(mirrored.node, other.node);
  const path = motion(j, 160).path!,
    opposite = motion(mirrored, 160).path!;
  const end = path.at(1);
  const reverse = structuredClone(j),
    p = reverse.mechanism!;
  for (const k of ['c', 'd', 'f'] as const) p[k] = point(end.pins[k]!);
  p.retract = true;
  const reversePath = motion(reverse, 160).path!;
  for (const u of [0, 0.1, 0.25, 0.5, 0.75, 1]) {
    const a = path.at(u),
      b = opposite.at(u);
    near(a.pins.d!.x + b.pins.d!.x, -0.01);
    near(a.pins.d!.y, b.pins.d!.y);
    near(a.pins.d!.z, b.pins.d!.z);
    near(a.pins.f!.distanceTo(reversePath.at(1 - u).pins.f!), 0, 1e-5);
  }
});
test('independent hardware nodes follow both arms and the two actuator ends without scaling', async () => {
  const m = model(),
    j = m.seats[0].joints.legAngle!,
    d = m.drives.legAngle!,
    pins = j.mechanism!;
  pins.nodes = { input: 'AC', follower: 'BD', barrel: 'body', rod: 'shaft' };
  const path = motion(j, 160).path!;
  for (const u of [0, 0.15, 0.5, 0.88, 1]) {
    const transforms = jointTransforms(j, d, path.fraction(u) * 90, 90);
    const target = path.at(u).pins;
    for (const [node, p] of [
      ['AC', 'a'],
      ['AC', 'c'],
      ['AC', 'f'],
      ['BD', 'b'],
      ['BD', 'd'],
      ['body', 'e'],
      ['shaft', 'f'],
    ] as const) {
      const mat = transforms.get(node)!;
      near(mat.determinant(), 1);
      near(vector(pins[p]!).applyMatrix4(mat).distanceTo(target[p]!), 0);
    }
  }
  const rig = await fixture();
  pins.nodes = { rod: j.node };
  assert.match(problem(m, rig), /独立节点/);
  rig.dispose();
});
test('saved and exported profile reproduces runtime poses and rejects impossible setups', async () => {
  const rig = await fixture(),
    m = model();
  try {
    assert.equal(problem(m, rig), '');
    const saved = JSON.parse(JSON.stringify(profile(m)));
    assert.equal(problem(saved, rig), '');
    const poses = m.seats.map(() => preset(m, 'welcome'));
    const j = m.seats[0].joints.legAngle!,
      d = m.drives.legAngle!;
    const path = motion(j, 160).path!;
    for (const u of [0, 0.5, 1]) {
      poses[0].legAngle = 90 * fraction(d, u, j);
      rig.pose(saved, poses, 0.1);
      const got = vector(j.grip).applyMatrix4(rig.matrix(j.node));
      const expected = vector(j.grip).applyMatrix4(path.at(u).matrix).applyMatrix4(rig.offset.matrixWorld);
      near(got.distanceTo(expected), 0);
    }
    d.stroke = 950;
    assert.match(problem(m, rig), /行程/);
    d.stroke = 160;
    j.mechanism!.e = j.mechanism!.a!;
    assert.match(problem(m, rig), /死点/);
    j.mechanism = undefined;
    j.direction = [0, 0, 0];
    assert.match(problem(m, rig), /重合/);
    j.direction = [1, 2, 3];
    j.travel = [0, 0, 0];
    const p = vector(j.direction).add(vector(j.pivot));
    near(p.distanceTo(p.clone().applyMatrix4(jointDelta(j, d, 50, 90))), 0);
  } finally {
    rig.dispose();
  }
});
test('rim recognition and triangle contact sweep do not mutate live GLB indices', () => {
  const g = new CylinderGeometry(1, 1, 2, 32, 1, true);
  const center = rim(g, new Matrix4().makeTranslation(1, 3, 5), 0);
  assert.ok(center);
  near(center.distanceTo(new Vector3(1, 4, 5)), 0, 1e-5);
  const scene = new Group();
  const a = new Mesh(new BoxGeometry(1, 1, 1)),
    b = new Mesh(new BoxGeometry(1, 1, 1));
  b.position.x = 2;
  a.name = 'leg';
  b.name = 'arm';
  scene.add(a, b);
  const rig = new Rig(scene);
  rig.surfaces.set(a, '0:0');
  rig.surfaces.set(b, '1:0');
  const indices = a.geometry.index!.array.slice();
  const j = structuredClone(sample.seats[0].joints.legAngle!);
  j.mechanism = undefined;
  j.node = 'leg';
  j.pivot = [0, 0, 0];
  j.travel = [2, 0, 0];
  const checks = Array.from(sweep(rig, j, { stroke: 100, mid: 0.5, speed: 50 }, 90));
  const last = checks.at(-1)!;
  assert.equal(last.hits[0].name, 'arm');
  assert.ok(last.hits[0].u >= 0.5 && last.hits[0].u <= 0.525);
  assert.deepEqual(indices, a.geometry.index!.array);
  rig.dispose();
});

test('sculpt preserves slopes, softens dips only in smooth mode and caps displacement', () => {
  const top = new Float32Array(side * side);
  const dims = new Vector3(0.6, 0.22, 0.65);
  const plane = [
    new Vector3(0, 0.7, 0),
    new Vector3(1, 0.8, 0),
    new Vector3(1, 0.92, 1),
    new Vector3(0, 0.82, 1),
  ];
  rasterize(top, plane, [0, 1, 2, 0, 2, 3]);
  const c = (top.length - 1) / 2;
  near(top[c], 0.81);
  assert.deepEqual(sculptTargets(top, emptyShape(), dims, 0.13, 'smooth'), emptyShape());
  top[c] -= 0.09;
  top[c + 4] += 0.08;
  const cuts = sculptTargets(top, emptyShape(), dims, 0.13, 'flatten');
  assert.equal(cuts[c], 0);
  assert.ok(cuts[c + 4] < 0 && cuts.every((v) => v <= 0 && v >= -1800));
  const soft = sculptTargets(top, emptyShape(), dims, 0.13, 'smooth');
  assert.ok(soft[c] > 0 && soft[c + 4] < 0);
  assert.deepEqual(sculptTargets(top, cuts, dims, 0.13, 'restore'), emptyShape());
});

test('static cushion edits survive export, preview, folding and motion off without changing the GLB', async () => {
  const rig = await fixture();
  try {
    const model = structuredClone(sample),
      b = model.seats[0],
      leg = b.joints.legAngle;
    const seat = rig.nodes.get(b.seat) as Mesh,
      right = rig.nodes.get(model.seats[1].seat) as Mesh;
    const source = seat.geometry,
      other = right.geometry,
      world = rig.rest.get(seat).world;
    const box = rig.bounds(b.seat),
      dims = box.getSize(new Vector3());
    b.joints.legAngle = fromSeatFront(leg, box, rig.bounds(leg.node));
    const uv = Array.from({ length: source.attributes.position.count }, (_, i) =>
      new Vector3()
        .fromBufferAttribute(source.attributes.position, i)
        .applyMatrix4(world)
        .sub(box.min)
        .divide(dims),
    );
    const top = new Float32Array(side * side);
    rasterize(top, uv, source.index?.array);
    const shape = sculptTargets(top, emptyShape(), dims, 0.17, 'flatten');
    const poses = model.seats.map(() => preset(model, 'welcome'));
    rig.pose(model, poses, 0, { seat: b.seat, shape });
    const preview = seat.geometry.attributes.position.array.slice();
    rig.pose(model, poses, 0);
    assert.equal(seat.geometry, source);
    const edited = structuredClone(model);
    edited.seats[0].shape = shape;
    const saved = JSON.parse(JSON.stringify(profile(edited)));
    assert.equal(problem(saved, rig), problem(model, rig));
    rig.pose(saved, poses, 0);
    assert.deepEqual(seat.geometry.attributes.position.array, preview);
    let moved = 0;
    for (const deg of [0, 45, 90, 0]) {
      poses[0].legAngle = deg;
      rig.pose(model, poses, 0);
      const before = uv.map((_, i) =>
        new Vector3().fromBufferAttribute(seat.geometry.attributes.position, i).applyMatrix4(world),
      );
      rig.pose(saved, poses, 0);
      assert.equal(right.geometry, other);
      const pos = seat.geometry.attributes.position;
      for (const [i, p] of uv.entries()) {
        const delta = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(world).sub(before[i]);
        near(delta.x, 0, 1e-6);
        near(delta.z, 0, 1e-6);
        assert.ok(delta.y <= 1e-6);
        if (p.y <= 0.48) near(delta.y, 0, 1e-6);
        if (delta.y < -0.002) moved++;
      }
      if (!deg) assert.deepEqual(pos.array, preview);
    }
    assert.ok(moved > 0);
    const off = structuredClone(saved);
    off.seats[0].motion = false;
    off.seats[0].joints.legAngle = leg;
    poses[0].legAngle = 90;
    rig.pose(off, poses, 0);
    assert.deepEqual(seat.geometry.attributes.position.array, preview);
    assert.equal(rig.restGeometry(seat), source);
    saved.seats[0].shape[2] = 1801;
    assert.match(problem(saved, rig), /平滑/);
    saved.seats[0].shape = [];
    assert.match(problem(saved, rig), /平滑/);
  } finally {
    rig.dispose();
  }
});
