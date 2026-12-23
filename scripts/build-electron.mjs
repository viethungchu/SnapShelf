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
const bundledAssets = [
  ['tray.png', path.join('build', 'tray.png')],
  ['tray@2x.png', path.join('build', 'tray@2x.png')],
  ['icon-256.png', path.join('build', 'icons', '256x256.png')],
];
for (const [file, relativeSource] of bundledAssets) {
  const src = path.join(root, relativeSource);
  if (!fs.existsSync(src)) {
    throw new Error(
      `Missing required app asset ${relativeSource}. Run "npm run icons" and make sure the generated build assets are committed.`,
    );
  }
  fs.copyFileSync(src, path.join(assets, file));
}
