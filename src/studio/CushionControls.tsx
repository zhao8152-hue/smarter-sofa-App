import { useRef } from 'react';
import { ChevronRight, Link2 } from 'lucide-react';
import { cushionSettings, defaultCushion } from '../lib/seatFront';
import type { Binding } from '../types';

type Props = {
  binding: Binding;
  bind: (v: Binding) => void;
  paired: boolean;
  pair: (v: boolean) => void;
  allowPair: boolean;
};
const controls = [
  ['slide', '坐面前移', 16],
  ['rise', '前部抬升', 28],
  ['sink', '中部下沉', 20],
] as const;
export function CushionControls({ binding, bind, paired, pair, allowPair }: Props) {
  const motion = cushionSettings(binding);
  const previous = useRef(defaultCushion);
  return (
    <div className="cushion-controls">
      <div className="cushion-row">
        <details>
          <summary>
            <ChevronRight size={14} />
            坐垫联动
          </summary>
          <div>
            <label className="st-switch">
              坐面形变
              <input
                type="checkbox"
                checked={!!motion}
                onChange={(e) => {
                  if (motion) previous.current = motion;
                  bind({ ...binding, motion: e.target.checked ? { ...previous.current } : false });
                }}
              />
            </label>
            {motion &&
              controls.map(([key, name, max]) => (
                <label key={key}>
                  {name}
                  <input
                    type="range"
                    min={0}
                    max={max}
                    step={1}
                    value={motion[key]}
                    aria-label={name}
                    onChange={(e) => bind({ ...binding, motion: { ...motion, [key]: +e.target.value } })}
                  />
                  <output>{motion[key]}%</output>
                </label>
              ))}
            <p className="st-hint">前移按坐深计算，抬升和下沉按坐垫厚度计算。拖动底部行程查看变化。</p>
          </div>
        </details>
        {allowPair && (
          <button
            aria-pressed={paired}
            title="同时预览本座靠背和腿托，仅用于校准"
            onClick={() => pair(!paired)}
          >
            <Link2 size={14} />
            靠背与腿托同步预览
          </button>
        )}
      </div>
    </div>
  );
}
