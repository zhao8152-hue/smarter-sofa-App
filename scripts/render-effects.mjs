// Offline procedural artwork. Only needed to re-author the checked-in WebP sheets.
// Optional build tool: npm install --prefix node_modules/.sofa-tools sharp@0.35.6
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
const previews = new URL('../src/assets/comfort/', import.meta.url);
mkdirSync(target, { recursive: true });
mkdirSync(previews, { recursive: true });
const { sin, cos, exp, sqrt, atan2, PI, max, min } = Math;
const tau = PI * 2;
const gauss = (x) => exp(-x * x);
const ease = (x) => {
  x = min(1, max(0, x));
  return x * x * (3 - 2 * x);
};
const ring = (u, v) => gauss(sin(PI * (u - v)) / 0.48);
const ice = [61, 198, 247],
  white = [233, 254, 255],
  gold = [255, 184, 70],
  pearl = [255, 235, 255];
// Composite the highlights in premultiplied space before quantising alpha.
let r, g, b, a;
function over(rgb, alpha) {
  if (alpha < 0.0005) return;
  const k = min(1, alpha),
    q = 1 - k;
  r = r * q + k * rgb[0];
  g = g * q + k * rgb[1];
  b = b * q + k * rgb[2];
  a = a * q + k;
}
function airflow(t) {
  const theta = t * tau;
  // A strand's centreline and travelling specular head are periodic across
  // the loop seam. Integrate several overlapping translucent filaments.
  return (y) => {
    const p = (178 - y) / 167;
    const strands = [];
    for (let j = -4; j <= 4; j++) {
      const f = j / 4,
        edge = Math.abs(f);
      const q = p / (1 - 0.19 * edge + 0.035 * cos(theta + j));
      const path =
        62 +
        q * (10 + 11 * sin(q * 5.8 - theta + 0.8 * f) + 5 * cos(q * 9 - theta + f)) +
        f * (21 + 8 * q + 5 * cos(6 * q - theta + 1.2 * f)) +
        3 * sin(9 * q + f - theta);
      const phase = t + 0.26 * j + 0.04 * sin(j);
      const fade = ease((1 - q) / 0.34) * ease((q + 0.04) / 0.18) * (1 - 0.32 * edge);
      strands.push({
        path,
        fade,
        flash: ring(q, phase),
        point: gauss(sin(PI * (q - phase)) / 0.067),
        thin: 1.22 - 0.4 * edge,
      });
    }
    return (x) => {
      const dx = x - 62;
      over(ice, 0.45 * gauss(dx / 32) * gauss((y - 165) / 34));
      over([107, 225, 255], 0.42 * gauss(dx / 34) * gauss((y - 178) / 7));
      over(white, 0.68 * gauss(dx / 27) * gauss((y - 178) / 1.4));
      for (const s of strands) {
        if (!s.fade) continue;
        const d = x - s.path;
        over([103, 219, 255], s.fade * (0.06 + 0.21 * s.flash) * gauss(d / 5.2));
        over(white, s.fade * (0.41 + 0.58 * s.flash) * gauss(d / s.thin));
        over([184, 248, 255], s.fade * s.point * 0.84 * gauss(d / 4.8));
        over(white, s.fade * s.point * gauss(d / 2.2));
      }
    };
  };
}

function warmth(t) {
  const pulse = 0.5 - 0.5 * cos(t * tau);
  return (y) => (x) => {
    const u = (x - 128) / 124,
      v = (y - 72) / 70;
    // A softer cushion pass occupies the bottom quarter of each cell.
    // Avoid aliasing from squeezing the lumbar linework into a narrow seat.
    if (y >= 144) {
      const r = (y - 168) / 22;
      const envelope = ease(1 - u * u - r * r);
      over([255, 84, 23], (0.66 + 0.22 * pulse) * envelope);
      over(gold, (0.26 + 0.37 * pulse) * gauss(1.7 * u) * gauss(2 * r) * envelope);
      for (let j = -1; j <= 1; j++) {
        const d = y - 168 - j * 5 - u * u * 5 + 2;
        over([255, 224, 144], (0.14 + 0.38 * ring(j * 0.16, t)) * envelope * gauss(d / 1.6));
      }
      return;
    }
    if (y > 136) return;
    const d = u * u + v * v;
    over([255, 66, 12], (0.56 + 0.22 * pulse) * ease(1 - d) * gauss(u * 0.8));
    over(gold, (0.16 + 0.22 * pulse) * gauss(2.2 * u) * gauss(1.9 * v));
    // Shallow curved isotherms; stagger the travelling wave from low to high.
    for (let j = 0; j < 8; j++) {
      const q = j / 7;
      const wave = ring(q * 0.72, t);
      const taper = ease((1.04 - Math.abs(u) * 1.23) / 0.69);
      const arc = y - (110 - 84 * q + u * u * (19 - 8 * q) - wave * 2.7);
      const intensity = (0.12 + 0.66 * wave) * taper;
      over([255, 156, 46], intensity * 0.63 * gauss(arc / 5.3));
      over([255, 233, 160], intensity * 0.87 * gauss(arc / 1.25));
    }
  };
}

function pressure(t) {
  const pulse = 0.5 + 0.5 * cos(tau * t);
  const crests = Array.from({ length: 3 }, (_, i) => {
    const p = (t + i / 3) % 1;
    return { r: 8 + 50 * p, a: Math.pow(sin(PI * p), 1.32) };
  });
  return (y) => (x) => {
    const dx = x - 64,
      dy = y - 64;
    const rad = sqrt(dx * dx + dy * dy),
      angle = atan2(dy, dx);
    const light = 0.52 + 0.48 * cos(2 * angle + tau * t - 0.7);
    over([178, 124, 237], 0.38 * gauss(rad / 35));
    over([80, 40, 106], 0.56 * gauss(rad / (14 + 5 * pulse)));
    for (const h of crests) {
      const d = rad - h.r;
      over([187, 130, 246], h.a * 0.31 * gauss(d / 6));
      over([221, 175, 255], h.a * (0.16 + 0.51 * light) * gauss(d / 2.7));
      over(pearl, h.a * (0.16 + 0.83 * light) * gauss((d + 1.1) / 1.36));
    }
    over([244, 189, 255], (0.24 + 0.56 * pulse) * gauss(rad / 10));
    over(pearl, 0.72 * pulse * gauss(rad / 4));
  };
}

// Render at 2x, downsample each premultiplied pixel. Leave clear gutters
// so the runtime can bilinearly filter at arbitrary fractional scales.
async function sheet(name, art, w, h, cols, rows, preview = false) {
  if (!preview) {
    // Eight evenly spaced frames can animate immediately on a cold connection.
    await sheet(name, art, w, h, cols, 1, true);
    if (process.argv.includes('--previews')) return;
  }
  const width = w * cols,
    height = h * rows;
  const data = Buffer.alloc(width * height * 4);
  for (let frame = 0; frame < cols * rows; frame++) {
    const scan = art(frame / (cols * rows));
    const x0 = (frame % cols) * w,
      y0 = Math.floor(frame / cols) * h;
    for (let y = 2; y < h - 2; y++) {
      const y1 = scan(y + 0.25),
        y2 = scan(y + 0.75);
      for (let x = 2; x < w - 2; x++) {
        let R = 0,
          G = 0,
          B = 0,
          A = 0;
        for (let n = 0; n < 4; n++) {
          r = g = b = a = 0;
          (n < 2 ? y1 : y2)(x + (n % 2 ? 0.75 : 0.25));
          R += r;
          G += g;
          B += b;
          A += a;
        }
        const alpha = Math.round(((255 * A) / 4) * ease(min(x - 2, y - 2, w - x - 3, h - y - 3) / 7));
        if (!alpha) continue;
        const i = 4 * ((y0 + y) * width + x0 + x);
        data[i] = Math.round(R / A);
        data[i + 1] = Math.round(G / A);
        data[i + 2] = Math.round(B / A);
        data[i + 3] = alpha;
      }
    }
  }
  const image = sharp(data, { raw: { width, height, channels: 4 } });
  if (preview) image.resize(width / 4, height / 4);
  const result = await image
    .webp({ quality: preview ? 65 : 78, alphaQuality: preview ? 55 : 78, effort: 5, smartSubsample: true })
    .toFile(fileURLToPath(new URL(name + '.webp', preview ? previews : target)));
  console.log(name, { width: result.width, height: result.height, frames: cols * rows, bytes: result.size });
}
await sheet('airflow', airflow, 128, 208, 8, 6);
await sheet('warmth', warmth, 256, 192, 8, 5);
await sheet('pressure', pressure, 128, 128, 8, 6);
