// Render a loop of light filaments on a refracting sphere, with two travelling
// wave packets. The app composites the atlas over the living room using screen.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const sharp = require(
  require.resolve('sharp', {
    paths: [fileURLToPath(new URL('../node_modules/.sofa-tools/', import.meta.url)), process.cwd()],
  }),
);
const target = new URL('../public/effects/', import.meta.url);
mkdirSync(target, { recursive: true });
const W = 512,
  H = 220,
  columns = 4,
  rows = 9,
  count = columns * rows;
const { sin, cos, atan2, sqrt, exp, max, min, abs, floor, PI } = Math;
const tau = PI * 2;
const gauss = (x) => exp(-x * x);
const clamp = (x) => min(1, max(0, x));
const fade = (x) => {
  const q = clamp(x);
  return q * q * (3 - 2 * q);
};
const cyan = [0.08, 0.77, 1],
  ice = [0.48, 0.96, 1],
  indigo = [0.24, 0.23, 1],
  rose = [1, 0.2, 0.53],
  amber = [1, 0.42, 0.16],
  peach = [1, 0.73, 0.45],
  pearl = [1, 0.95, 1];
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const rgb = new Float32Array(W * H * 3);
function add(idx, color, a) {
  if (a <= 0.0004) return;
  rgb[idx] += color[0] * a;
  rgb[idx + 1] += color[1] * a;
  rgb[idx + 2] += color[2] * a;
}
function spark(x, y, r, c, a) {
  const extent = r * 3;
  for (let j = max(0, floor(y - extent)); j < min(H, y + extent); j++)
    for (let i = max(0, floor(x - extent)); i < min(W, x + extent); i++) {
      add((j * W + i) * 3, c, a * gauss((j - y) / r) * gauss((i - x) / r));
    }
}
function drawWaves(t) {
  for (const sign of [-1, 1]) {
    for (let x = 0; x < W / 2; x++) {
      const u = x / 256,
        side = sign === 1 ? 256 + x : 255 - x;
      const strength = fade((1 - u) * 4) * fade((u - 0.18) * 10);
      if (strength === 0) continue;
      const env = gauss((u - 0.48) / 0.33);
      const phase = t + (sign === 1 ? 0.72 : 0);
      const tint =
        sign < 0 ? mix(indigo, cyan, fade((u - 0.22) * 2.5)) : mix(rose, amber, fade((u - 0.23) * 2.3));
      const highlight = sign < 0 ? ice : peach;
      for (let band = 0; band < 3; band++) {
        const bend = sin(12 * u + phase * (band === 1 ? 2 : -1) + band * 2.3);
        const y0 = 110 + env * (bend * (band === 0 ? 21 : 13) + sin(5.3 * u + phase + band) * 9);
        const spread = env * (sin(u * 10 - phase + band) * 16 + 10 * cos(5 * u + phase + 2 * band));
        const shade = band === 0 ? tint : band === 1 ? mix(tint, indigo, 0.4) : highlight;
        const gain = strength * [1, 0.58, 0.32][band];
        for (let i = -8; i <= 8; i++) {
          const q = i / 8;
          const y = y0 + q * spread + env * 5 * sin(q * 3 + 8 * u + t);
          const shine = gauss((q - 0.63 * cos(10 * u + phase)) / 0.34);
          const bright = i === -8 || i === 8 || i === 0;
          const level = gain * (0.047 + 0.093 * shine + (bright ? 0.31 : 0));
          for (let j = floor(y) - 2; j <= y + 2; j++)
            add((j * W + side) * 3, shade, level * gauss((j - y) / 0.82));
          if (bright) {
            for (let j = floor(y) - 12; j <= y + 12; j++) {
              const idx = (j * W + side) * 3;
              add(idx, shade, gain * 0.1 * gauss((j - y) / 5));
              add(idx, pearl, gain * (0.48 + 0.6 * shine) * gauss((j - y) / 0.57));
            }
          }
        }
      }
      for (let j = 40; j < 180; j++)
        add((j * W + side) * 3, tint, 0.12 * strength * env * gauss((j - 110) / 34));
    }
  }
  for (let k = 0; k < 170; k++) {
    const q = (k * 0.61803399 + t / tau) % 1;
    const x = 53 + q * 201,
      y = 110 + sin(k * 798 + q * 4) * 54 * cos(k * 11) + 6 * sin(t + k * 9);
    const glow = fade((1 - q) * 4) * fade(q * 6) * (0.55 + 0.44 * cos(t * 2 + k));
    const cx = 256 + (k % 2 ? x : -x);
    spark(cx, y, k % 6 ? 0.85 : 1.35, pearl, glow * 1.3);
    spark(cx, y, 3, k % 2 ? amber : cyan, glow * 0.25);
  }
}
function drawOrb(t) {
  const radius = 63 + 1.8 * sin(t * 2) + 1.4 * cos(t * 3);
  for (let j = 0; j < H; j++)
    for (let i = 142; i < 370; i++) {
      const x = (i - 255.5) / radius,
        y = (j - 109.5) / radius;
      const r = sqrt(x * x + y * y),
        theta = atan2(y, x);
      const index = 3 * (j * W + i);
      const d = r / (1 + 0.016 * cos(3 * theta - t * 2) + 0.012 * sin(5 * theta + t));
      const tint = mix(cyan, rose, 0.5 + 0.5 * cos(theta - 0.7 + 0.35 * sin(t)));
      const rim = mix(tint, indigo, 0.39 + 0.32 * cos(3 * theta - t));
      const front = sqrt(max(0, 1 - d * d));
      if (d < 1) {
        rgb[index] = rgb[index + 1] = rgb[index + 2] = 0;
        add(index, indigo, 0.17 + 0.23 * front);
        add(index, tint, 0.12 + 0.4 * d * d);
        // Twisting translucent layers, bent under the curvature of the lens.
        for (let layer = 0; layer < 4; layer++) {
          const a = layer * 1.21 + 0.45 * sin(t + layer);
          const u = x * cos(a) - y * sin(a),
            v = x * sin(a) + y * cos(a);
          const distance =
            v +
            0.38 * sin(u * 3.65 + t + 1.62 * layer + front * 2.35) * front +
            0.29 * cos(layer * 4.4 + t + u) * front;
          const k = distance + 0.095 * sin(layer + t * 2 - u * 4);
          const power = clamp(0.56 + 0.47 * cos(u * 3.9 + 0.95 * layer - t));
          const c = [ice, rose, indigo, peach][layer];
          add(index, c, gauss(distance / 0.34) * (0.18 + 0.52 * power));
          add(index, c, gauss(k / 0.073) * power * 0.82);
          add(index, pearl, gauss(k / 0.018) * power * 0.87);
          add(index, c, gauss(k / 0.18) * (0.07 + 0.13 * cos(k * 155 + u * 4)));
        }
        // Two reflected softboxes and the darker lip just inside the rim.
        const lip = 1 - 0.6 * gauss((d - 0.89) / 0.062);
        for (let n = 0; n < 3; n++) rgb[index + n] *= lip;
        add(index, pearl, gauss((y + 0.61 + 0.32 * x) / 0.18) * gauss((x + 0.33) / 0.35) * 0.75);
        add(index, ice, gauss((d - 0.85) / 0.021) * gauss((theta + 2.2) / 0.6) * 1.1);
        add(index, amber, gauss((d - 0.87) / 0.034) * gauss((theta - 0.8) / 0.55));
      }
      const light = 0.52 + 0.48 * sin(theta * 3 + t * 2);
      add(index, rim, 0.35 * gauss((d - 1) / 0.38) + 0.55 * gauss((d - 1) / 0.095));
      add(index, tint, (0.84 + light) * gauss((d - 0.985) / 0.035));
      add(index, pearl, (0.45 + light * 1.4) * gauss((d - 0.985) / 0.014));
      for (let k = 0; k < 4; k++) {
        const a = theta * (k < 2 ? 1 : -1) + t + k * 1.7;
        const orbit = 1.075 + 0.068 * sin(3 * theta + t + k) + 0.077 * cos(2 * theta + t * 2 + k * 3.31);
        const envelope = gauss(sin(a * 0.5) / 0.48);
        add(
          index,
          k % 2 ? peach : ice,
          envelope * (0.14 * gauss((d - orbit) / 0.062) + 0.93 * gauss((d - orbit) / 0.012)),
        );
      }
    }
  for (let k = 0; k < 9; k++) {
    const a = k * 2.39996 + t * (k % 2 ? -1 : 1),
      r = radius * (1.08 + 0.11 * cos(t + 3 * k));
    const x = 255.5 + r * cos(a),
      y = 109.5 + r * sin(a);
    const intensity = 0.55 + 0.45 * sin(t * 2 + k * 3);
    spark(x, y, 1.25, pearl, 2.5 * intensity);
    spark(x, y, 5, k % 2 ? ice : peach, 0.54 * intensity);
  }
}
const width = W * columns,
  height = H * rows;
const pixels = Buffer.alloc(width * height * 3);
for (let f = 0; f < count; f++) {
  const t = (tau * f) / count;
  rgb.fill(0);
  drawWaves(t);
  drawOrb(t);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const gain = fade(min(j, H - j - 1) / 13);
      const idx = (j * W + i) * 3,
        out = 3 * ((floor(f / columns) * H + j) * width + (f % columns) * W + i);
      for (let channel = 0; channel < 3; channel++)
        pixels[out + channel] = Math.round(255 * (1 - exp(-rgb[idx + channel] * gain * 1.4)));
    }
}
const sheet = await sharp(pixels, { raw: { width, height, channels: 3 } })
  .webp({ quality: 84, effort: 5, smartSubsample: true })
  .toFile(fileURLToPath(new URL('voice.webp', target)));
console.log('Voice loop', width, height, sheet.size);
