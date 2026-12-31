import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import type { Scope } from './smart';
import {
  WandSparkles,
  Brush,
  PaintBucket,
  Eraser,
  Undo2,
  Trash2,
  Download,
  Check,
  Layers,
  Grid3X3,
} from 'lucide-react';
import type { ModelConfig } from '../types';
import { sampleUrl } from './catalog';
import { loadRig, type Rig } from './binding';
import { countFaces, type PaintState, type Tool } from './paint';
import type { Masks, Result, Stats } from './reduce';
import ReduceWorker from './reduce.worker?worker&inline';

type Preview = { rig: Rig; blob: Blob; stats: Stats; originalSize: number };
const number = (n: number) => n.toLocaleString('en-US');
const size = (n: number) =>
  n >= 1048576 ? (n / 1048576).toFixed(2) + ' MiB' : Math.round(n / 1024) + ' KiB';
const tools = [
  ['smart', '智能选区', WandSparkles],
  ['brush', '涂抹', Brush],
  ['fill', '整块', PaintBucket],
  ['erase', '擦除', Eraser],
] as const;
function download(blob: Blob, code: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (code.replace(/[^一-龥\w-]/g, '_') || 'Sofa') + '-optimized.glb';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export function useReduction(
  rig: Rig | undefined,
  m: ModelConfig,
  active: boolean,
  apply: (blob: Blob) => Promise<void>,
  restore?: () => Promise<void>,
) {
  const [weighted, mode] = useState(false),
    [tool, choose] = useState<Tool>('smart');
  const [scope, setScope] = useState<Scope>('normal'),
    [clip, setClip] = useState(true);
  const [percent, target] = useState(50),
    [radius, resize] = useState(32),
    [weight, strength] = useState(100);
  const [revision, refresh] = useState(0),
    [{ painted, area }, tally] = useState({ painted: 0, area: 0 });
  // Canvas events live in a second React root. Publish the current brush before
  // the next pointer event, without reconstructing overlays for each slider tick.
  const settings = useRef({ tool, radius, weight, scope, clip });
  useLayoutEffect(() => {
    settings.current = { tool, radius, weight, scope, clip };
  }, [tool, radius, weight, scope, clip]);
  const [wire, lines] = useState(false),
    [result, show] = useState<Preview>(),
    [after, compare] = useState(true);
  const [progress, tick] = useState<number>(),
    [error, warn] = useState('');
  const history = useRef<Masks[]>([]),
    worker = useRef<Worker>(null),
    epoch = useRef(0);
  const masks = useMemo<Masks>(() => new Map(), [rig]);
  const total = useMemo(() => (rig ? countFaces(rig) : 0), [rig]);
  const running = progress !== undefined;
  function cancel() {
    epoch.current++;
    worker.current?.terminate();
    worker.current = null;
    tick(undefined);
  }
  useEffect(() => {
    history.current = [];
    tally({ painted: 0, area: 0 });
    warn('');
    show(undefined);
    return () => {
      epoch.current++;
      worker.current?.terminate();
      worker.current = null;
    };
  }, [rig]);
  useEffect(() => () => result?.rig.dispose(), [result]);
  const paint = useMemo<PaintState>(() => {
    function begin() {
      const list = history.current;
      if (list.length >= 12) list.shift();
      list.push(new Map([...masks].map(([k, v]) => [k, v.slice()])));
    }
    function changed() {
      let n = 0,
        sum = 0;
      for (const mask of masks.values())
        for (const w of mask)
          if (w) {
            n++;
            sum += w;
          }
      tally({ painted: n, area: sum / 100 });
    }
    return { masks, settings, begin, changed, revision, rollback: () => reset(true) };
  }, [masks, revision]);
  function reset(undo: boolean) {
    if (!undo) paint.begin();
    masks.clear();
    if (undo) for (const [k, v] of history.current.pop() ?? []) masks.set(k, v);
    paint.changed();
    refresh((x) => x + 1);
  }
  async function run() {
    const token = ++epoch.current;
    warn('');
    tick(0);
    try {
      const bytes = m.bytes
        ? await m.bytes.arrayBuffer()
        : await fetch(sampleUrl).then((r) => r.arrayBuffer());
      if (epoch.current !== token) return;
      const originalSize = bytes.byteLength;
      const w = new ReduceWorker();
      worker.current = w;
      const data = await new Promise<Result>((resolve, reject) => {
        w.onmessage = (e) => {
          if (e.data.error) reject(new Error(e.data.error));
          else if (e.data.result) resolve(e.data.result);
          else tick(e.data.progress);
        };
        w.onerror = (e) => reject(new Error(e.message || '浏览器无法运行减面任务'));
        w.postMessage({ bytes, percent, masks: weighted ? masks : new Map(), sample: !m.bytes }, [bytes]);
      });
      if (epoch.current !== token) return;
      if (data.stats.before === data.stats.after)
        throw Error('保护区域或边界已限制减面，没有可安全移除的三角面。');
      const reduced = await loadRig(data.bytes);
      if (epoch.current !== token) {
        reduced.dispose();
        return;
      }
      if ([...rig.nodes.keys()].some((id) => !reduced.nodes.has(id))) {
        reduced.dispose();
        throw Error('节点结构发生变化，已保留原模型');
      }
      compare(true);
      show({
        rig: reduced,
        blob: new Blob([data.bytes], { type: 'model/gltf-binary' }),
        stats: data.stats,
        originalSize,
      });
    } catch (e) {
      if (epoch.current === token) warn((e as Error).message);
    } finally {
      if (epoch.current === token) cancel();
    }
  }
  const brush = active && weighted && !result && !running ? paint : undefined;
  const visible = active && result && after ? result.rig : rig;
  const stats = result?.stats;
  const protectedArea = weighted ? area : 0;
  const panel = (
    <div className="reduce">
      <div className="reduce-stat">
        <span>
          原始三角面<b>{number(stats?.before ?? total)}</b>
        </span>
        <span>
          {result ? '实际三角面' : '目标三角面'}
          <b>{number(stats?.after ?? Math.round(total - ((total - protectedArea) * percent) / 100))}</b>
        </span>
        <span>
          {stats ? '实际减少' : '目标减少'}
          <b>{stats ? ((1 - stats.after / stats.before) * 100).toFixed(1) : percent}%</b>
        </span>
      </div>
      {result ? (
        <>
          <div className="reduce-line">
            <b>GLB 大小</b>
            <span>
              {size(result.originalSize)} → {size(result.blob.size)}
            </span>
          </div>
          <div className="st-roles">
            <button aria-pressed={!after} onClick={() => compare(false)}>
              原模型
            </button>
            <button aria-pressed={after} onClick={() => compare(true)}>
              减面后
            </button>
          </div>
          <p>
            转动视角或播放行程检查轮廓和接缝。{stats.unchanged} 个网格保持原样。
            {stats.painted > 0 && '已按 ' + number(stats.painted) + ' 个面的权重处理。'}
          </p>
        </>
      ) : (
        <>
          <div className="st-roles">
            <button disabled={running} aria-pressed={!weighted} onClick={() => mode(false)}>
              自动减面
            </button>
            <button disabled={running} aria-pressed={weighted} onClick={() => mode(true)}>
              面域权重
            </button>
          </div>
          <label>
            目标减面比例 <strong>{percent}%</strong>
            <input
              type="range"
              min={10}
              max={90}
              step={5}
              value={percent}
              disabled={running}
              onChange={(e) => target(+e.target.value)}
            />
          </label>
          {weighted && (
            <>
              <div className="st-roles reduce-tools">
                {tools.map(([k, label, Icon]) => (
                  <button key={k} disabled={running} aria-pressed={tool === k} onClick={() => choose(k)}>
                    <Icon size={15} />
                    {label}
                  </button>
                ))}
              </div>
              {(tool === 'brush' || tool === 'erase') && (
                <label className="st-switch brush-clip">
                  沿起笔区域贴边
                  <input
                    type="checkbox"
                    checked={clip}
                    disabled={running}
                    onChange={(e) => setClip(e.target.checked)}
                  />
                </label>
              )}
              {(tool === 'smart' || (tool !== 'fill' && clip)) && (
                <div className="scope-options" role="group" aria-label="识别范围">
                  {(
                    [
                      ['small', '精细'],
                      ['normal', '标准'],
                      ['wide', '宽松'],
                    ] as const
                  ).map(([v, label]) => (
                    <button key={v} disabled={running} aria-pressed={scope === v} onClick={() => setScope(v)}>
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {tool === 'smart' && (
                <p className="smart-help">悬停或按住预览，松手上色。选多了用「精细」，选少了用「宽松」。</p>
              )}
              <div className="st-fields">
                {(tool === 'brush' || tool === 'erase') && (
                  <label>
                    笔刷半径 <strong>{radius} px</strong>
                    <input
                      disabled={running}
                      type="range"
                      min={6}
                      max={90}
                      value={radius}
                      onChange={(e) => resize(+e.target.value)}
                    />
                  </label>
                )}
                {tool !== 'erase' && (
                  <label>
                    保护权重 <strong>{weight}%</strong>
                    <input
                      disabled={running}
                      type="range"
                      min={5}
                      max={100}
                      step={5}
                      value={weight}
                      onChange={(e) => strength(+e.target.value)}
                    />
                  </label>
                )}
              </div>
              <div className="reduce-key">
                弱保护
                <i />
                完全锁定
              </div>
              <div className="reduce-line">
                <b>已涂 {number(painted)} 面</b>
                <button disabled={running || !history.current.length} onClick={() => reset(true)}>
                  <Undo2 size={14} />
                  撤销
                </button>
                <button disabled={running || !painted} onClick={() => reset(false)}>
                  <Trash2 size={14} />
                  清空
                </button>
              </div>
              <p>
                {tool === 'smart'
                  ? '纯贴图缝线可能无法识别，可用笔刷修边。'
                  : tool === 'fill'
                    ? '点选整个网格，共享网格的实例同步生效。'
                    : clip
                      ? '拖动只影响起笔所在的选区。抬手后可换区。'
                      : '在模型上拖动即可自由修边。'}{' '}
                权重 100% 锁定顶点。
              </p>
            </>
          )}
          {!weighted && <p>保留开放边界、细小零件及按名称识别的缝线与膝部连接件。实际减幅可能低于目标。</p>}
        </>
      )}
      <button className="reduce-wire" aria-pressed={wire} onClick={() => lines(!wire)}>
        <Grid3X3 size={16} />
        显示线框
      </button>
      {error && (
        <div className="st-notice" role="status">
          {error}
        </div>
      )}
      {running ? (
        <>
          <progress max={100} value={progress} />
          <button onClick={cancel}>取消减面 · {progress}%</button>
        </>
      ) : result ? (
        <>
          <button className="st-save" onClick={() => apply(result.blob)}>
            <Check size={17} />
            应用减面
          </button>
          <div className="st-roles">
            <button onClick={() => show(undefined)}>返回调整</button>
            <button onClick={() => download(result.blob, m.code)}>
              <Download size={16} />
              导出 GLB
            </button>
          </div>
          <p>应用后再保存型号，导出的用户版将使用减面模型。原始文件不会被覆盖。</p>
        </>
      ) : (
        <>
          <button className="st-save" disabled={!rig || !total} onClick={run}>
            <Layers size={16} />
            生成减面预览
          </button>
          {restore && (
            <div className="st-roles">
              <button onClick={restore}>恢复原模型</button>
              <button onClick={() => download(m.bytes, m.code)}>
                <Download size={16} />
                导出 GLB
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
  return { panel, visible, brush, wire: active && wire, running, preview: !!result, after };
}
