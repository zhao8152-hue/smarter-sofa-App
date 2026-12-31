import { useEffect, useState } from 'react';
import { CloudDownload, CheckCircle2 } from 'lucide-react';
import { demoUpdate } from '../control';
import { t } from '../i18n';
import type { TabProps } from './UI';

export default function Update({
  state,
  setState,
  close,
}: Pick<TabProps, 'state' | 'setState'> & { close: () => void }) {
  const { language: l, firmware, connected } = state;
  const [stage, setStage] = useState<'idle' | 'checking' | 'available' | 'working' | 'updated' | 'latest'>(
    'idle',
  );
  const [percent, progress] = useState(0);
  useEffect(() => {
    if (stage === 'checking') {
      const timer = setTimeout(() => setStage(firmware === demoUpdate ? 'latest' : 'available'), 850);
      return () => clearTimeout(timer);
    }
    if (stage !== 'working' || !connected) return;
    const start = performance.now();
    const timer = setInterval(() => {
      const value = Math.min(100, Math.floor((performance.now() - start) / 65));
      progress(value);
      if (value === 100) {
        clearInterval(timer);
        setState((s) => (s.connected ? { ...s, firmware: demoUpdate } : s));
        setStage('updated');
      }
    }, 100);
    return () => clearInterval(timer);
  }, [stage, firmware, connected, setState]);
  const done = stage === 'updated' || stage === 'latest';
  return (
    <>
      <div className="update-box" aria-live="polite">
        {done ? <CheckCircle2 size={36} /> : <CloudDownload size={36} />}
        <b>
          {!connected
            ? t(l, 'offline')
            : stage === 'working'
              ? t(l, percent < 60 ? 'download' : percent < 90 ? 'install' : 'reboot')
              : stage === 'idle'
                ? t(l, 'firmware')
                : t(l, stage)}
        </b>
        <span>
          v{firmware}
          {(stage === 'available' || stage === 'working') && ' → v' + demoUpdate}
        </span>
        {stage === 'working' && (
          <div className="row">
            <progress value={percent} max={100} />
            {percent}%
          </div>
        )}
        {stage === 'available' && <p>{t(l, 'notes')}</p>}
      </div>
      <p>{t(l, 'otaInfo')}</p>
      <button
        className={stage === 'working' ? 'secondary' : 'primary'}
        disabled={stage === 'checking' || !connected}
        onClick={() => {
          if (done || stage === 'working') close();
          else setStage(stage === 'available' ? 'working' : 'checking');
        }}
      >
        {t(
          l,
          done
            ? 'turnDone'
            : stage === 'working'
              ? 'cancel'
              : stage === 'available'
                ? 'beginUpdate'
                : 'checkUpdate',
        )}
      </button>
    </>
  );
}
