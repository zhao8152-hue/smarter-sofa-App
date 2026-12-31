import { seatList } from '../control';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { AppState } from '../types';
import ventilation from '../assets/comfort/airflow.webp?inline';
import heating from '../assets/comfort/warmth.webp?inline';
import massage from '../assets/comfort/pressure.webp?inline';
import {
  hasComfort,
  paintSeat,
  photoZones,
  periods,
  sprites,
  effects,
  type Sheets,
  type Projection,
  type Phase,
} from '../lib/comfortEffects';

type Props = { state: AppState; projection?: Projection };
const previews = { ventilation, heating, massage };

// One transparent, non-interactive layer. The sofa's WebGL canvas remains
// demand-driven even when both seats have multiple running functions.
export default function ComfortEffects({ state, projection }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(state);
  const images = useRef<Sheets>({});
  const quick = useRef<Sheets>({});
  const phases = useRef<Phase[]>(
    [0, 1, 2, 3].map(() => ({ ventilation: 0.29, heating: 0.35, massage: 0.41 })),
  );
  const active = state.connected && seatList(state).some(hasComfort);
  useLayoutEffect(() => {
    latest.current = state;
  }, [state]);

  useEffect(() => {
    const el = canvas.current;
    if (!active || !el) {
      images.current = {};
      quick.current = {};
      return;
    }
    const full = images.current;
    const small = quick.current;
    const sheets: Sheets = {};
    const context = el.getContext('2d');
    if (!context) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let inView = false,
      id = 0,
      last = 0,
      previous = performance.now();
    function draw(now: number) {
      const c = context!;

      const zones = projection?.zones ?? latest.current.model.zones ?? photoZones;
      const dt = Math.max(0, Math.min(0.1, (now - previous) / 1000));
      previous = now;
      c.clearRect(0, 0, 1000, 750);
      seatList(latest.current).forEach((seat, i) => {
        if (!zones[i] || !hasComfort(seat)) return;
        const phase = phases.current[i];
        if (!reduced.matches) {
          for (const key of effects) {
            const level = seat[key];
            if (level) phase[key] = (phase[key] + dt / periods[key][level]) % 2;
          }
        }
        paintSeat(c, zones[i], seat, phase, sheets);
      });
    }
    function step(now: number) {
      const elapsed = now - last;
      if (elapsed >= 1000 / 24) {
        draw(now);
        last = now - (elapsed % (1000 / 24));
      }
      id = requestAnimationFrame(step);
    }
    function sync() {
      cancelAnimationFrame(id);
      if (!inView || document.hidden) return;
      last = previous = performance.now();
      draw(last);
      if (!reduced.matches) id = requestAnimationFrame(step);
    }
    // Play the inline strip during the download or if it fails. Both versions
    // share the same phase so switching to full resolution needs no second tap.
    for (const key of effects) {
      if (!seatList(latest.current).some((s) => s[key])) {
        delete full[key];
        delete small[key];
        continue;
      }
      const img = full[key] ?? new Image();
      if (img.complete && img.naturalWidth) {
        sheets[key] = img;
        continue;
      }
      const strip = small[key] ?? new Image();
      sheets[key] = strip;
      strip.onload = sync;
      if (!small[key]) {
        small[key] = strip;
        strip.dataset.preview = 'true';
        strip.src = previews[key];
      }
      img.onload = () => {
        sheets[key] = img;
        sync();
      };
      if (!full[key] || img.complete) {
        full[key] = img;
        img.decoding = 'async';
        img.src = sprites[key].src;
      }
    }
    const visibility = new IntersectionObserver((entries) => {
      inView = entries[entries.length - 1].isIntersecting;
      sync();
    });
    const resize = new ResizeObserver(([entry]) => {
      const w = Math.min(1000, Math.round(entry.contentRect.width * Math.min(devicePixelRatio, 2)));
      if (!w || el.width === w) return;
      el.width = w;
      el.height = Math.round(w * 0.75);
      context.setTransform(w / 1000, 0, 0, el.height / 750, 0, 0);
      sync();
    });
    visibility.observe(el);
    resize.observe(el);
    document.addEventListener('visibilitychange', sync);
    reduced.addEventListener('change', sync);
    if (projection)
      projection.refresh = () => {
        if (reduced.matches && inView && !document.hidden) draw(performance.now());
      };
    return () => {
      cancelAnimationFrame(id);
      if (projection) projection.refresh = undefined;
      for (const img of [...Object.values(full), ...Object.values(small)]) if (img) img.onload = null;
      visibility.disconnect();
      resize.disconnect();
      document.removeEventListener('visibilitychange', sync);
      reduced.removeEventListener('change', sync);
    };
  }, [
    active,
    projection,
    seatList(state)
      .flatMap((s) => effects.map((k) => s[k]))
      .join(),
  ]);

  return active ? (
    <canvas width={1000} height={750} className="comfort-effects" ref={canvas} aria-hidden="true" />
  ) : null;
}
