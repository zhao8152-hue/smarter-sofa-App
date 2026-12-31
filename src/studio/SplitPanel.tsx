import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Crosshair, Eye, Scissors, Download, Undo2, Grid3X3, Plus, Minus } from 'lucide-react';
import type { ModelConfig } from '../types';
import { keys, type Role } from '../lib/rig';
import type { Rig } from './binding';
import { sample, sampleUrl } from './catalog';
import { faces, type PaintState, type SplitPick } from './paint';
import type { Masks } from './reduce';
import type { Partition, Method, Job } from './split';
import SplitWorker from './split.worker?worker&inline';

type Action = SplitPick['action'];
const tools = [
  ['island', '连通块'],
  ['surface', '智能选区'],
  ['box', '穿透框选'],
  ['fill', '整片'],
  ['brush', '涂抹'],
  ['erase', '擦除'],
] as const;
const titles = {
  island: '点一下选中相连的完整零件，包含背面。可连续点选多个零件。',
  surface: '悬停预览曲面，松手选中。转动到背面补选，避免只拆出一层皮。',
  box: '拖出矩形，按三角面中心穿透选择前后所有层。请从侧面核对范围。',
  fill: '点击选择当前网格中的整个图元，适合按材质分开的表面。',
  brush: '拖动加选表面的三角面，适合修补遗漏的小区域。',
  erase: '拖动擦除选区中的三角面，不会删除模型表面。',
};
const names: Record<Role, string> = {
  seat: 'seat',
  arm: 'armrest',
  headAngle: 'backrest',
  legAngle: 'legrest',
  neckAngle: 'headrest',
  waistAngle: 'lumbar',
};
const format = (n: number) => n.toLocaleString('en-US');
function deliver(blob: Blob, code: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (code.replace(/[^一-龥\w-]/g, '_') || 'sofa') + '-split.glb';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function sources(rig?: Rig) {
  const groups = new Map<number, { id: number; title: string; count: number }>();
  if (rig)
    for (const [o, k] of rig.surfaces) {
      const id = Number(k.split(':')[0]);
      const item = groups.get(id) ?? { id, title: rig.idOf(o) ?? '网格 ' + (id + 1), count: 0 };
      item.count += faces(o.geometry);
      groups.set(id, item);
    }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}
type Output = { bytes: ArrayBuffer; names: string[]; counts: number[] };
type Step = { before: ModelConfig; after: Blob };
export function useSplit(
  rig: Rig | undefined,
  m: ModelConfig,
  active: boolean,
  index: number,
  commit: (model: ModelConfig, node?: string, role?: Role) => Promise<boolean>,
  binding: () => void,
) {
  const [snap, setSnap] = useState(true),
    [isolate, solo] = useState(false),
    [picking, pick] = useState(false);
  const list = useMemo(() => sources(rig), [rig]);
  const [chosen, choose] = useState<number>(),
    [action, tool] = useState<Action>('island'),
    [auto, mode] = useState(false);
  const [method, groupBy] = useState<Method>('islands'),
    [role, assign] = useState<Role | ''>(''),
    [name, rename] = useState('part');
  const [subtract, minus] = useState(false),
    [radius, resize] = useState(26),
    [wire, lines] = useState(false);
  const [scope, precision] = useState<'small' | 'normal' | 'wide'>('normal');
  const [analysis, analyze] = useState<Partition>(),
    [notice, say] = useState(''),
    [error, warn] = useState('');
  const [count, tally] = useState(0),
    [revision, update] = useState(0),
    [reading, scan] = useState(false),
    [running, work] = useState(false);
  const history = useRef<Masks[]>([]),
    steps = useRef<Step[]>([]);
  const mesh = list.find((v) => v.id === chosen) ?? list[0];
  const id = mesh?.id,
    kind = auto ? method : 'islands';
  const masks = useMemo<Masks>(() => new Map(), [rig, id]);
  const available = analysis?.counts.length ?? 0;
  const last = steps.current.at(-1);
  const canUndo = !!last && last.after === m.bytes;
  const session = useRef(0);
  useEffect(() => {
    if (steps.current.at(-1)?.after !== m.bytes) {
      steps.current = [];
      say('');
    }
    choose(undefined);
    solo(false);
    pick(false);
    assign('');
    rename('part');
  }, [rig]);
  useEffect(() => {
    solo(false);
    pick(false);
  }, [id, active, auto]);
  useEffect(() => {
    if (!count) solo(false);
  }, [count]);
  function selectMesh(value: number) {
    choose(value);
    pick(false);
    say('');
    if (value !== id) tool('island');
  }
  useEffect(() => {
    history.current = [];
    tally(0);
    warn('');
    analyze(undefined);
  }, [masks]);
  useEffect(() => {
    if (!active || id == null) return;
    const w = new SplitWorker();
    let alive = true;
    scan(true);
    warn('');
    analyze(undefined);
    const finish = () => {
      w.terminate();
      if (alive) scan(false);
    };
    w.onmessage = (e) => {
      if (alive) {
        if (e.data.error) warn(e.data.error);
        else {
          analyze(e.data.groups);
          if (!auto && action === 'island' && e.data.groups.counts.length === 1) tool('surface');
        }
      }
      finish();
    };
    w.onerror = () => {
      if (alive) warn('无法分析模型。');
      finish();
    };
    (async () => {
      const bytes = m.bytes
        ? await m.bytes.arrayBuffer()
        : await fetch(sampleUrl).then((r) => r.arrayBuffer());
      if (alive)
        w.postMessage({ op: 'inspect', mesh: id, method: kind, bytes, sample: !m.bytes } satisfies Job, [
          bytes,
        ]);
    })().catch(() => {
      if (alive) warn('无法读取模型。');
      finish();
    });
    return () => {
      alive = false;
      w.terminate();
    };
  }, [id, rig, active, kind, auto]);
  useEffect(() => {
    assign('');
    rename('part');
  }, [index]);
  const activeWorker = useRef<Worker>(null);
  useEffect(
    () => () => {
      session.current++;
      activeWorker.current?.terminate();
    },
    [],
  );
  const split = useRef<SplitPick>(null);
  const settings = useRef<PaintState['settings']['current']>(null);
  useLayoutEffect(() => {
    split.current = { mesh: id, action, groups: analysis, preview: auto, subtract, snap, isolate };
    settings.current = {
      tool: action === 'surface' ? 'smart' : action === 'brush' || action === 'erase' ? action : 'fill',
      radius,
      scope,
      weight: 100,
      clip: false,
    };
  }, [id, action, analysis, auto, subtract, radius, scope, snap, isolate]);
  const paint = useMemo<PaintState>(() => {
    const preview: Masks = new Map();
    if (auto && analysis && available > 1)
      for (const [k, g] of analysis.ids)
        preview.set(
          k,
          Uint8Array.from(g, (v) => [12, 96, 43, 76, 26, 59][v % 6]),
        );
    function begin() {
      if (history.current.length >= 12) history.current.shift();
      history.current.push(new Map([...masks].map(([k, v]) => [k, v.slice()])));
    }
    function changed() {
      let selected = 0;
      for (const a of masks.values()) for (const v of a) if (v) selected++;
      tally(selected);
    }
    return {
      settings,
      split,
      masks: auto ? preview : masks,
      revision,
      begin,
      changed,
      rollback: () => revise('undo'),
    };
  }, [masks, revision, auto, analysis, isolate]);
  function revise(what: 'undo' | 'clear' | 'flip') {
    if (what !== 'undo') paint.begin();
    if (what === 'flip') {
      for (const [key, g] of analysis.ids) {
        const old = masks.get(key);
        masks.set(
          key,
          Uint8Array.from(g, (_, i) => (old?.[i] ? 0 : 100)),
        );
      }
    } else {
      masks.clear();
      if (what === 'undo') for (const [k, v] of history.current.pop() ?? []) masks.set(k, v);
    }
    paint.changed();
    update((v) => v + 1);
  }
  async function apply() {
    if (running || !analysis) return;
    const token = ++session.current;
    work(true);
    warn('');
    say('');
    try {
      const groups: Partition = auto
        ? analysis
        : {
            counts: [mesh.count - count, count],
            ids: new Map(
              [...analysis.ids].map(([k, g]) => [
                k,
                Uint32Array.from(g, (_, i) => (masks.get(k)?.[i] ? 1 : 0)),
              ]),
            ),
          };
      const bytes = m.bytes
        ? await m.bytes.arrayBuffer()
        : await fetch(sampleUrl).then((r) => r.arrayBuffer());
      if (session.current !== token) return;
      const w = new SplitWorker();
      activeWorker.current = w;
      const output = await new Promise<Output>((resolve, reject) => {
        w.onerror = () => reject(Error('拆件失败，已保留原模型。'));
        w.onmessage = (e) => (e.data.error ? reject(Error(e.data.error)) : resolve(e.data.result));
        w.postMessage({ op: 'split', mesh: id, groups, name, bytes, sample: !m.bytes } satisfies Job, [
          bytes,
        ]);
      });
      if (session.current !== token) return;
      const blob = new Blob([output.bytes], { type: 'model/gltf-binary' });
      const next = { ...m, bytes: blob, id: sample.id, photo: undefined, zones: undefined };
      if (!canUndo) next.name = m.name.slice(0, 27) + ' · 拆件';
      if (!(await commit(next, output.names[0], (!auto && role) || undefined))) return;
      if (steps.current.length >= 8) steps.current.shift();
      steps.current.push({ before: m, after: blob });
      say(
        auto
          ? '已拆为 ' + output.counts.length + ' 件，最大块保留原节点。'
          : '已拆出 ' + output.names[0] + (role ? '，已绑定座位 ' + (index + 1) + ' 的' + keys[role] : ''),
      );
      mode(false);
      tool('island');
      minus(false);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      activeWorker.current?.terminate();
      activeWorker.current = null;
      work(false);
    }
  }
  async function undo() {
    if (!canUndo) return;
    work(true);
    try {
      if (await commit(last.before)) {
        steps.current.pop();
        say('已恢复上一步的模型和绑定。');
      }
    } finally {
      work(false);
    }
  }
  const disabled = running || reading || !analysis;
  const panel = (
    <div className="split-panel">
      <div className="st-roles">
        <button aria-pressed={!auto} onClick={() => mode(false)}>
          选面拆件
        </button>
        <button aria-pressed={auto} onClick={() => mode(true)}>
          自动拆件
        </button>
      </div>
      <div className="cut-source">
        <label>
          源网格
          <select
            aria-label="源网格"
            value={id ?? ''}
            onChange={(e) => {
              selectMesh(+e.target.value);
            }}
          >
            {list.map((v) => (
              <option value={v.id} key={v.id}>
                {v.title} · {format(v.count)} 面
              </option>
            ))}
          </select>
        </label>
        {list.length > 1 && (
          <button
            aria-label="拾取源网格"
            title="点选模型切换网格"
            aria-pressed={picking}
            onClick={() => {
              solo(false);
              pick(!picking);
            }}
          >
            <Crosshair size={17} />
          </button>
        )}
      </div>
      {picking && <p className="cut-result">在画面中点击要处理的网格。切换时会清除选区。</p>}
      {auto && (
        <div className="scope-options">
          {(
            [
              ['islands', '按连通块'],
              ['materials', '按材质'],
            ] as const
          ).map(([k, title]) => (
            <button key={k} aria-pressed={method === k} onClick={() => groupBy(k)}>
              {title}
            </button>
          ))}
        </div>
      )}
      <div className="reduce-stat">
        <span>
          源三角面<b>{format(mesh?.count ?? 0)}</b>
        </span>
        <span>
          {kind === 'materials' ? '材质分组' : '连通块'}
          <b>{reading ? '…' : format(available)}</b>
        </span>
        <span>
          {auto ? '可拆为' : '已选面'}
          <b>{auto ? available + ' 件' : format(count)}</b>
        </span>
      </div>
      {notice && (
        <p className="cut-result" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="st-notice" role="alert">
          {error}
        </p>
      )}
      {!auto ? (
        <>
          <div className="st-roles">
            {tools.map(([id, title]) => (
              <button
                key={id}
                aria-pressed={action === id}
                disabled={id === 'island' && available < 2}
                onClick={() => {
                  tool(id);
                  minus(false);
                }}
              >
                {title}
              </button>
            ))}
          </div>
          {action === 'surface' && (
            <div className="scope-options">
              {(
                [
                  ['small', '精细'],
                  ['normal', '标准'],
                  ['wide', '宽松'],
                ] as const
              ).map(([k, t]) => (
                <button key={k} aria-pressed={scope === k} onClick={() => precision(k)}>
                  {t}
                </button>
              ))}
            </div>
          )}
          {(action === 'brush' || action === 'erase') && (
            <label>
              笔刷半径 · {radius} px
              <input type="range" min={4} max={90} value={radius} onChange={(e) => resize(+e.target.value)} />
            </label>
          )}
          {action === 'box' && available > 1 && (
            <label className="st-switch">
              吸附完整连通块
              <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />
            </label>
          )}
          <p>
            {action === 'box' && snap && available > 1
              ? '框住一个块至少一半的面，即选中完整零件。关闭后可按面精确框选。'
              : titles[action]}
          </p>
          <div className="split-edit">
            {action !== 'erase' && (
              <>
                <button onClick={() => minus(false)} aria-pressed={!subtract}>
                  <Plus size={13} />
                  加选
                </button>
                <button onClick={() => minus(true)} aria-pressed={subtract}>
                  <Minus size={13} />
                  减选
                </button>
              </>
            )}
            <button disabled={disabled} onClick={() => revise('flip')}>
              反选
            </button>
            <button disabled={!history.current.length} onClick={() => revise('undo')}>
              撤销
            </button>
            <button disabled={!count} onClick={() => revise('clear')}>
              清空
            </button>
          </div>
          <button
            className="solo"
            aria-pressed={isolate}
            disabled={!count}
            onClick={() => {
              pick(false);
              solo(!isolate);
            }}
          >
            <Eye size={15} />
            {isolate ? '显示全部' : '只看选区'}
          </button>
          <label>
            拆出后绑定 · 座位 {index + 1}
            <select
              aria-label="拆出后绑定"
              value={role}
              onChange={(e) => {
                const v = e.target.value as Role | '';
                assign(v);
                const side =
                  index === 0
                    ? 'left'
                    : index === m.seats.length - 1
                      ? 'right'
                      : index === 1
                        ? 'middle'
                        : 'middle2';
                rename(v ? names[v] + '_' + side : 'part');
              }}
            >
              <option value="">仅创建节点</option>
              {(Object.keys(keys) as Role[]).map((k) => (
                <option key={k} value={k}>
                  {keys[k]}
                </option>
              ))}
            </select>
          </label>
          {role && <p>将更新该座位的{keys[role]}绑定。请在运动校准中检查转轴。</p>}
          {count === mesh?.count && <p className="st-notice">请减选部分面，原网格必须保留至少一个面。</p>}
        </>
      ) : (
        <p>
          {available < 2
            ? '当前只有一组。换一种拆分方式，或使用选面拆件。'
            : '颜色标示不同分块。最大块保留原节点，其余分块将各自生成独立节点。'}
        </p>
      )}
      <label>
        {auto ? '新节点前缀' : '部件名称'}
        <input aria-label="部件名称" maxLength={48} value={name} onChange={(e) => rename(e.target.value)} />
      </label>
      <button
        className="st-save"
        disabled={
          disabled || picking || !name.trim() || (auto ? available < 2 : !count || count >= mesh?.count)
        }
        onClick={apply}
      >
        <Scissors size={16} />
        {running ? '处理中…' : auto ? '按分组拆件' : '拆出选区'}
      </button>
      <div className="st-roles">
        <button aria-pressed={wire} onClick={() => lines(!wire)}>
          <Grid3X3 size={14} />
          线框
        </button>
        <button disabled={!canUndo} onClick={undo}>
          <Undo2 size={14} />
          撤销拆件
        </button>
        <button disabled={!m.bytes} onClick={() => deliver(m.bytes, m.code)}>
          <Download size={14} />
          导出 GLB
        </button>
      </div>
      <button className="st-link" onClick={binding}>
        前往部件绑定 →
      </button>
      <p>沿现有三角面边界分离，不自动封口。切换源网格会清除选区。撤销拆件会恢复当时的绑定和参数。</p>
    </div>
  );
  return {
    panel,
    running,
    wire: active && wire,
    paint: active && !disabled && !picking ? paint : undefined,
    pickSource: active && picking ? selectMesh : undefined,
  };
}
