/**
 * package.js — 打包为可双击运行的独立 HTML 文件
 *
 * 流程：
 *   1. 执行 vite build 正常构建
 *   2. 将 dist/ 中的 JS、CSS、GLB 全部内联到单个 HTML
 *   3. 修复 file:// 协议兼容性问题
 *   4. 输出 SofaApp.html
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { execSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const OUTPUT = path.join(ROOT, 'SofaApp.html');

// ── Step 1: 正常构建 ──
console.log('🧱 Building...');
const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
execSync(`"${process.execPath}" "${viteBin}" build`, { cwd: ROOT, stdio: 'inherit' });

// ── Step 2: 读取构建产物 ──
const htmlPath = path.join(DIST, 'index.html');
let html = readFileSync(htmlPath, 'utf-8');

// 提取 JS 和 CSS 文件路径
const jsMatch = html.match(/<script[^>]+src="([^"]+\.js)"[^>]*><\/script>/);
const cssMatch = html.match(/<link[^>]+href="([^"]+\.css)"[^>]*>/);

if (!jsMatch) { console.error('❌ No JS asset found in built HTML'); process.exit(1); }

const jsRelPath = jsMatch[1];   // e.g. ./assets/index-xxx.js
const cssRelPath = cssMatch?.[1] ?? null;

// ── Step 3: 内联 JS ──
const jsPath = path.join(DIST, jsRelPath.replace(/^\.\//, ''));
let jsContent = readFileSync(jsPath, 'utf-8');
console.log(`📦 Inlining JS (${(jsContent.length / 1024).toFixed(0)} KB)...`);

// ── Step 4: 内联 CSS ──
let cssContent = '';
if (cssRelPath) {
  const cssPath = path.join(DIST, cssRelPath.replace(/^\.\//, ''));
  cssContent = readFileSync(cssPath, 'utf-8');
  console.log(`📦 Inlining CSS (${(cssContent.length / 1024).toFixed(0)} KB)...`);
}

// ── Step 5: 内联 GLB 模型 ──
const glbPath = path.join(DIST, 'models', 'sofa_recliner.glb');
if (!existsSync(glbPath)) {
  console.error('❌ GLB model not found at', glbPath);
  process.exit(1);
}
const glbBase64 = readFileSync(glbPath).toString('base64');
const glbDataUrl = `data:model/gltf-binary;base64,${glbBase64}`;
console.log(`📦 Inlining GLB (${(glbBase64.length / 1024).toFixed(0)} KB base64)...`);

// ── Step 6: 内联模型配置 ──
const configPath = path.join(DIST, 'models', 'sofa_recliner.config.json');
let configDataUrl = '';
if (existsSync(configPath)) {
  const configContent = readFileSync(configPath, 'utf-8');
  const configBase64 = Buffer.from(configContent, 'utf-8').toString('base64');
  configDataUrl = `data:application/json;base64,${configBase64}`;
}

// ── Step 7: 在 JS 中替换模型路径 ──
// 替换 GLB 模板字面量: `./models/${...}.glb` → "data:..."
jsContent = jsContent.replace(/`\.\/models\/\$\{[^}]+\}\.glb`/g, `"${glbDataUrl}"`);

// 替换 config 模板字面量: `./models/${...}.config.json` → "data:..."
if (configDataUrl) {
  jsContent = jsContent.replace(/`\.\/models\/\$\{[^}]+\}\.config\.json`/g, `"${configDataUrl}"`);
}

// ── Step 7b: 删除（不再需要转义，Step 8 改用 data URL）──

// ── Step 8: 构建独立 HTML ──
// 重要：不直接将 JS 内联到 <script> 标签内容中！
// 因为 JS 里可能包含 </script> 字面量，浏览器 HTML 解析器会提前关闭脚本块。
// 改用 data URL 加载：base64 编码的 JS 通过 src 属性加载，HTML 解析器不会触及内容。
const jsBase64 = Buffer.from(jsContent, 'utf-8').toString('base64');
html = html.replace(
  /<script[^>]+src="[^"]+\.js"[^>]*><\/script>/,
  '<script src="data:text/javascript;base64,' + jsBase64 + '"></script>'
);

// 替换外联 CSS 为内联
if (cssContent) {
  html = html.replace(
    /<link[^>]+href="[^"]+\.css"[^>]*>/,
    '<style>' + cssContent + '</style>'
  );
}

// ── Step 9: 修复 file:// 兼容性 ──
// 9a. 移除 type="module" 和 crossorigin
html = html.replace(/<script type="module" crossorigin>/g, '<script>');
html = html.replace(/<script type="module">/g, '<script>');
html = html.replace(/ type="module" crossorigin/g, '');
html = html.replace(/ crossorigin/g, '');

// 9b. 将 <script> 块从 <head> 移到 <div id="root"> 之后
// 注意: 脚本标签可能是 <script src="...">，需要匹配 <script 开头
const scriptOpenIdx = html.indexOf('<script');
const scriptCloseIdx = html.lastIndexOf('</script>');
const rootDivMarker = '<div id="root"></div>';
const rootDivIdx = html.indexOf(rootDivMarker);

if (scriptOpenIdx !== -1 && scriptCloseIdx !== -1 && rootDivIdx !== -1 && scriptOpenIdx < rootDivIdx) {
  const scriptBlock = html.substring(scriptOpenIdx, scriptCloseIdx + '</script>'.length);
  
  // 从原位置移除
  html = html.substring(0, scriptOpenIdx) + html.substring(scriptOpenIdx + scriptBlock.length);
  
  // 重新计算 root 位置
  const newRootIdx = html.indexOf(rootDivMarker);
  const insertPos = newRootIdx + rootDivMarker.length;
  html = html.substring(0, insertPos) + '\n    ' + scriptBlock + html.substring(insertPos);
}

// ── Step 10: 写入文件 ──
writeFileSync(OUTPUT, html, 'utf-8');
const sizeKB = (html.length / 1024).toFixed(0);
console.log(`\n✅ Done! Generated ${OUTPUT}`);
console.log(`   Size: ${sizeKB} KB`);
console.log(`   Double-click SofaApp.html to open in browser`);
