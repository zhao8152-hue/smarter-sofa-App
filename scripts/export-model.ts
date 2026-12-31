import { mkdirSync, writeFileSync } from 'node:fs';
import { Vector3, TubeGeometry, CatmullRomCurve3, Mesh, MeshStandardMaterial } from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildSofa, positionSeat } from '../src/lib/upholstery';

// Binary GLTF export only needs the async Blob reader in Node.
class BlobReader {
  result?: ArrayBuffer;
  onloadend?: () => void;
  async readAsArrayBuffer(blob: Blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
}
if (!globalThis.FileReader) Object.defineProperty(globalThis, 'FileReader', { value: BlobReader });
const { group, seats } = buildSofa();
seats.forEach((s) => positionSeat(s, 0, 0));
// GLB has no custom stitch shader. Bake both threads along the neutral
// bend so that the exported file still shows the turnover location.
const thread = new MeshStandardMaterial({ color: '#d59a64', roughness: 0.78 });
for (const { wrap } of seats) {
  const { mesh, join, seatEdge } = wrap;
  const { position, normal } = mesh.geometry.attributes;
  const width = seatEdge.length;
  for (const sign of [-1, 1]) {
    const points = seatEdge.map((_, i) => {
      const j = join * width + i;
      return new Vector3()
        .fromBufferAttribute(position, j)
        .lerp(new Vector3().fromBufferAttribute(position, j + sign * width), 0.29)
        .addScaledVector(new Vector3().fromBufferAttribute(normal, j), 0.0006);
    });
    mesh.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(points), 128, 0.0009, 4), thread));
  }
}
const data = await new GLTFExporter().parseAsync(group, { binary: true, trs: true });
if (!(data instanceof ArrayBuffer)) throw Error('Expected GLB');
const release = new URL('../release/', import.meta.url);
mkdirSync(release, { recursive: true });
writeFileSync(new URL('Cognac-Duo.glb', release), Buffer.from(data));
