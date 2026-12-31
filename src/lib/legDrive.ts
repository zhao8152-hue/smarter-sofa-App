// Planar demo only. The frame pin and hinge are fixed in seat space. The
// clevis travels on a circle about that hinge. Coordinates here are mm, +Z
// faces forward and +Y is up. No measured hardware parameters are available.
const hinge = { y: 413, z: 457 };
export const framePin = { y: 202, z: 95 };
export const padPin = { y: -42, z: -59 };
const padOrigin = { y: -43, z: 7 };

const fy = hinge.y - framePin.y,
  fz = hinge.z - framePin.z;
const ry = padOrigin.y + padPin.y,
  rz = padOrigin.z + padPin.z;
const base = fy * fy + fz * fz + ry * ry + rz * rz;
const c = fy * ry + fz * rz,
  s = fy * rz - fz * ry;
const phase = Math.atan2(s, c),
  amplitude = 2 * Math.hypot(c, s);
const rad = Math.PI / 180;
function pinDistance(angle: number) {
  return Math.sqrt(base + 2 * (c * Math.cos(angle * rad) + s * Math.sin(angle * rad)));
}
export const closedLength = pinDistance(0);
export const maxStroke = pinDistance(90) - closedLength;
export const travelAt = (angle: number) => pinDistance(Math.max(0, Math.min(90, angle))) - closedLength;

// Choose the single increasing branch of the cosine law for 0–90°.
export function angleAt(travel: number) {
  if (travel <= 0) return 0;
  if (travel >= maxStroke) return 90;
  const length = closedLength + travel;
  return (phase - Math.acos(Math.max(-1, Math.min(1, (length * length - base) / amplitude)))) / rad;
}

export function legPose(angle: number) {
  const a = Math.max(0, Math.min(90, angle)) * rad;
  const cos = Math.cos(a),
    sin = Math.sin(a);
  const y = hinge.y + cos * padOrigin.y + sin * padOrigin.z;
  const z = hinge.z - sin * padOrigin.y + cos * padOrigin.z;
  const pinY = y + cos * padPin.y + sin * padPin.z;
  const pinZ = z - sin * padPin.y + cos * padPin.z;
  return { y, z, pinY, pinZ, rotation: -a, driveAngle: Math.atan2(pinZ - framePin.z, pinY - framePin.y) };
}

// Accelerated demonstration, not a motor specification. A preset ramps to a
// constant rod speed and brakes before the endpoint. Dragging scrubs the stroke.
export class LegDrive {
  private travel: number;
  private speed = 0;
  constructor(angle: number) {
    this.travel = travelAt(angle);
  }
  advance(target: number, delta: number, dragging = false, reduced = false) {
    const stop = travelAt(target),
      distance = stop - this.travel;
    if (dragging || reduced || Math.abs(distance) < 0.001) {
      this.travel = stop;
      this.speed = 0;
      return angleAt(stop);
    }
    const dt = Math.max(0, Math.min(0.04, delta));
    const acceleration = 1450,
      limit = 165;
    const velocity = Math.sign(distance) * Math.min(limit, Math.sqrt(2 * acceleration * Math.abs(distance)));
    const step = dt * acceleration;
    this.speed += Math.max(-step, Math.min(step, velocity - this.speed));
    const change = this.speed * dt;
    if (Math.sign(distance) === Math.sign(change) && Math.abs(change) >= Math.abs(distance)) {
      this.travel = stop;
      this.speed = 0;
    } else {
      this.travel = Math.max(0, Math.min(maxStroke, this.travel + change));
    }
    return angleAt(this.travel);
  }
}
