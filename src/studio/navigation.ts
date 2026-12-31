import type { PerspectiveCamera } from 'three';
import type { PaintInput } from './paint';
import { paintInputs } from './paint';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const targetY = 0.522;
const radius = Math.hypot(9, 1.65 - targetY);
export const homePitch = Math.atan2(1.65 - targetY, 9);
export const overhead = Math.PI / 2 - 0.0001;
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
type State = { yaw: number; pitch: number; zoom: number; x: number; y: number };
const initial = (yaw: number, pitch = homePitch): State => ({ yaw, pitch, zoom: 1, x: 0, y: 0 });

// Separate the editor camera from product pose, exported zoom and calibration.
// Offsets are fractions of the viewport so that a resize preserves framing.
export class StudioView {
  orbitOnly = false;
  private state: State;
  private listeners = new Set<() => void>();
  constructor(readonly home: number) {
    this.state = initial(home);
  }
  get = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private set(next: State) {
    this.state = next;
    for (const listener of this.listeners) listener();
  }
  turn = (yaw = this.home, pitch = homePitch) => this.set(initial(yaw, pitch));
  rotate(yaw: number, pitch: number) {
    this.set({ ...this.state, yaw: wrap(yaw), pitch: clamp(pitch, -overhead, overhead) });
  }
  // Keep the model point beneath the cursor (or pinch centroid) stationary.
  move(ratio: number, px = 0, py = 0, dx = 0, dy = 0) {
    const s = this.state;
    const zoom = clamp(s.zoom * ratio, 0.35, 8),
      k = zoom / s.zoom;
    this.set({
      ...s,
      zoom,
      x: clamp(px + (s.x - px) * k + dx, -0.45 * zoom - 0.18, 0.45 * zoom + 0.18),
      y: clamp(py + (s.y - py) * k + dy, -0.45 * zoom - 0.18, 0.45 * zoom + 0.18),
    });
  }
  apply(camera: PerspectiveCamera, w: number, h: number) {
    if (!w || !h) return;
    const { yaw, pitch, zoom, x, y } = this.state;
    const r = radius * Math.cos(pitch);
    camera.position.set(-Math.sin(yaw) * r, targetY + radius * Math.sin(pitch), Math.cos(yaw) * r);
    camera.lookAt(0, targetY, 0);
    // Fit the original 4:3 composition, but allow zoom/pan into the full canvas.
    camera.zoom = zoom * Math.min(1, (0.75 * w) / h);
    camera.setViewOffset(w, h, -x * w, -y * h, w, h);
    camera.updateMatrixWorld();
  }
}

type Mode = 'orbit' | 'pan' | 'paint' | 'pinch' | 'hold';
const mid = (a: PointerEvent, b: PointerEvent) => ({
  x: (a.clientX + b.clientX) / 2,
  y: (a.clientY + b.clientY) / 2,
  d: Math.max(5, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
});

// One owner for each gesture. No picks on pointerdown: a drag over the
// upholstery must never replace a binding or move a calibration point.
export function navigate(canvas: HTMLCanvasElement, view: StudioView, click: (e: PointerEvent) => void) {
  // The transparent gizmo and point handles live beside WebGL. Keep their
  // normal primary drag, but allow wheel / navigation shortcuts over them.
  const region = canvas.closest<HTMLElement>('.st-canvas') ?? canvas;
  const fingers = new Map<number, PointerEvent>();
  let start: PointerEvent | undefined,
    mode: Mode = 'hold',
    moved = false,
    canPick = false;
  let tool: PaintInput | undefined;
  const toolNow = () => paintInputs.get(canvas);
  const busy = (value = '') => {
    canvas.dataset.gesture = value;
  };
  function cancelPaint() {
    if (mode === 'paint' && moved && tool === toolNow()) tool?.cancel();
    tool?.hide();
  }
  function clear() {
    cancelPaint();
    fingers.clear();
    start = undefined;
    tool = undefined;
    mode = 'hold';
    busy();
  }
  function down(e: PointerEvent) {
    if (e.button < 0 || e.button > 2 || fingers.has(e.pointerId)) return;
    if (fingers.size && (e.pointerType !== 'touch' || start?.pointerType !== 'touch')) return;
    if (!fingers.size && !e.isPrimary) return;
    if (e.target !== canvas) {
      if (!fingers.size && !e.altKey && !e.shiftKey && e.button === 0) return;
      e.stopPropagation();
    }
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, e);
    if (fingers.size > 1) {
      cancelPaint();
      mode = 'pinch';
      canPick = false;
      busy('pan');
      return;
    }
    start = e;
    tool = toolNow();
    moved = false;
    const pan = e.button === 2 || e.shiftKey;
    canPick = !view.orbitOnly && e.button === 0 && !e.altKey && !pan;
    mode = pan ? 'pan' : canPick && tool?.stroke(e) ? 'paint' : 'orbit';
    if (!canPick) tool?.hide();
  }
  function move(e: PointerEvent) {
    const prev = fingers.get(e.pointerId);
    if (!prev) {
      if (!view.orbitOnly && !fingers.size && e.pointerType !== 'touch' && !e.buttons) toolNow()?.move(e);
      return;
    }
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!start || !w || !h) return;
    if (mode === 'pinch') {
      const before = mid(...pair());
      fingers.set(e.pointerId, e);
      const after = mid(...pair()),
        box = canvas.getBoundingClientRect();
      view.move(
        after.d / before.d,
        (before.x - box.left) / w - 0.5,
        (before.y - box.top) / h - 0.5,
        (after.x - before.x) / w,
        (after.y - before.y) / h,
      );
      return;
    }
    if (mode === 'hold' || (prev.clientX === e.clientX && prev.clientY === e.clientY)) return;
    if (!moved) {
      const threshold = start.pointerType === 'touch' ? 7 : 3;
      if (Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < threshold) return;
      moved = true;
      tool?.hide();
      busy(mode);
      if (mode === 'paint' && tool === toolNow()) tool?.down(start);
    }
    fingers.set(e.pointerId, e);
    const dx = e.clientX - prev.clientX,
      dy = e.clientY - prev.clientY;
    if (mode === 'paint') {
      if (tool === toolNow()) tool?.move(e);
    } else if (mode === 'pan') view.move(1, 0, 0, dx / w, dy / h);
    else {
      const { yaw, pitch } = view.get(),
        speed = Math.PI / Math.max(260, Math.min(w, h) * 0.8);
      view.rotate(yaw + dx * speed, pitch + dy * speed);
    }
  }
  function pair() {
    const [a, b] = fingers.values();
    return [a, b] as const;
  }
  function finish(e: PointerEvent) {
    if (!fingers.has(e.pointerId)) return;
    if (mode === 'pinch' || mode === 'hold') {
      fingers.delete(e.pointerId);
      if (!fingers.size) clear();
      else if (fingers.size < 2) mode = 'hold'; // remaining finger must lift before editing
      return;
    }
    if (e.type === 'pointerup') {
      move(e);
      if (tool === toolNow()) {
        if (!moved && canPick) {
          if (tool) {
            tool.down(e);
            tool.stop(e);
          } else click(e);
        } else if (mode === 'paint' && moved) tool?.stop(e);
      }
      moved = false;
    }
    clear();
  }
  function wheel(e: WheelEvent) {
    e.preventDefault();
    if (fingers.size) return;
    toolNow()?.hide();
    const r = canvas.getBoundingClientRect();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? r.height : 1;
    const amount = clamp(e.deltaY * unit * (e.ctrlKey ? 0.009 : 0.0017), -0.5, 0.5);
    view.move(Math.exp(-amount), (e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5);
  }
  function leave() {
    if (!fingers.size) toolNow()?.hide();
  }
  const prevent = (e: Event) => e.preventDefault();
  region.addEventListener('pointerdown', down, true);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
  canvas.addEventListener('lostpointercapture', finish);
  canvas.addEventListener('pointerleave', leave);
  region.addEventListener('wheel', wheel, { passive: false });
  region.addEventListener('contextmenu', prevent);
  region.addEventListener('auxclick', prevent);
  window.addEventListener('blur', clear);
  return () => {
    clear();
    region.removeEventListener('pointerdown', down, true);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', finish);
    canvas.removeEventListener('pointercancel', finish);
    canvas.removeEventListener('lostpointercapture', finish);
    canvas.removeEventListener('pointerleave', leave);
    region.removeEventListener('wheel', wheel);
    region.removeEventListener('contextmenu', prevent);
    region.removeEventListener('auxclick', prevent);
    window.removeEventListener('blur', clear);
  };
}
