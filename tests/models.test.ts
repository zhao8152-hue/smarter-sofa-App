import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { sample } from '../src/studio/catalog';
import {
  capture,
  changeSeats,
  createState,
  recall,
  seatIds,
  stopComfort,
  values,
  preset,
  seatList,
} from '../src/control';
import { Rig, problem, profile, loadRig, newProduct } from '../src/studio/binding';
import { fraction, extension, vector } from '../src/lib/rig';
import { executeVoice, sampleList } from '../src/lib/voice';
import { periods } from '../src/lib/comfortEffects';

const read = async (file: string) => loadRig(Uint8Array.from(readFileSync(file)).buffer);
test('四座单独调节、联动、独立记忆和统一关停', () => {
  const m = structuredClone(sample);
  m.seats.push(...m.seats);
  m.drives.neckAngle = { ...m.drives.headAngle! };
  m.seatConfig.neckAngleRange = [3, 25];
  m.features.heating = 0;
  let s = createState(m);
  for (const [i, id] of seatIds(s).entries())
    s = changeSeats({ ...s, selection: id }, m, {
      headAngle: i * 10,
      neckAngle: i * 10,
      heating: 1,
      ventilation: i + 2,
    });
  s.selection = 'both';
  assert.deepEqual(values(s, 'headAngle'), [0, 10, 20, 30]);
  assert.deepEqual(values(s, 'neckAngle'), [3, 10, 20, 25]);
  assert.deepEqual(values(s, 'heating'), [0]);
  assert.deepEqual(values(s, 'ventilation'), [2, 3, 4, 5]);
  const mem = capture(s, '全座');
  const reset = changeSeats(s, m, preset(m, 'welcome'));
  const restored = recall(stopComfort(reset), m, mem);
  assert.deepEqual(values(restored, 'neckAngle'), [3, 10, 20, 25]);
  assert.deepEqual(values(restored, 'headAngle'), [0, 10, 20, 30]);
  assert.deepEqual(values(restored, 'ventilation'), [0]);
  assert.equal(restored.deadline, null);
});
test('单座没有右座指令，语音和特效遵循型号档位', () => {
  const m = structuredClone(sample);
  m.seats.length = 1;
  m.features.rgb = false;
  m.features.massage = 0;
  const s = createState(m);
  assert.deepEqual(seatIds(s), ['left']);
  for (const key of ['movieCmd', 'lightOn', 'ventCmd', 'heatCmd', 'massageCmd'] as const)
    assert(!sampleList(m).includes(key));
  assert.equal(executeVoice(s, m, '右座通风三档').state, s);
  assert.equal(executeVoice(s, m, '打开通风五档').state.leftSeat.ventilation, 5);
  assert.equal(executeVoice(s, m, '打开加热五档').state, s);
  for (const list of Object.values(periods))
    for (let i = 2; i <= 5; i++) assert(list[i] < list[i - 1] && list[i] > 0);
});
test('半程校准单调且可逆', () => {
  for (const mid of [0.05, 0.33, 0.5, 0.74, 0.95]) {
    const d = { mid, stroke: 140, speed: 40 };
    for (let i = 0; i <= 100; i++) assert(Math.abs(extension(d, fraction(d, i / 100)) - i / 100) < 1e-10);
  }
});
test('样板网格可绑定，重复、越界和损坏配置不允许应用', async () => {
  const r = await read('public/models/sofa_recliner.glb');
  const m = structuredClone(sample);
  assert.equal(problem(m, r), '');
  assert.equal(r.auto(2, 0).seat, 'seat_left');
  assert.equal(r.auto(2, 1).joints.legAngle!.node, 'legrest_right');
  const j = m.seats[0].joints.headAngle!;
  const poses = seatList(createState(m));
  r.pose(m, poses, 0);
  const before = vector(j.pivot).applyMatrix4(r.matrix(j.node));
  const old = vector(j.grip).applyMatrix4(r.matrix(j.node));
  poses[0].headAngle = 45;
  r.pose(m, poses, 0);
  assert(before.distanceTo(vector(j.pivot).applyMatrix4(r.matrix(j.node))) < 1e-6);
  assert(old.distanceTo(vector(j.grip).applyMatrix4(r.matrix(j.node))) > 0.05);
  m.features.heating = 6;
  assert(problem(m, r));
  m.features.heating = 3;
  j.pivot = [0, NaN, 0];
  assert(problem(m, r));
  j.pivot = [0, 0, 0];
  j.node = 'backrest_right';
  assert(problem(m, r));
  assert(!('bytes' in profile(m)) && !('photo' in profile(m)));
  r.dispose();
  await assert.rejects(loadRig(new ArrayBuffer(18)));
});
test('分组和嵌套关节保留父子关系、世界转轴、特效投影', () => {
  const scene = new Group(),
    base = new Group(),
    back = new Group();
  base.position.set(1, 1, 0.5);
  base.rotation.y = 0.35;
  scene.add(base);
  const head = new Mesh(new BoxGeometry()),
    seat = new Mesh(new BoxGeometry());
  head.position.y = 1;
  seat.name = 'seat';
  head.name = 'headrest';
  back.name = 'backrest';
  base.add(back, seat);
  back.add(head, new Mesh(new BoxGeometry()));
  const r = new Rig(scene),
    m = newProduct(r, 'test', new Blob());
  delete m.drives.legAngle;
  m.drives.neckAngle = m.drives.headAngle;
  m.seatConfig.neckAngleRange = [0, 30];
  assert.equal(problem(m, r), '');
  const poses = seatList(createState(m));
  poses[0].headAngle = 40;
  const p = m.seats[0].joints.neckAngle!.pivot;
  r.pose(m, poses, 0.2);
  const before = vector(p).applyMatrix4(r.matrix('headrest'));
  poses[0].neckAngle = 26;
  r.pose(m, poses, 0.2);
  const after = vector(p).applyMatrix4(r.matrix('headrest'));
  assert(before.distanceTo(after) < 1e-6);
  assert.equal(head.parent, back);
  const camera = new PerspectiveCamera(12.42, 4 / 3, 0.1, 30);
  camera.position.set(0, 1.65, 9);
  camera.lookAt(new Vector3(0, 0.522, 0));
  camera.updateMatrixWorld();
  const zones = r.zones(camera, m.seats[0]);
  assert(Number.isFinite(zones.top.x) && zones.cushion.dx > 0);
  r.dispose();
});
test('导出的原款 GLB 保留靠背和腿托组', { skip: !existsSync('release/Cognac-Duo.glb') }, async () => {
  const r = await read('release/Cognac-Duo.glb');
  const product = newProduct(r, 'Cognac Duo', new Blob());
  assert.equal(problem(product, r), '');
  for (const b of product.seats)
    for (const j of Object.values(b.joints)) assert(r.nodes.get(j.node)!.children.length > 0);
  r.dispose();
});
