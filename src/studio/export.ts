import type { ModelConfig } from '../types';
import { profile } from './binding';
import { sampleUrl } from './catalog';

function readAsset(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

export async function clientFile(items: ModelConfig[]) {
  const template = document.getElementById('client-template');
  const html: string = template
    ? JSON.parse(template.textContent)
    : await fetch('./release/SofaApp.html').then((r) => r.text());
  const root = '<div id="root"></div>';
  if (
    !html.includes(root) ||
    !html.includes('data:text/javascript;base64,') ||
    html.includes('client-template')
  )
    throw Error('请先运行 npm run package 生成用户版模板');
  if (!items.length) throw Error('请至少选择一个型号');
  const products: ModelConfig[] = [];
  for (const item of items) {
    if (item.engine === 'native') {
      products.push(item);
      continue;
    }
    const file = item.bytes ?? (await fetch(sampleUrl).then((r) => r.blob()));
    const asset = await readAsset(file);
    products.push({ ...profile(item), id: item.id, asset, matchCushions: !item.bytes });
  }
  // Model names and node identifiers are untrusted text, never HTML or replacement patterns.
  const json = JSON.stringify(products).replaceAll('<', '\\u003c');
  const embedded = '<script type="application/json" id="sofa-products">' + json + '</script>';
  return new Blob([html.replace(root, () => embedded + root)], { type: 'text/html;charset=utf-8' });
}
