import { planVoice } from '../src/lib/voiceTiming';
import { executeVoice, parseVoice, samples } from '../src/lib/voice';
import { t } from '../src/i18n';
import { lightColor, readColor } from '../src/lib/lightColor';

import { DragMeter, lastDrag } from '../src/lib/dragMeter';
import test from 'node:test';
import assert from 'node:assert/strict';
import { capture, changeSeats, createState, recall, scenes, stopComfort, values } from '../src/control';
import { getDefaultModelConfig } from '../src/models';

const config = getDefaultModelConfig('sofa_recliner');
test('单座操作仅作用于目标座位', () => {
  const before = createState();
  const after = changeSeats({ ...before, selection: 'right' }, config, { ...scenes.sleep, heating: 2 });
  assert.equal(after.leftSeat, before.leftSeat);
  assert.equal(after.rightSeat.heating, 2);
  assert.equal(after.rightSeat.headAngle, 55);
  assert.equal(before.rightSeat.heating, 0);
});
test('联动展示分值，微调保留差值，拖动对齐', () => {
  const s = createState();
  s.rightSeat.headAngle = 30;
  s.leftSeat.headAngle = 7;
  const moved = changeSeats(s, config, (seat) => ({ headAngle: seat.headAngle + 1 }));
  assert.deepEqual(values(moved, 'headAngle'), [8, 31]);
  assert.deepEqual(values(changeSeats(moved, config, { headAngle: 20 }), 'headAngle'), [20]);
});
test('按模型配置限幅，拒绝非有限值', () => {
  const s = createState();
  const moved = changeSeats(
    s,
    { ...config, seatConfig: { headAngleRange: [5, 50] } },
    { headAngle: 0, legAngle: 115, massage: NaN, heating: 6 },
  );
  assert.deepEqual(moved.leftSeat, { ...s.leftSeat, headAngle: 5, legAngle: 90, heating: 3 });
  assert.equal(changeSeats(s, config, { legAngle: -1 }).rightSeat.legAngle, 0);
});
test('恢复双座记忆不启动舒适功能', () => {
  const s = createState();
  s.leftSeat.heating = 3;
  s.rightSeat.headAngle = 5;
  const restored = recall(createState(), config, capture(s, '两个人'));
  assert.deepEqual(values(restored, 'headAngle'), [0, 5]);
  assert.deepEqual(values(restored, 'heating'), [0]);
});
test('恢复单座记忆不影响另一个人', () => {
  const s = createState();
  const mem = capture({ ...s, selection: 'left' }, '左');
  const after = recall(changeSeats(s, config, scenes.sleep), config, mem);
  assert.equal(after.selection, 'left');
  assert.equal(after.rightSeat.legAngle, 80);
  assert.equal(after.leftSeat.legAngle, 0);
});
test('断连和锁定均阻止直接调节及调用记忆', () => {
  const s = createState();
  for (const state of [
    { ...s, connected: false },
    { ...s, locked: true },
  ]) {
    assert.equal(changeSeats(state, config, scenes.sleep), state);
    assert.equal(recall(state, config, capture(s, '测试')), state);
  }
});
test('定时结束可在锁定时关闭两座全部舒适功能，保留坐姿', () => {
  const s = createState();
  const active = changeSeats(s, config, { massage: 1, heating: 2, ventilation: 3 });
  const after = stopComfort({ ...active, deadline: 1234, selection: 'right', locked: true });
  assert.equal(after.deadline, null);
  assert.deepEqual(after.leftSeat, s.leftSeat);
  assert.deepEqual(after.rightSeat, s.rightSeat);
});
test('帧率只采集连续调节，短按与静止不覆盖上一条记录', () => {
  const meter = new DragMeter();
  meter.frame(0);
  meter.end();
  assert.equal(lastDrag(), null);
  for (let i = 0; i <= 60; i++) {
    const ms = i * 20;
    meter.changed(ms);
    meter.frame(ms);
  }
  meter.end();
  assert.deepEqual(lastDrag(), { fps: 50, seconds: 1.2, maxGap: 20 });
  meter.changed(3000);
  meter.frame(3010);
  meter.frame(6010);
  meter.end();
  assert.deepEqual(lastDrag(), { fps: 50, seconds: 1.2, maxGap: 20 });
});

test('模拟语音只改变指定座椅，遵守锁定和断开状态', () => {
  const s = createState();
  const { state } = executeVoice(s, config, '帮我右座通风三档');
  assert.equal(state.rightSeat.ventilation, 3);
  assert.equal(state.leftSeat, s.leftSeat);
  for (const blocked of [
    { ...s, locked: true },
    { ...s, connected: false },
  ]) {
    for (const key of samples) assert.equal(executeVoice(blocked, config, t('zh', key)).state, blocked);
  }
  assert.equal(executeVoice(s, config, '请打开飞行模式').state, s);
  assert.equal(parseVoice('空调调到2.4度', 'zh'), undefined);
  assert.equal(parseVoice('加热4档', 'zh'), undefined);
});
test('观影与阅读场景联动双座、灯光和窗帘，保留音量及空调', () => {
  const s = executeVoice(createState(), config, '把空调调到 26 度').state;
  const next = executeVoice({ ...s, selection: 'left' }, config, '开启观影模式').state;
  assert.equal(next.rightSeat.legAngle, scenes.movie.legAngle);
  assert.equal(next.leftSeat.headAngle, scenes.movie.headAngle);
  assert.equal(next.rgb.brightness, 25);
  assert.equal(next.room.curtainsOpen, false);
  const read = executeVoice(next, config, '开启阅读模式').state;
  assert.equal(read.room.curtainsOpen, true);
  assert.equal(read.room.ac, 26);
  assert.equal(read.audio.volume, s.audio.volume);
  for (const l of ['zh', 'en', 'de', 'es', 'ja'])
    for (const key of samples) {
      assert.equal(parseVoice(t(l, key), l)?.key, key);
    }
});
test('色相环和自定义色值可以双向转换，边缘连续', () => {
  for (const color of ['#000000', '#ffffff', '#0000ff', '#f69d55', '#4bcbd6', '#e3f608', '#6633ce']) {
    const { hue, saturation, value } = readColor(color);
    assert.equal(lightColor(hue, saturation, value), color);
  }
  assert.equal(lightColor(360, 1), '#ff0000');
  assert.equal(lightColor(120, 1), '#00ff00');
  assert.equal(lightColor(240, 1), '#0000ff');
  assert.equal(lightColor(351, 0), '#ffffff');
});
test('模拟语音的等待、说话和识别时间分别采样，只在成功时进入执行阶段', () => {
  const plan = (scenario: number, delay: number) => {
    let first = true;
    return planVoice(() => {
      if (first) {
        first = false;
        return scenario;
      }
      return delay;
    });
  };
  for (const [scenario, expected] of [
    [0, 'waiting listening recognizing heard done'],
    [0.68, 'waiting prompt listening recognizing heard done'],
    [0.8, 'waiting listening recognizing processing heard done'],
    [0.88, 'waiting prompt silence'],
    [0.94, 'waiting listening recognizing processing unclear'],
  ] as const) {
    const fast = plan(scenario, 0),
      slow = plan(scenario, 0.999999);
    assert.equal(fast.map((s) => s.phase).join(' '), expected);
    assert.equal(slow.map((s) => s.phase).join(' '), expected);
    assert.ok(fast.every((s) => s.ms > 0));
    assert.ok(slow.reduce((sum, s) => sum + s.ms, 0) < 18000);
    assert.notDeepEqual(fast, slow);
  }
  const inputs = [0.2, 0.25, 0.5, 0.75, 0.6];
  assert.deepEqual(
    planVoice(() => inputs.shift()!).map((s) => s.ms),
    [525, 1225, 1200, 1270, 2000],
  );
});
test('静默和识别超时不会生成待执行指令，延迟识别有明确上限', () => {
  for (const r of [0, 0.3, 0.7, 0.999999]) {
    for (const [profile, low, high] of [
      [0.74, 3000, 5300],
      [0.84, 2700, 4900],
      [0.89, 6500, 8500],
      [0.99, 5500, 7500],
    ]) {
      const values = [profile];
      const phases = planVoice(() => values.shift() ?? r);
      const keys =
        profile === 0.74 || profile === 0.89 ? ['waiting', 'prompt'] : ['recognizing', 'processing'];
      const duration = phases.reduce((n, s) => (keys.includes(s.phase) ? n + s.ms : n), 0);
      assert.ok(duration >= low && duration <= high);
      assert.equal(
        phases.some((s) => s.phase === 'heard'),
        profile < 0.88,
      );
    }
  }
});
