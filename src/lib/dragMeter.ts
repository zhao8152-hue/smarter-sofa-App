// Measure the existing on-demand render loop. No background RAF, no network and
// no persistence. Pauses at the end of travel must not count as dropped frames.
type Sample = { fps: number; seconds: number; maxGap: number };
let last: Sample | null = null;
export function lastDrag() {
  return last;
}

export class DragMeter {
  private start = -1;
  private prev = -1;
  private frames = 0;
  private maxGap = 0;
  private movedAt = -1;

  changed(now: number) {
    if (now - this.movedAt > 300) this.end();
    this.movedAt = now;
  }
  frame(now: number) {
    if (this.movedAt < 0 || now - this.movedAt > 300) return;
    if (this.start < 0) this.start = now;
    if (this.prev >= 0) this.maxGap = Math.max(this.maxGap, now - this.prev);
    this.frames++;
    this.prev = now;
  }
  end() {
    const duration = this.prev - this.start;
    if (duration >= 1000 && this.frames > 1) {
      last = {
        fps: Math.round((1000 * (this.frames - 1)) / duration),
        seconds: Math.round(duration / 100) / 10,
        maxGap: Math.round(this.maxGap),
      };
    }
    this.start = this.prev = this.movedAt = -1;
    this.frames = this.maxGap = 0;
  }
}
