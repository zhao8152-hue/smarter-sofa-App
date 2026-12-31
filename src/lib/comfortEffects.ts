import type { SeatState } from '../types';

// All screen coordinates are in a 1000 × 750 view of the stage. A band
// describes a projected cross-section of a backrest or a seat cushion.
export type Band = { x: number; y: number; dx: number; dy: number };
export type Zones = { top: Band; lumbar: Band; cushion: Band; depth: { x: number; y: number } };
export type Projection = { zones: Zones[]; refresh?: () => void };
export const photoZones: Zones[] = [
  {
    top: { x: 374, y: 255, dx: 132, dy: 0 },
    lumbar: { x: 365, y: 382, dx: 133, dy: 0 },
    cushion: { x: 337, y: 429, dx: 129, dy: 1 },
    depth: { x: -15, y: 30 },
  },
  {
    top: { x: 670, y: 255, dx: 130, dy: 1 },
    lumbar: { x: 649, y: 382, dx: 130, dy: 1 },
    cushion: { x: 626, y: 431, dx: 132, dy: 1 },
    depth: { x: -12, y: 30 },
  },
];

export const hasComfort = (s: SeatState) => Boolean(s.ventilation || s.heating || s.massage);
export const periods = {
  ventilation: [0, 2.4, 1.45, 0.86, 0.68, 0.51],
  heating: [0, 3.6, 2.6, 1.85, 1.42, 1.1],
  massage: [0, 2.4, 1.65, 1.08, 0.86, 0.65],
};
// Three transparent sequences authored offline in scripts/render-effects.mjs.
// The two seats share each sheet, but advance their own time and intensity.
export const sprites = {
  ventilation: { src: './effects/airflow.webp', cols: 8, rows: 6 },
  heating: { src: './effects/warmth.webp', cols: 8, rows: 5 },
  massage: { src: './effects/pressure.webp', cols: 8, rows: 6 },
} as const;
export type Effect = keyof typeof sprites;
export type Phase = Record<Effect, number>;
export type Sheets = Partial<Record<Effect, HTMLImageElement>>;
export const effects = Object.keys(sprites) as Effect[];
type Context = CanvasRenderingContext2D;

// Map a cell onto a projected patch. The basis vectors carry scale,
// rotation and shear so the light stays attached as the back reclines.
function blit(
  c: Context,
  image: HTMLImageElement,
  key: Effect,
  t: number,
  alpha: number,
  x: number,
  y: number,
  ux: number,
  uy: number,
  vx: number,
  vy: number,
  cushion = false,
) {
  const { cols } = sprites[key];
  const rows = image.dataset.preview ? 1 : sprites[key].rows;
  const frame = Math.floor((t % 1) * cols * rows);
  const w = image.naturalWidth / cols,
    h = image.naturalHeight / rows;
  c.save();
  c.globalAlpha = Math.min(1, alpha);
  c.transform(ux, uy, vx, vy, x, y);
  const split = key === 'heating' ? h * 0.75 : h;
  const top = Math.floor(frame / cols) * h;
  c.drawImage(
    image,
    (frame % cols) * w,
    top + (cushion ? split : 0),
    w,
    cushion ? h - split : split,
    -1,
    -1,
    2,
    2,
  );
  c.restore();
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function at(z: Zones, t: number): Band {
  const a = z.top,
    b = z.lumbar;
  return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), dx: mix(a.dx, b.dx, t), dy: mix(a.dy, b.dy, t) };
}
export function paintSeat(c: Context, z: Zones, s: SeatState, p: Phase, sheets: Sheets) {
  const seat = z.cushion;
  const { ventilation: air, heating: heat, massage: press } = sheets;
  const combined = s.ventilation && (s.heating || s.massage);
  const downX = z.lumbar.x - z.top.x,
    downY = z.lumbar.y - z.top.y;

  if (s.heating && heat?.naturalWidth) {
    const b = at(z, 0.71);
    const width = s.ventilation ? 0.72 : 1;
    const alpha = 0.53 + 0.135 * s.heating;
    blit(
      c,
      heat,
      'heating',
      p.heating,
      s.massage ? alpha * 0.7 : alpha,
      b.x,
      b.y,
      b.dx * width,
      b.dy * width,
      downX * 0.5,
      downY * 0.5,
    );
    blit(
      c,
      heat,
      'heating',
      p.heating + 0.18,
      alpha,
      seat.x,
      seat.y,
      seat.dx * width,
      seat.dy * width,
      z.depth.x,
      z.depth.y,
      true,
    );
  }
  if (s.ventilation && air?.naturalWidth) {
    const offset = combined ? 0.675 : 0.47;
    const half = combined ? 0.32 : 0.46;
    const h = (combined ? 52 : 75) + s.ventilation * 6;
    for (const sign of [-1, 1]) {
      // The emitter follows the tilted cushion, while the air still rises vertically.
      const x = seat.x + sign * seat.dx * offset,
        y = seat.y + sign * seat.dy * offset;
      const lean = sign * (combined ? 4 : 6);
      const u = sign * half;
      blit(
        c,
        air,
        'ventilation',
        p.ventilation + (sign > 0 ? 0.31 : 0),
        0.63 + 0.12 * s.ventilation,
        x + lean * 0.71,
        y - h * 0.71,
        seat.dx * u,
        seat.dy * u,
        -lean,
        h,
      );
    }
  }
  if (s.massage && press?.naturalWidth) {
    const wave = p.massage * Math.PI;
    const b = at(z, 0.545 - 0.265 * Math.cos(wave));
    const offset = (s.ventilation ? 0.36 : 0.46) + 0.035 * Math.sin(wave);
    const scale = (s.ventilation ? 0.275 : 0.35) + s.massage * 0.019;
    for (const sign of [-1, 1]) {
      blit(
        c,
        press,
        'massage',
        p.massage + (sign > 0 ? 0.07 : 0),
        0.54 + 0.13 * s.massage,
        b.x + sign * b.dx * offset,
        b.y + sign * b.dy * offset,
        b.dx * scale,
        b.dy * scale,
        downX * scale * 0.79,
        downY * scale * 0.84,
      );
    }
  }
}
