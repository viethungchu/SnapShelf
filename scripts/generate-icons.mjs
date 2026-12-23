import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const root = process.cwd();
const buildDir = path.join(root, 'build');
const svg = fs.readFileSync(path.join(buildDir, 'icon.svg'));
const sizes = [16, 24, 32, 48, 64, 128, 256, 512, 1024];

fs.mkdirSync(path.join(buildDir, 'icons'), { recursive: true });
for (const size of sizes) {
  const out = path.join(buildDir, 'icons', `${size}x${size}.png`);
  await sharp(svg, { density: Math.max(72, Math.ceil((size / 1024) * 96 * 4)) })
    .resize(size, size)
    .png()
    .toFile(out);
}
await sharp(svg, { density: 192 }).resize(1024, 1024).png().toFile(path.join(buildDir, 'icon.png'));

const icoBuffers = [];
for (const size of [16, 24, 32, 48, 64, 128, 256]) {
  icoBuffers.push(await sharp(svg, { density: 192 }).resize(size, size).png().toBuffer());
}
const ico = await pngToIco(icoBuffers);
fs.writeFileSync(path.join(buildDir, 'icon.ico'), ico);

// Tray icons live in build/ (tracked in git) and are copied into
// dist-electron/assets by scripts/build-electron.mjs on every build.
await sharp(svg, { density: 192 }).resize(32, 32).png().toFile(path.join(buildDir, 'tray.png'));
await sharp(svg, { density: 192 }).resize(64, 64).png().toFile(path.join(buildDir, 'tray@2x.png'));
console.log('Icons generated in build/');
