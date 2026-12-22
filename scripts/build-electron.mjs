import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outdir = path.join(root, 'dist-electron');
fs.mkdirSync(outdir, { recursive: true });

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  sourcemap: false,
  minify: false,
  logLevel: 'info',
};

await build({
  ...common,
  entryPoints: [path.join(root, 'src/main/main.ts')],
  outfile: path.join(outdir, 'main.js'),
});

await build({
  ...common,
  entryPoints: [path.join(root, 'src/preload.ts')],
  outfile: path.join(outdir, 'preload.js'),
});

const assets = path.join(outdir, 'assets');
fs.mkdirSync(assets, { recursive: true });
for (const file of ['tray.png', 'tray@2x.png', 'icon-256.png']) {
  const src = path.join(root, 'build', file === 'icon-256.png' ? 'icons/256x256.png' : file);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(assets, file));
}
