import { kneeWrap, ringIndex, type Ring } from './kneeWrap';
import { armStitches, stitchedLeather } from './stitching';
import { framePin, legPose } from './legDrive';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

type Size = [number, number, number];
// Metres in model space. The upper end of the pad stays tucked into the
// front roll of the cushion, with the underside recessed from the leading lip.
const seatDepth = 0.856;
const padLength = 0.362;
const padThickness = 0.096;
const padCenter = -0.144;
const padHalf = padThickness / 2;
export const legGrip = [0, padCenter, padHalf + 0.013] as const;

type Part = 'back' | 'seat' | 'arm' | 'foot' | 'base';
const V = T.Vector3;
const { sin, cos, abs, pow, exp } = Math;
const square = (n: number) => n * n;
const clamp = T.MathUtils.clamp;

// Sculpt a rounded box from a cube. Reserve more arc length at the crown
// than at the base and set each axis radius independently.
function roundedPanel(x: number, y: number, z: number, size: Size, radii: Size, cuts: Size) {
  const a = clamp(x / cuts[0], -1, 1),
    b = clamp(y / cuts[1], -1, 1),
    c = clamp(z / cuts[2], -1, 1);
  const u = (x - a * cuts[0]) / (1 - cuts[0]),
    v = (y - b * cuts[1]) / (1 - cuts[1]),
    w = (z - c * cuts[2]) / (1 - cuts[2]);
  const length = Math.hypot(u, v, w) || 1;
  return new V(
    (size[0] / 2 - radii[0]) * a + (radii[0] * u) / length,
    (size[1] / 2 - radii[1]) * b + (radii[1] * v) / length,
    (size[2] / 2 - radii[2]) * c + (radii[2] * w) / length,
  );
}

function armProfile(x: number, y: number, z: number, size: Size, side: number) {
  const p = roundedPanel(x, y, z, size, [0.093, y > 0 ? 0.149 : 0.105, 0.161], [0.32, 0.51, 0.58]);
  const a = (side * p.x * 2) / size[0],
    v = (p.y * 2) / size[1],
    t = (p.z * 2) / size[2];
  const crown = exp(-square((v - 0.64) / 0.4));
  // Plush inner roll, slightly bowed side, narrow heel at the plinth.
  p.x +=
    side *
    (a * (0.017 * (1 - v * v) + 0.005 * (1 - t * t)) - 0.021 * crown * (1 - a) * 0.5 + 0.004 * v - 0.004 * t);
  p.y +=
    0.027 * Math.max(0, v) * (1 - a * a) -
    0.023 * Math.max(0, v) * t * t +
    0.008 * Math.min(0, v) * (1 - t * t);
  p.z += 0.013 * t * (1 - v * v) + 0.006 * v - 0.012 * t * a * a;
  return p;
}

function footProfile(x: number, y: number, z: number, size: Size) {
  const p = roundedPanel(x, y, z, size, [0.062, y < 0 ? 0.062 : 0.028, 0.039], [0.625, 0.5, 0.25]);
  const a = (p.x * 2) / size[0],
    v = (p.y * 2) / size[1],
    t = (p.z * 2) / size[2];
  const tip = pow(Math.max(0, -v), 2);
  p.x *= 1 - 0.024 * tip;
  p.y += 0.009 * tip * a * a + 0.028 * pow(Math.max(0, v), 3) * pow(a, 4);
  p.z =
    p.z * (1 - 0.25 * tip - 0.15 * a * a) + 0.012 * Math.max(t, 0) * (1 - a * a) * (1 - v * v) - 0.009 * tip;
  return p;
}

// Project a subdivided cube onto a padded superellipsoid. The same surface
// coordinates place the welt, so it follows the crown and the corner folds.
function surface(part: Part, size: Size, side: number) {
  const [w, h, d] = size;
  const arm = part === 'arm',
    back = part === 'back',
    seat = part === 'seat';
  const p = back ? 10.5 : seat ? 7.6 : 10;
  return (x: number, y: number, z: number) => {
    if (arm) return armProfile(x, y, z, size, side);
    if (part === 'foot') return footProfile(x, y, z, size);
    const n = pow(pow(abs(x), p) + pow(abs(y), p) + pow(abs(z), p), -1 / p);
    const amount = back ? 0.024 : part === 'base' ? 0.01 : 0.07;
    const xx = x * n,
      yy = y * n,
      zz = z * n;
    const u = xx * (1 - amount * (square(yy) + square(zz)) * 0.38);
    const v = yy * (1 - amount * (square(xx) + square(zz)));
    const t = zz * (1 - amount * (square(xx) + square(yy)));
    const point = new V((w * u) / 2, (h * v) / 2, (d * t) / 2);
    const edge = exp(-square((abs(xx) - 0.8) / 0.19));
    const folds =
      0.0039 * edge * (sin(xx * 49 + yy * 9 + side * 5) * 0.6 + cos(yy * 30 - xx * 13 + side) * 0.5);
    if (back) {
      // A single continuous hide. A pinched channel 40% below the crown
      // separates the head support from the deeper lumbar roll.
      const seam = yy - (0.304 + 0.011 * cos(xx * 3 + side));
      const pinch = exp(-square(seam / 0.041));
      const roll = exp(-square(seam / 0.135));
      const face = Math.max(0, zz);
      const taper = 1 - 0.015 * yy - 0.015 * pinch - 0.006 * roll;
      point.x *= taper;
      point.z += face * 0.012 * exp(-square((yy + 0.5) / 0.33)) * (1 - xx * xx);
      point.y += 0.007 * (1 - xx * xx) * yy;
      point.z +=
        face *
        (0.033 * (1 - xx * xx) * (1 - yy * yy) +
          0.037 * exp(-square((yy + 0.41) / 0.42)) +
          0.021 * exp(-square((yy - 0.62) / 0.32)) -
          0.027 * roll -
          0.022 * pinch -
          0.024 * pow(abs(xx), 3) -
          0.011 * pow(abs(yy), 3) +
          folds * 0.41 +
          0.0018 * sin(8 * xx + 4 * yy + side));
    }
    if (seat) {
      // Ease the corner into the hinge roll so the diagonal cut of the two
      // rounded panels cannot open at mid-stroke.
      point.z += 0.043 * pow(xx, 4) * pow(Math.max(zz, 0), 3);
      point.y +=
        0.033 * (1 - xx * xx) * (1 - zz * zz) + 0.0014 * edge * sin(zz * 25 + xx * 16) - 0.018 * (1 - zz);
    }
    return point;
  };
}

// A tileable leather grain: shallow cellular creases, pores and broad variations.
// Use a normal map instead of adding subpixel geometry to the moving cushions.
export function leatherMaps(compact = false) {
  const N = compact ? 192 : 512,
    cells = compact ? 36 : 96;
  const heights = new Float32Array(N * N);
  const rgb = new Uint8Array(N * N * 4);
  const normal = new Uint8Array(N * N * 4);
  function hash(x: number, y: number) {
    const v = sin(x * 73.27 + y * 131.3) * 43758.545;
    return v - Math.floor(v);
  }
  // Each Voronoi cell is shared by many pixels. Sample its seed only once.
  const seedX = new Float32Array(cells * cells),
    seedY = new Float32Array(cells * cells);
  for (let x = 0; x < cells; x++)
    for (let y = 0; y < cells; y++) {
      seedX[x * cells + y] = 0.1 + 0.8 * hash(x, y);
      seedY[x * cells + y] = 0.1 + 0.8 * hash(y, x + 19);
    }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = (x / N) * cells,
        v = (y / N) * cells;
      let first = 8,
        second = 8;
      for (let i = Math.floor(u) - 1; i <= Math.floor(u) + 1; i++)
        for (let j = Math.floor(v) - 1; j <= Math.floor(v) + 1; j++) {
          const a = (i + cells) % cells,
            b = (j + cells) % cells;
          const idx = a * cells + b;
          const r = square(i + seedX[idx] - u) + square(j + seedY[idx] - v);
          if (r < first) {
            second = first;
            first = r;
          } else if (r < second) second = r;
        }
      const pore = hash(x, y);
      const h = 1 - exp(-(second - first) * 6) + 0.48 * pore;
      const k = y * N + x;
      heights[k] = h;
      const color = 224 + h * 17 + sin(u * 0.7854 + sin(v * 0.3927)) * 3 + pore * 3;
      rgb[4 * k] = rgb[4 * k + 1] = rgb[4 * k + 2] = color;
      rgb[4 * k + 3] = 255;
    }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const k = y * N + x;
      const dx = heights[k] - heights[y * N + ((x + 1) % N)];
      const dy = heights[k] - heights[((y + 1) % N) * N + x];
      const len = 127 / Math.hypot(dx, dy, 1);
      normal[4 * k] = 128 + dx * len;
      normal[4 * k + 1] = 128 + dy * len;
      normal[4 * k + 2] = 128 + len;
      normal[4 * k + 3] = 255;
    }
  function texture(data: Uint8Array<ArrayBuffer>) {
    const tex = new T.DataTexture(data, N, N);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.magFilter = T.LinearFilter;
    tex.minFilter = T.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }
  return { map: texture(rgb), normalMap: texture(normal) };
}
export function buildSofa(maps?: ReturnType<typeof leatherMaps>, hide?: T.Texture, compact = false) {
  const leather = new T.MeshStandardMaterial({
    color: '#b5612e',
    roughness: 0.46,
    metalness: 0,
    vertexColors: true,
    ...maps,
    normalScale: new T.Vector2().setScalar(compact ? 0.22 : 0.49),
  });
  // Broad window light and subtle hide variation, evaluated in the sofa's world space.
  leather.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 vRoom;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvRoom=(modelMatrix*vec4(transformed,1.)).xyz;',
      );
    shader.fragmentShader =
      'varying vec3 vRoom;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
     #include <color_fragment>
     float daylight=vRoom.x-.83*vRoom.y+.26*vRoom.z;
     float soft=smoothstep(-.7,.74,daylight);
     float strip=smoothstep(-1.15,-.93,daylight)-smoothstep(-.87,-.52,daylight);
     float bounce=smoothstep(.05,.65,vRoom.y);
     float variation=sin(vRoom.x*41.+sin(vRoom.y*27.))*sin(vRoom.z*21.+vRoom.y*39.);
     diffuseColor.rgb*= (.63+.53*soft+.22*strip+.032*variation)*(.69+.31*bounce);
   `,
      );
  };
  // Bind the leather grain and tonal variation from the reference to the
  // individual panels. Each UV stays in the same piece of hide as it moves.
  // All curvature, creases, moving light and cast shadows use the 3D mesh.
  if (hide) {
    hide.colorSpace = T.SRGBColorSpace;
    const lighting = leather.onBeforeCompile;
    leather.onBeforeCompile = function (shader, renderer) {
      lighting.call(this, shader, renderer);
      shader.uniforms.hide = { value: hide };
      shader.vertexShader =
        'attribute vec3 panel; varying vec3 vPanel;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPanel=panel;');
      shader.fragmentShader =
        'uniform sampler2D hide; varying vec3 vPanel;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
       vec3 hideColor=texture2D(hide,vPanel.xy).rgb;
       vec3 relief=clamp(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse,vec3(0.),vec3(.95));
       vec3 upholstery=hideColor*(vec3(.62)+.72*sqrt(relief))+reflectedLight.directSpecular+reflectedLight.indirectSpecular;
       outgoingLight=mix(outgoingLight,upholstery,vPanel.z);
       #include <opaque_fragment>
      `,
        );
    };
  }
  const armLeather = stitchedLeather(leather);
  armLeather.roughness = 0.49;
  armLeather.normalScale.setScalar(compact ? 0.19 : 0.29);
  const padLeather = stitchedLeather(leather);
  padLeather.roughness = 0.65;
  const footLeather = leather.clone();
  footLeather.onBeforeCompile = leather.onBeforeCompile;
  footLeather.roughness = padLeather.roughness;
  const welt = new T.MeshStandardMaterial({ color: '#a45425', roughness: 0.59 });
  const thread = new T.MeshBasicMaterial({ color: '#e0a875' });
  const dark = new T.MeshStandardMaterial({ color: '#281c16', roughness: 0.63 });
  const metal = new T.MeshStandardMaterial({ color: '#bea88e', metalness: 0.76, roughness: 0.26 });
  function block(parent: T.Object3D, size: Size, pos: Size, r: number, material: T.Material) {
    const mesh = new T.Mesh(new RoundedBoxGeometry(...size, compact ? 1 : 3, r), material);
    mesh.position.set(...pos);
    parent.add(mesh);
    return mesh;
  }
  const mobileSegments: Record<Part, Size> = {
    back: [32, 60, 8],
    seat: [20, 16, 16],
    foot: [20, 14, 8],
    arm: [16, 18, 18],
    base: [8, 4, 6],
  };
  function cushion(parent: T.Object3D, name: Part, side: number, size: Size, pos: Size, ring?: Ring) {
    const point = surface(name, size, side);
    const segments: Size = compact
      ? mobileSegments[name]
      : [
          name === 'back' ? 72 : name === 'arm' ? 28 : 36,
          name === 'back' ? 100 : name === 'base' ? 8 : 28,
          name === 'arm' || name === 'seat' ? 32 : 14,
        ];
    const geometry = new T.BoxGeometry(2, 2, 2, ...segments);
    const edges = new Map<number, number[]>();
    const { position, uv, normal } = geometry.attributes;
    const recess: [number, number, number][] = [];
    const shading = [],
      panel = [];
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i);
      // Only cube edges have duplicates. Match their undeformed grid coordinates
      // instead of cloning and welding the full mesh for smooth shading.
      if (Number(abs(x) === 1) + Number(abs(y) === 1) + Number(abs(z) === 1) >= 2) {
        const key =
          (Math.round(((x + 1) * segments[0]) / 2) * 128 + Math.round(((y + 1) * segments[1]) / 2)) * 128 +
          Math.round(((z + 1) * segments[2]) / 2);
        const list = edges.get(key);
        if (list) list.push(i);
        else edges.set(key, [i]);
      }
      const pt = point(x, y, z);
      if (ring) {
        const isSeat = name === 'seat';
        const cut = isSeat ? 0.625 : 2 / 7;
        const along = isSeat ? z : y;
        const face = isSeat ? y : z;
        const around = (1 - face) * (isSeat ? 2 : 1);
        if (Math.abs(along - cut) < 0.00001 && around <= 1.00001 && (face === 1 || Math.abs(x) === 1)) {
          ring[ringIndex(x, around, segments[0], compact ? 4 : 7)] = i;
        }
        // Recess the foam underneath the moving skin.
        const tuck = Math.max(0, (along - cut) / (1 - cut)) * Math.max(0, 1 - around);
        if (tuck > 1e-6)
          recess.push([i, pt.y - (isSeat ? 0.064 : 0.009) * tuck, pt.z - (isSeat ? 0.012 : 0.041) * tuck]);
      }
      const { x: px, y: py, z: pz } = pt;
      position.setXYZ(i, px, py, pz);
      // Coherent scale on each of the six leather panels.
      const a = normal.getX(i) ? pz : px,
        b = normal.getY(i) ? pz : py;
      uv.setXY(i, a * 1.9, b * 1.9);
      const right = side > 0;
      const xn = (px * 2) / size[0],
        yn = (py * 2) / size[1],
        zn = (pz * 2) / size[2];
      let sx = 0,
        sy = 0,
        weight = 0;
      const front = T.MathUtils.smoothstep(z, 0.06, 0.94);
      if (name === 'back') {
        const v = y - 0.304;
        sx = (right ? 963 : 539) + xn * 188 + 12 * yn;
        sy = v > 0 ? 433 - v * 133 : 441 - v * 112;
        weight = 0.85 * front * (1 - 0.72 * exp(-square(v / 0.07))) * (1 - 0.54 * pow(abs(xn), 8));
      } else if (name === 'foot') {
        sx = (right ? 901 : 467) + xn * 192;
        sy = 748 - yn * 78;
        weight = 0.84 * T.MathUtils.smoothstep(zn, 0, 0.8);
      } else if (name === 'seat') {
        sx = (right ? 908 : 489) + xn * 166;
        sy = 622 + zn * 25;
        weight = 0.36 * T.MathUtils.smoothstep(y, 0.2, 0.95);
      } else if (name === 'arm') {
        // A single clean swatch spans the shoulder and outer face.
        sx = (right ? 902 : 461) + side * (xn * side * 46 - zn * 134);
        sy = 745 - yn * 52 + xn * 19 + 4 * sin(zn * 5 + xn);
        weight = 0.53 - 0.16 * front;
      }
      panel.push(sx / 1448, 1 - sy / 1086, weight);
      let ao = 1;
      const sideFade = pow(abs(name === 'foot' ? xn : x), 5),
        lower = pow(Math.max(0, -y), 3);
      switch (name) {
        case 'back': {
          const channel = y - (0.304 + 0.011 * cos(x * 3 + side));
          ao = (1 - 0.36 * sideFade) * (1 - 0.54 * lower) * (1 - 0.76 * exp(-square(channel / 0.052)));
          break;
        }
        case 'seat':
          ao = (1 - 0.59 * sideFade) * (1 - 0.7 * clamp(-z + 0.22, 0, 1)) * (1 - 0.4 * lower);
          break;
        case 'foot':
          ao = (1 - 0.41 * sideFade) * (1 - 0.55 * lower - 0.38 * pow(Math.max(0, y), 6));
          break;
        case 'arm':
          ao =
            (1 + 0.78 * pow(Math.max(0, yn), 3)) *
            (1 - 0.52 * pow(Math.max(0, -yn), 4)) *
            (1 - 0.63 * clamp(-side * xn, 0, 1) * clamp(1 - yn, 0, 1));
          break;
        case 'base':
          ao = 0.31;
          break;
      }
      ao *= 0.94 + 0.04 * sin(x * 3 + y + z * 2 + side) + 0.015 * cos(y * 11 + z * 5 - x * 3);
      shading.push(ao, ao, ao);
    }
    geometry.setAttribute('color', new T.Float32BufferAttribute(shading, 3));
    geometry.computeVertexNormals();
    const avg = new V(),
      tmp = new V();
    for (const ids of edges.values()) {
      avg.set(0, 0, 0);
      for (const i of ids) avg.add(tmp.fromBufferAttribute(normal, i));
      avg.normalize();
      for (const i of ids) normal.setXYZ(i, avg.x, avg.y, avg.z);
    }
    // Keep the boundary normal of the visible, uncompressed surface.
    for (const [i, y, z] of recess) {
      position.setY(i, y);
      position.setZ(i, z);
    }
    if (hide) geometry.setAttribute('panel', new T.Float32BufferAttribute(panel, 3));
    const mesh = new T.Mesh(geometry, name === 'arm' ? armLeather : name === 'foot' ? footLeather : leather);
    mesh.castShadow = mesh.receiveShadow = !compact;
    mesh.name = name;
    mesh.position.set(...pos);
    parent.add(mesh);
    function cord(path: T.Vector3[], radius: number, material: T.Material, closed = false) {
      const curve = new T.CatmullRomCurve3(path, closed);
      mesh.add(
        new T.Mesh(
          new T.TubeGeometry(
            curve,
            compact ? Math.ceil(path.length * 0.7) : path.length * 2,
            radius,
            compact ? 3 : 4,
            closed,
          ),
          material,
        ),
      );
    }
    const line = (f: (v: number) => T.Vector3) => Array.from({ length: 33 }, (_, i) => f(i / 16 - 1));
    if (name === 'back') {
      const fold = Array.from({ length: 73 }, (_, i) => {
        const x = i / 36 - 1;
        return point(x, 0.304 + 0.011 * cos(x * 3 + side), 1);
      });
      cord(fold, 0.0016, dark);
      if (!compact)
        for (const x of [-1, 1])
          cord(
            line((y) => point(x, y, 0.905)),
            0.0017,
            welt,
          );
    }
    if (name === 'arm') {
      // One wraparound seam: up the inner front edge, around the shoulder,
      // then along the outside crown. The entire outer side is one panel.
      const wrap: T.Vector3[] = [];
      for (let i = 0; i < 28; i++) wrap.push(point(-side * 0.61, -1 + (i * 1.51) / 28, 1));
      // Follow a constant angle around the quarter-circle at the outer
      // shoulder. Interpolating straight across this turn kinks the seam.
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        wrap.push(point(side * (-0.61 + 0.29 * t * t), 0.51 + 0.49 * (2 * t - t * t), 1 - 0.072 * pow(t, 3)));
      }
      for (let i = 1; i < 13; i++) wrap.push(point(side * (-0.32 + (0.64 * i) / 13), 1, 0.928));
      for (let i = 0; i <= 18; i++) {
        const theta = (Math.PI * i) / 36;
        wrap.push(point(side * (0.32 + 0.68 * 0.63 * sin(theta)), 1, 0.58 + 0.42 * 0.83 * cos(theta)));
      }
      for (let i = 1; i <= 26; i++)
        wrap.push(point(side * (0.7484 + (0.025 * i) / 26), 1, 0.58 - (1.16 * i) / 26));
      for (let i = 1; i <= 12; i++) {
        const theta = (Math.PI * i) / 24;
        wrap.push(point(side * (0.32 + 0.4534 * cos(theta)), 1, -0.58 - 0.315 * sin(theta)));
      }
      if (hide) {
        armStitches(geometry, wrap);
        return mesh;
      }
      const outward = (p: T.Vector3) =>
        new V(
          side * Math.max(0, (side * p.x) / 0.067),
          Math.max(0, p.y - 0.12) / 0.12,
          Math.max(0, p.z - 0.31) / 0.14,
        ).normalize();
      wrap.forEach((p) => p.addScaledVector(outward(p), 0.0016));
      cord(wrap, compact ? 0.0026 : 0.002, welt);
      {
        for (const sign of compact ? [1] : [-1, 1]) {
          const path = wrap.map((p, i) => {
            const tangent = wrap[Math.min(i + 1, wrap.length - 1)]
              .clone()
              .sub(wrap[Math.max(0, i - 1)])
              .normalize();
            const n = outward(p);
            return p.clone().addScaledVector(tangent.cross(n).normalize(), sign * 0.005);
          });
          cord(path, compact ? 0.0018 : 0.00135, thread);
        }
      }
    }
    return mesh;
  }
  const group = new T.Group();
  group.name = 'Cognac Duo';
  block(group, [1.985, 0.063, 0.825], [0, 0.033, -0.02], 0.027, dark);
  const seats = ([-1, 1] as const).map((side) => {
    const part = new T.Group();
    part.name = side === 1 ? 'right' : 'left';
    group.add(part);
    part.position.x = 0.403 * side;
    const arm = cushion(part, 'arm', side, [0.249, 0.542, 1.012], [side * 0.513, 0.305, -0.003]);
    if (side === 1) {
      const button = block(arm, [0.015, 0.054, 0.106], [0.136, 0.126, 0.377], 0.009, dark);
      button.rotation.z = 0.065;
      button.rotation.y = -0.215;
      for (const z of [-0.021, 0.021]) block(button, [0.006, 0.025, 0.032], [0.01, 0, z], 0.003, metal);
    }
    cushion(part, 'base', side, [0.805, 0.374, 0.85], [0, 0.207, -0.044]);
    const seatEdge: Ring = [],
      padEdge: Ring = [];
    const seat = cushion(part, 'seat', side, [0.847, 0.196, seatDepth], [0, 0.379, 0.068], seatEdge);
    const back = new T.Group(),
      foot = new T.Group();
    part.add(back, foot);
    back.name = 'backrest_' + part.name;
    foot.name = 'legrest_' + part.name;
    cushion(back, 'back', side, [0.831, 0.582, 0.234], [0, 0.267, -0.028]);
    const pad = cushion(foot, 'foot', side, [0.813, padLength, padThickness], [0, padCenter, 0], padEdge);
    const wrap = kneeWrap(seat, pad, seatEdge, padEdge, padLeather, compact, !!hide, side);
    part.add(wrap.mesh);
    const support = block(foot, [0.641, 0.167, 0.021], [0, -0.106, -padHalf], 0.009, dark);
    support.name = 'undertray_' + part.name;
    // The housing and piston retain their own lengths; only their overlap
    // changes. One actuator is centred under each independently driven seat.
    const sleeve = new T.Mesh(new T.CylinderGeometry(0.019, 0.019, 0.292, 12), dark);
    const piston = new T.Mesh(new T.CylinderGeometry(0.01, 0.01, 0.217, 12), metal);
    sleeve.name = 'sleeve_' + part.name;
    piston.name = 'piston_' + part.name;
    part.add(sleeve, piston);
    seat.name = 'seat_' + part.name;
    arm.name = 'armrest_' + part.name;
    return { part, seat, back, foot, sleeve, piston, wrap };
  });
  return { group, seats };
}
export function positionSeat(seat: ReturnType<typeof buildSofa>['seats'][number], head: number, leg: number) {
  const tilt = T.MathUtils.degToRad(head);
  seat.back.position.set(0, 0.374 - 0.017 * sin(tilt), -0.19 + 0.085 * sin(tilt));
  seat.back.rotation.x = -0.145 - tilt * 0.94;
  const pose = legPose(leg);
  seat.foot.position.set(0, pose.y / 1000, pose.z / 1000);
  seat.foot.rotation.x = pose.rotation;
  seat.wrap.bend(seat.foot);
  const uy = cos(pose.driveAngle),
    uz = sin(pose.driveAngle);
  seat.sleeve.position.set(0, (framePin.y + 146 * uy) / 1000, (framePin.z + 146 * uz) / 1000);
  seat.piston.position.set(0, (pose.pinY - 108.5 * uy) / 1000, (pose.pinZ - 108.5 * uz) / 1000);
  seat.sleeve.rotation.x = seat.piston.rotation.x = pose.driveAngle;
}
