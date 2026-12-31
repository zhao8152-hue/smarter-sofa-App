import type { ModelConfig, Motor } from './types';
import duo from './catalog/duo.json';
export const MODELS = [duo] as ModelConfig[];
export function getDefaultModelConfig(id: string) {
  return MODELS.find((m) => m.id === id) ?? MODELS[0];
}
export const motors: Motor[] = ['headAngle', 'legAngle', 'neckAngle', 'waistAngle'];
export type Library = {
  models: ModelConfig[];
  activate: (m: ModelConfig) => void;
};
export function deliveredModels(): ModelConfig[] {
  const data = document.getElementById('sofa-products');
  if (!data) return MODELS;
  const items = JSON.parse(data.textContent) as ModelConfig[];
  data.remove();
  return items.length ? items : MODELS;
}
