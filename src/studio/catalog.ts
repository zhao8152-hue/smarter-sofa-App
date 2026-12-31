import type { ModelConfig } from '../types';
import studio from '../../public/models/sofa_recliner.config.json';
export const sample = studio as ModelConfig;
export const sampleUrl = './models/sofa_recliner.glb';
export function catalogStore(save?: ModelConfig | string) {
  return new Promise<ModelConfig[]>((resolve, reject) => {
    const req = indexedDB.open('sofa-models', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('products', { keyPath: 'id' });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction('products', save ? 'readwrite' : 'readonly');
        const table = tx.objectStore('products');
        if (typeof save === 'string') table.delete(save);
        else if (save) table.put(save);
        const read = save ? undefined : table.getAll();
        tx.oncomplete = () => resolve(read?.result ?? []);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}
