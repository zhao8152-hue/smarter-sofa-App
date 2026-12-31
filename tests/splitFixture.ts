import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { Group, Mesh, MeshStandardMaterial, BoxGeometry, BufferGeometry } from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { parseScene } from '../src/lib/rig';
class BlobReader {
  result?: ArrayBuffer;
  onloadend?: () => void;
  async readAsArrayBuffer(blob: Blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
}
if (!globalThis.FileReader) Object.defineProperty(globalThis, 'FileReader', { value: BlobReader });
export async function makeFixture(kind: 'sofa' | 'cube' | 'material' | 'nested' = 'sofa') {
  const matte = new MeshStandardMaterial({ color: '#c19b75' });
  let g: BufferGeometry;
  if (kind === 'sofa' || kind === 'nested') {
    const scene = await parseScene(Uint8Array.from(readFileSync('public/models/sofa_recliner.glb')).buffer);
    scene.updateMatrixWorld(true);
    const parts: BufferGeometry[] = [];
    scene.traverse((o) => {
      if (o instanceof Mesh) parts.push(o.geometry.clone().applyMatrix4(o.matrixWorld));
    });
    g = mergeGeometries(parts, false);
  } else {
    g = new BoxGeometry(1, 1, 1, 10, 10, 10).toNonIndexed();
    if (kind === 'cube') g.clearGroups();
  }
  const obj = new Mesh(
    g,
    kind === 'material'
      ? Array.from({ length: 6 }, (_, i) => (i % 2 ? matte : new MeshStandardMaterial({ color: '#99aabb' })))
      : matte,
  );
  obj.name = 'CustomerSofa';
  const root = new Group();
  root.name = 'assembly';
  if (kind === 'nested') {
    root.rotation.y = 0.4;
    root.position.y = 0.2;
    obj.position.set(0.1, 0.3, 0.2);
    obj.rotation.z = 0.3;
    obj.scale.set(1.2, 1, 0.9);
  }
  root.add(obj);
  return (await new GLTFExporter().parseAsync(root, { binary: true, trs: true })) as ArrayBuffer;
}
if (process.argv.includes('--make-split-fixture')) {
  mkdirSync('output/playwright', { recursive: true });
  for (const kind of ['sofa', 'cube'] as const)
    writeFileSync('output/playwright/' + kind + '.glb', new Uint8Array(await makeFixture(kind)));
}
