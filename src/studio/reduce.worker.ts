import { reduceGlb, type Job } from './reduce';
self.onmessage = async (e: MessageEvent<Job>) => {
  try {
    const result = await reduceGlb(e.data, (progress) => self.postMessage({ progress }));
    self.postMessage({ result }, { transfer: [result.bytes] });
  } catch (e) {
    self.postMessage({ error: (e as Error).message });
  }
};
