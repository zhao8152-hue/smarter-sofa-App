// Produce separate, self-contained user and engineering HTML files.
// Vite builds both entry points in memory and leaves the public web build alone.
import { build } from 'vite';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const release = path.join(root, 'release');
mkdirSync(release, { recursive: true });
const write = (name, html) => {
  writeFileSync(path.join(release, name), html);
  console.log(name, Math.round(Buffer.byteLength(html) / 1024) + ' KiB');
};
const asset = (file, mime = 'image/webp') =>
  'data:' + mime + ';base64,' + readFileSync(path.join(root, 'public', file)).toString('base64');

async function bundle(entry) {
  const result = await build({
    root,
    build: {
      write: false,
      cssCodeSplit: false,
      rollupOptions: { input: path.join(root, entry), output: { inlineDynamicImports: true } },
    },
  });
  const files = result.output;
  const chunks = files.filter((f) => f.type === 'chunk');
  if (chunks.length !== 1) throw Error('Unexpected code splitting for ' + entry);
  let code = chunks[0].code;
  const css = files.find((f) => f.fileName.endsWith('.css')).source;
  let html = files.find((f) => f.fileName === entry).source;
  const tool = entry === 'studio.html';
  if (
    !tool &&
    Object.keys(chunks[0].modules).some((id) => /\/src\/(studio\/|components\/Studio\.tsx)/.test(id))
  )
    throw Error('Editor leaked into the client');
  if (tool) {
    html = html.replace(
      '</head>',
      () =>
        '<meta name="meshoptimizer" content="MIT"><!--\n' +
        readFileSync(path.join(root, 'node_modules/meshoptimizer/LICENSE.md'), 'utf8') +
        '\n--></head>',
    );
    if (!code.includes('./models/sofa_recliner.glb')) throw Error('Missing editor sample');
    code = code.replaceAll(
      './models/sofa_recliner.glb',
      asset('models/sofa_recliner.glb', 'model/gltf-binary'),
    );
  }
  for (const name of ['airflow', 'warmth', 'pressure', 'voice']) {
    const file = 'effects/' + name + '.webp';
    if (!code.includes('./' + file)) {
      if (tool && name === 'voice') continue;
      throw Error('Missing sequence ' + name);
    }
    code = code.replaceAll('./' + file, asset(file));
  }
  if (code.includes('./room.webp'))
    code =
      'const sofaRoom="' +
      asset('room.webp') +
      '";\n' +
      code
        .replace(/["']url\(\.\/room\.webp\)["']/g, '("url("+sofaRoom+")")')
        .replace(/["']\.\/room\.webp["']/g, 'sofaRoom');
  if (code.includes('./lounge.webp'))
    code =
      'const sofaPhoto="' +
      asset('lounge.webp') +
      '";\n' +
      code.replace(/["']\.\/lounge\.webp["']/g, 'sofaPhoto');
  if (/\.\/(room\.webp|lounge\.webp|effects\/|models\/)/.test(code))
    throw Error('Unresolved asset in ' + entry);
  if (!tool && /模型适配|sofa-models|studio-duo|导入 GLB|st-library/.test(code + css))
    throw Error('Editor controls in user HTML');
  html = html
    .replace(/<script[^>]+src="[^"]+\.js"[^>]*><\/script>/g, '')
    .replace(/<link[^>]+href="[^"]+\.css"[^>]*>/, () => '<style>' + css + '</style>');
  const js =
    '<script type="module" src="data:text/javascript;base64,' +
    Buffer.from(code).toString('base64') +
    '"></script>';
  return html.replace('</body>', () => js + '</body>');
}

const client = await bundle('index.html');
const editor = await bundle('studio.html');
const template =
  '<script id="client-template" type="application/json">' +
  JSON.stringify(client).replaceAll('<', '\\u003c') +
  '</script>';
write('SofaApp.html', client);
write('SofaApp-手机视图.html', client.replace('<html ', '<html data-view="phone" '));
write(
  'SofaApp-舒适动效预览.html',
  client.replace('<html ', '<html data-view="phone" data-preview="comfort" '),
);
write(
  'SofaStudio.html',
  editor.replace('<body>', () => '<body>' + template),
);
