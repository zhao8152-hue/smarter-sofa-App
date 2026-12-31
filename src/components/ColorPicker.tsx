import { useState, type CSSProperties, type PointerEvent } from 'react';
import { Check, Palette, ChevronUp, Pipette } from 'lucide-react';
import { t } from '../i18n';
import { readColor, lightColor } from '../lib/lightColor';

const colors = ['#f69d55', '#ffe2ac', '#ffffff', '#f26681', '#bf84f6', '#5986ff', '#4bcbd6', '#64c889'];
export default function ColorPicker({
  color,
  disabled,
  change,
  language: l,
}: {
  color: string;
  disabled: boolean;
  change: (hex: string) => void;
  language: string;
}) {
  const [expanded, toggle] = useState(() => new URLSearchParams(location.search).get('view') === 'lighting');
  const [lastHue, remember] = useState(28);
  const { hue: raw, saturation, value } = readColor(color);
  const hue = saturation ? raw : lastHue;
  const angle = (hue * Math.PI) / 180;
  function set(h: number, s: number, v = 1) {
    remember(h);
    change(lightColor(h, s, v));
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (disabled || !e.isPrimary || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = ((e.clientX - rect.left) * 2) / rect.width - 1,
      dy = ((e.clientY - rect.top) * 2) / rect.height - 1;
    const radius = Math.min(1, Math.hypot(dx, dy));
    if (radius < 0.025) set(hue, 0);
    else set(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360, radius);
  }
  return (
    <div
      className="light-picker"
      style={{ '--current': color, '--pure': lightColor(hue, 1) } as CSSProperties}
    >
      <div className="hue-row">
        <label className="hue-strip">
          <input
            type="range"
            aria-label={t(l, 'hue')}
            aria-valuetext={Math.round(hue) + '°'}
            min={0}
            max={359}
            value={Math.min(359, Math.round(hue))}
            disabled={disabled}
            onChange={(e) => set(e.target.valueAsNumber, saturation < 0.05 ? 0.72 : saturation, value || 1)}
          />
        </label>
        <button
          className="wheel-toggle"
          aria-expanded={expanded && !disabled}
          onClick={() => toggle(!expanded)}
          disabled={disabled}
        >
          {expanded ? <ChevronUp size={18} /> : <Palette size={18} />}
          {t(l, 'colorWheel')}
        </button>
      </div>
      {expanded && !disabled && (
        <div className="picker-detail">
          <div className="wheel-layout">
            <div
              className="color-wheel"
              aria-label={t(l, 'colorWheel')}
              role="group"
              onPointerDown={(e) => {
                if (!e.isPrimary || e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                move(e);
              }}
              onPointerMove={move}
            >
              <i
                style={{
                  left: (0.5 + 0.5 * saturation * Math.sin(angle)) * 100 + '%',
                  top: (0.5 - 0.5 * saturation * Math.cos(angle)) * 100 + '%',
                }}
              />
            </div>
            <div className="swatch-detail">
              <label className="color-code">
                <span />
                <b>{color.toUpperCase()}</b>
                <Pipette size={15} />
                <input
                  type="color"
                  value={color}
                  aria-label={t(l, 'selectedColor')}
                  onChange={(e) => change(e.target.value)}
                />
              </label>
              <label className="sat-slider">
                <span className="row">
                  {t(l, 'saturation')} <strong>{Math.round(saturation * 100)}%</strong>
                </span>
                <input
                  aria-label={t(l, 'saturation')}
                  type="range"
                  value={Math.round(saturation * 100)}
                  min={0}
                  max={100}
                  onChange={(e) => set(hue, e.target.valueAsNumber / 100, value || 1)}
                />
              </label>
            </div>
          </div>
          <div className="palette">
            {colors.map((c) => (
              <button key={c} aria-label={c} aria-pressed={c === color} onClick={() => change(c)}>
                <span style={{ background: c }}>{c === color && <Check size={16} />}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
