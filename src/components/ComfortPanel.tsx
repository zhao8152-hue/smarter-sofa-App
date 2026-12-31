import { useState } from 'react';
import { Activity, Wind, Flame, ChevronDown, X } from 'lucide-react';
import { t } from '../i18n';
import type { AppState, SeatState } from '../types';
import { values, type Comfort } from '../control';

const items = [
  ['massage', Activity],
  ['heating', Flame],
  ['ventilation', Wind],
] as const;
const levelLabels = ['off', 'level1', 'level2', 'level3', 'level4', 'level5'] as const;

export function ComfortPanel({
  state,
  update,
  selectionLabel,
}: {
  state: AppState;
  update: (patch: Partial<SeatState>) => void;
  selectionLabel: string;
}) {
  const [open, setOpen] = useState<Comfort | undefined>(() =>
    document.documentElement.dataset.preview === 'comfort' ? 'ventilation' : undefined,
  );
  const l = state.language;
  const blocked = state.locked || !state.connected;
  const levels = open ? values(state, open) : [];
  const label = (value: number) => t(l, levelLabels[value]);

  const visible = items.filter(([key]) => state.model.features[key]);
  if (!visible.length) return null;
  return (
    <section
      className="comfort"
      style={{ gridTemplateColumns: 'repeat(' + visible.length + ',minmax(0,1fr))' }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(undefined);
      }}
    >
      {visible.map(([key, Icon]) => {
        const v = values(state, key);
        const mixed = v.length > 1;
        const prefix = state.model.seats.length === 2 ? t(l, 'mixed') + ' ' : '';
        return (
          <button
            key={key}
            className={'panel tile ' + key}
            disabled={blocked}
            aria-expanded={open === key}
            data-on={v.some(Boolean)}
            onClick={() => {
              // Never overwrite an active level or a mixed pair of seats.
              const start = v.every((level) => level === 0);
              if (start) update({ [key]: 1 });
              setOpen(start || open !== key ? key : undefined);
            }}
          >
            <span className="tile-icon">
              <Icon size={23} />
            </span>
            <span>
              <b>{t(l, key)}</b>
              <small>{mixed ? prefix + v.join('/') : label(v[0])}</small>
            </span>
            <ChevronDown size={17} />
          </button>
        );
      })}
      {open && (
        <div className={'panel intensity ' + open}>
          <div className="row">
            <b>
              {selectionLabel} · {t(l, open)}
            </b>
            <span aria-live="polite">
              {levels.length > 1 && state.model.seats.length === 2 && t(l, 'mixed') + ' '}
              {levels.map(label).join(' / ')}
            </span>
            <button
              className="collapse-levels"
              aria-label={t(l, 'collapse')}
              onClick={() => setOpen(undefined)}
            >
              <X size={18} />
            </button>
          </div>
          <div
            className="levels"
            data-count={state.model.features[open]}
            style={{ gridTemplateColumns: 'repeat(' + (1 + state.model.features[open]) + ',1fr)' }}
          >
            {levelLabels.slice(0, state.model.features[open] + 1).map((key, n) => (
              <button
                key={key}
                disabled={blocked}
                aria-pressed={levels.every((v) => v === n)}
                onClick={() => {
                  update({ [open]: n });
                  if (!n) setOpen(undefined);
                }}
              >
                {!!n && (
                  <span className="bars" aria-hidden>
                    {Array.from({ length: state.model.features[open] }, (_, i) => i + 1).map((i) => (
                      <i key={i} style={{ height: 5 + i * 3, opacity: i <= n ? 1 : 0.23 }} />
                    ))}
                  </span>
                )}
                {t(l, key)}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
