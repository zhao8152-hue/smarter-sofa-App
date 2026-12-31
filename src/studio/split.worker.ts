import { inspectMesh, extract, type Job } from './split';
self.onmessage = ({ data }: MessageEvent<Job>) => {
  try {
    if (data.op === 'inspect') {
      const groups = inspectMesh(data.bytes, data.mesh, data.method);
      self.postMessage({ groups }, { transfer: [...groups.ids.values()].map((a) => a.buffer) });
    } else {
      const result = extract(data.bytes, data.mesh, data.groups, data.name, data.sample);
      self.postMessage({ result }, { transfer: [result.bytes] });
    }
  } catch (e) {
    self.postMessage({ error: (e as Error).message });
  }
};
