import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Download, Pencil, Trash2, Check, Box } from 'lucide-react';
import { Dialog } from '../components/UI';
import { MODELS } from '../models';
import type { ModelConfig } from '../types';
import { sample, catalogStore } from './catalog';
import { clientFile } from './export';
import '../index.css';
import Studio from '../components/Studio';

function Workspace() {
  const [current, setCurrent] = useState(sample);
  const [models, setModels] = useState<ModelConfig[]>([]);
  const [selected, select] = useState<string[]>([]);
  const [show, open] = useState(false);
  const [notice, say] = useState('');
  const [removing, remove] = useState('');
  const [busy, wait] = useState(false);
  const [revision, increment] = useState(0);
  useEffect(() => {
    let alive = true;
    catalogStore()
      .then((items) => {
        if (alive) setModels(items);
      })
      .catch(() => {
        if (alive) say('浏览器无法读取型号库，当前会话仍可导出。');
      });
    return () => {
      alive = false;
    };
  }, []);
  function close() {
    if (!busy) {
      open(false);
      remove('');
    }
  }
  function edit(m: ModelConfig) {
    setCurrent(m);
    increment((n) => n + 1);
    close();
  }
  async function save(m: ModelConfig) {
    let saved = true;
    try {
      await catalogStore(m);
    } catch {
      saved = false;
    }
    setModels((list) => [m, ...list.filter((x) => x.id !== m.id)]);
    select([m.id]);
    setCurrent(m);
    say(
      saved
        ? '已保存。已导出的用户版不会随这里的修改而改变。'
        : '当前浏览器无法保存，关闭前请导出用户版和配置。',
    );
    open(true);
  }
  async function erase(m: ModelConfig) {
    wait(true);
    try {
      await catalogStore(m.id);
      setModels((list) => list.filter((x) => x.id !== m.id));
      select((list) => list.filter((id) => id !== m.id));
      if (m.id === current.id) {
        setCurrent(sample);
        increment((n) => n + 1);
      }
      remove('');
      say('已从本地型号库移除，已交付的用户版不受影响。');
    } catch {
      say('删除失败，浏览器无法写入型号库。');
    } finally {
      wait(false);
    }
  }
  const list = [...models, MODELS[0]];
  async function deliver() {
    wait(true);
    try {
      const items = list.filter((m) => selected.includes(m.id));
      const file = await clientFile(items);
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        'SofaApp-' +
        (items.length === 1 ? items[0].code.replace(/[^一-龥a-z0-9_-]/gi, '_') : items.length + '款') +
        '.html';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      say('已生成独立用户版，交付下载的 HTML 文件即可。');
    } catch (e) {
      say('导出失败。' + (e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <Studio
        key={revision}
        initial={current}
        onApply={save}
        openLibrary={() => {
          open(true);
          say('');
        }}
      />
      {show && (
        <Dialog title="型号库" language="zh" onClose={close}>
          <div className="catalog">
            <p>勾选要交付的型号。修改本地型号库不会影响已经导出的文件。</p>
            {list.map((m) => (
              <div className="catalog-row" key={m.id}>
                <label>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={selected.includes(m.id)}
                    onChange={(e) =>
                      select(e.target.checked ? [...selected, m.id] : selected.filter((id) => id !== m.id))
                    }
                  />
                  <span>
                    <b>{m.name}</b>
                    <small>
                      {m.code} · {m.seats.length} 座
                    </small>
                  </span>
                </label>
                {m.engine === 'native' ? (
                  <small>内置原款</small>
                ) : (
                  <>
                    <button
                      className="circle"
                      disabled={busy}
                      aria-label={'编辑 ' + m.name}
                      onClick={() => edit(m)}
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      className="circle"
                      disabled={busy}
                      aria-label={'删除 ' + m.name}
                      onClick={() => remove(removing === m.id ? '' : m.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                    {removing === m.id && (
                      <button className="secondary" disabled={busy} onClick={() => erase(m)}>
                        <Check size={16} />
                        确认删除本地型号
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
            <button className="catalog-example" disabled={busy} onClick={() => edit(sample)}>
              <Box size={16} />
              打开内置样板
            </button>
            {notice && <p role="status">{notice}</p>}
            <button className="primary" disabled={busy || !selected.length} onClick={deliver}>
              <Download size={17} />
              {busy ? '处理中…' : '导出用户版 · ' + selected.length + ' 款'}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Workspace />
  </StrictMode>,
);
