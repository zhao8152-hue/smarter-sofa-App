import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/legDrive.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
const markup = readFileSync(new URL('./trajectory.html', import.meta.url), 'utf8').replace(
  '/* KINEMATICS */',
  () => outputText,
);
const release = new URL('../release/', import.meta.url);
mkdirSync(release, { recursive: true });
writeFileSync(new URL('腿托推杆轨迹.html', release), markup);
