/**
 * 模型注册表 — 所有可用模型的集中管理
 *
 * 添加新模型：
 * 1. 将 .glb 文件放入 public/models/ 目录
 * 2. 可选：创建对应的 .config.json 配置文件
 * 3. 在 MODELS 数组中添加一条记录
 */
import { ModelConfig } from './types';

export interface ModelRegistryEntry {
  id: string;
  name: string;
  description?: string;
}

/** 可用模型列表 */
export const MODELS: ModelRegistryEntry[] = [
  {
    id: 'sofa_recliner',
    name: '双人沙发',
    description: '默认双人位电动功能沙发',
  },
];

/** 获取模型的 GLB 文件 URL（相对于部署路径） */
export function getModelGlbUrl(modelId: string): string {
  return `./models/${modelId}.glb`;
}

/** 获取模型的配置文件 URL */
export function getModelConfigUrl(modelId: string): string {
  return `./models/${modelId}.config.json`;
}

/** 异步加载模型配置，失败时返回 null */
export async function loadModelConfig(modelId: string, signal?: AbortSignal): Promise<ModelConfig | null> {
  try {
    const url = getModelConfigUrl(modelId);
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    return await res.json() as ModelConfig;
  } catch {
    return null;
  }
}

/** 获取默认模型配置（当配置文件不存在时使用） */
export function getDefaultModelConfig(modelId: string): ModelConfig {
  return {
    name: modelId,
    scale: 3,
    position: [0, 0.2, 0],
    camera: {
      position: [4, 2.5, 6],
      fov: 40,
    },
    nodes: {
      // 默认节点名映射 — 由关键词自动匹配自动完成，这里留空让 autoMatchNodes 兜底
    },
  };
}
