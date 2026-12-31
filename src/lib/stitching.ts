import * as T from 'three';

// Store cross-seam distance, arc length and coverage at each vertex. Both rows
// are shaded in leather space, so they cannot float, clip or lag behind a pad.
export function armStitches(geometry: T.BufferGeometry, points: T.Vector3[]) {
  const { position, normal } = geometry.attributes;
  // Smooth the shoulder turn across the panel boundaries.
  const path = points.map((p, i) => {
    const q = new T.Vector3();
    for (let k = -4; k <= 4; k++)
      q.addScaledVector(points[T.MathUtils.clamp(i + k, 0, points.length - 1)], (5 - Math.abs(k)) / 25);
    return q;
  });
  const arc = [0];
  for (let i = 1; i < path.length; i++) arc.push(arc[i - 1] + path[i].distanceTo(path[i - 1]));
  const values = new Float32Array(position.count * 3);
  const p = new T.Vector3(),
    n = new T.Vector3(),
    dir = new T.Vector3(),
    delta = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    let nearest = 0,
      dist = Infinity;
    for (let j = 0; j < path.length; j++) {
      const d = p.distanceToSquared(path[j]);
      if (d < dist) {
        nearest = j;
        dist = d;
      }
    }
    const a = path[Math.max(nearest - 1, 0)],
      b = path[Math.min(nearest + 1, path.length - 1)];
    dir.subVectors(b, a).normalize();
    n.fromBufferAttribute(normal, i);
    delta.subVectors(p, path[nearest]);
    const offset = delta.dot(dir);
    const across = delta.dot(dir.cross(n).normalize());
    values[3 * i] = across;
    values[3 * i + 1] = arc[nearest] + offset;
    values[3 * i + 2] = 1 - T.MathUtils.smoothstep(Math.sqrt(dist), 0.043, 0.084);
  }
  geometry.setAttribute('seam', new T.BufferAttribute(values, 3));
}

export function stitchedLeather(base: T.MeshStandardMaterial) {
  const material = base.clone();
  material.onBeforeCompile = function (shader, renderer) {
    base.onBeforeCompile.call(this, shader, renderer);
    shader.vertexShader =
      'attribute vec3 seam; varying vec3 stitchCoord;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nstitchCoord=seam;');
    shader.fragmentShader =
      'varying vec3 stitchCoord;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      float edge=abs(stitchCoord.x);
      float widthPx=clamp(fwidth(stitchCoord.x)*.55,.00045,.004);
      float face=smoothstep(.68,.97,stitchCoord.z);
      float groove=1.-smoothstep(.0009,.0024+widthPx,edge);
      float row=1.-smoothstep(.00042,.00105+widthPx,abs(edge-.0039));
      float pitch=stitchCoord.y*104.;
      float thread=mix(1.-smoothstep(.28,.385,abs(fract(pitch)-.5)),.64,smoothstep(.28,.75,fwidth(pitch)));
      outgoingLight*=1.-.61*groove*face;
      outgoingLight=mix(outgoingLight,vec3(.85,.49,.23),face*row*thread*.66*min(1.,.00155/widthPx));
      #include <opaque_fragment>
    `,
      );
  };
  return material;
}
