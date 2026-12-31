import { useEffect, useRef, ReactNode, CSSProperties } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { AppState } from '../types';
import { t } from '../i18n';

export interface TabProps {
  state: AppState;
  setState: React.Dispatch<React.SetStateAction<AppState>>;
  notify: (message: string) => void;
}

export function Dialog({
  children,
  onClose,
  title,
  language,
}: {
  children: ReactNode;
  onClose: () => void;
  title: string;
  language: AppState['language'];
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog-inner">
        <div className="row">
          <h2>{title}</h2>
          <button className="circle" aria-label={t(language, 'close')} onClick={onClose}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Slider({
  label,
  unit = '°',
  min = 0,
  max = 100,
  values,
  onSet,
  onStep,
  disabled = false,
}: {
  label: string;
  unit?: string;
  min?: number;
  max?: number;
  values: number[];
  onSet: (n: number) => void;
  onStep?: (n: number) => void;
  disabled?: boolean;
}) {
  const percent = (n: number) => ((n - min) / (max - min)) * 100 + '%';
  const step = (d: number) => (onStep ? onStep(d) : onSet(values[0] + d));
  return (
    <div className="slider">
      <button
        className="circle"
        aria-label={label + ' −'}
        disabled={disabled || Math.max(...values) <= min}
        onClick={() => step(-1)}
      >
        <Minus size={17} />
      </button>
      <div className="rail" style={{ '--p': percent(values[0]) } as CSSProperties}>
        <input
          aria-label={label}
          type="range"
          min={min}
          max={max}
          value={values[0]}
          aria-valuetext={values.map((v) => v + unit).join(' / ')}
          disabled={disabled}
          onChange={(e) => onSet(e.currentTarget.valueAsNumber)}
        />
        {values.slice(1).map((value, i) => (
          <i key={i} style={{ '--q': percent(value) } as CSSProperties} />
        ))}
      </div>
      <button
        className="circle"
        aria-label={label + ' +'}
        disabled={disabled || Math.min(...values) >= max}
        onClick={() => step(1)}
      >
        <Plus size={17} />
      </button>
    </div>
  );
}
