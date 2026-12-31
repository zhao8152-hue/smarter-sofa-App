// Critically damped travel. On-demand rendering can leave a long gap before
// the first frame, so never integrate the entire idle period as movement.
export class JointMotion {
  private velocity = 0;
  constructor(private value: number) {}

  advance(target: number, delta: number, dragging = false, reduced = false) {
    const error = this.value - target;
    if (reduced || Math.abs(error) < 0.045) {
      this.velocity = 0;
      return (this.value = target);
    }
    const dt = Math.min(delta, 0.04);
    const rate = dragging ? 28 : 12;
    if (error * this.velocity > 0) this.velocity = 0;
    const decay = Math.exp(-rate * dt);
    const slope = this.velocity + rate * error;
    const offset = (error + slope * dt) * decay;
    this.velocity = (this.velocity - rate * slope * dt) * decay;
    // A rapid reversal or a tap near the end stop must never overshoot.
    if (offset * error <= 0) {
      this.velocity = 0;
      return (this.value = target);
    }
    return (this.value = target + offset);
  }
}
