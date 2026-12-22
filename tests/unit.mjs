#!/usr/bin/env node
// Unit tests for the pure bitmap helpers used by scrolling capture.
// Run directly (node tests/unit.mjs) or via `npm run test:unit`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

/** Builds one synthetic page row. Every row/column combination is unique so
 *  overlap detection cannot match unrelated rows by accident. */
function pageRow(row, width) {
  const out = new Uint8Array(width * 4);
  for (let x = 0; x < width; x++) {
    const o = x * 4;
    out[o] = (row * 37 + x * 17 + 11) % 256;
    out[o + 1] = (row * 73 + x * 5 + 29) % 256;
    out[o + 2] = (row * 19 + x * 29 + 47) % 256;
    out[o + 3] = 255;
  }
  return out;
}

/** Returns a raw BGRA bitmap for page rows [startRow, startRow + height). */
function frame(pageWidth, height, startRow, strideWidth = pageWidth) {
  const buf = Buffer.alloc(strideWidth * height * 4);
  for (let y = 0; y < height; y++) {
    const src = Buffer.from(pageRow(startRow + y, pageWidth));
    src.copy(buf, y * strideWidth * 4, 0, Math.min(src.length, strideWidth * 4));
  }
  return buf;
}

function rowEquals(bitmap, width, rowIndex, expectedRow, pageWidth) {
  const expected = Buffer.from(pageRow(expectedRow, pageWidth));
  const actual = bitmap.subarray(rowIndex * width * 4, (rowIndex + 1) * width * 4);
  return actual.equals(expected.subarray(0, width * 4));
}

export async function runUnitTests() {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'snapshelf-unit-'));
  const bundle = path.join(workDir, 'imageUtils.cjs');
  await build({
    entryPoints: [path.join(root, 'src/main/imageUtils.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: bundle,
    logLevel: 'silent',
    plugins: [
      {
        name: 'stub-electron',
        setup(pluginBuild) {
          pluginBuild.onResolve({ filter: /^electron$/ }, () => ({
            path: 'electron',
            namespace: 'electron-stub',
          }));
          pluginBuild.onLoad({ filter: /.*/, namespace: 'electron-stub' }, () => ({
            contents: 'export const nativeImage = undefined; export default {};',
            loader: 'js',
          }));
        },
      },
    ],
  });
  const require = createRequire(import.meta.url);
  const { findVerticalOverlap, stitchVertical } = require(bundle);
  const results = [];
  const test = (name, fn) => {
    fn();
    results.push(name);
    console.log(`  ✓ ${name}`);
  };

  const W = 48;

  test('detects a 60px overlap and stitches new rows below it', () => {
    const prev = frame(W, 100, 0);
    const next = frame(W, 100, 40);
    const { overlap, confidence } = findVerticalOverlap(prev, 100, next, 100, W);
    assert.equal(overlap, 60);
    assert.ok(confidence <= 1.6, `expected a confident match, got ${confidence}`);
    const out = stitchVertical(prev, 100, next, 100, W, 5000);
    assert.equal(out.overlap, 60);
    assert.equal(out.duplicate, false);
    assert.equal(out.height, 140);
    assert.equal(out.bitmap.length, W * 140 * 4);
    for (let y = 0; y < 140; y++) {
      assert.ok(rowEquals(out.bitmap, W, y, y, W), `row ${y} should match page row ${y}`);
    }
  });

  test('detects a 30px overlap (near the minimum) and keeps 70 new rows', () => {
    const prev = frame(W, 100, 0);
    const next = frame(W, 100, 70);
    const out = stitchVertical(prev, 100, next, 100, W, 5000);
    assert.equal(out.overlap, 30);
    assert.equal(out.duplicate, false);
    assert.equal(out.height, 170);
    for (let y = 0; y < 170; y++) {
      assert.ok(rowEquals(out.bitmap, W, y, y, W), `row ${y} should match page row ${y}`);
    }
  });

  test('identical frames are reported as a duplicate without growing', () => {
    const prev = frame(W, 100, 0);
    const next = frame(W, 100, 0);
    const out = stitchVertical(prev, 100, next, 100, W, 5000);
    assert.equal(out.duplicate, true);
    assert.equal(out.height, 100);
    assert.equal(out.overlap, 100);
    assert.ok(out.bitmap === prev, 'duplicate should return the previous bitmap untouched');
  });

  test('a frame with fewer than 10 new rows is treated as a duplicate', () => {
    const prev = frame(W, 100, 0);
    const next = frame(W, 100, 5);
    const out = stitchVertical(prev, 100, next, 100, W, 5000);
    assert.equal(out.duplicate, true);
    assert.equal(out.height, 100);
    assert.equal(out.overlap, 95);
  });

  test('unrelated frames are appended with no overlap', () => {
    const prev = frame(W, 100, 0);
    const next = frame(W, 100, 500);
    const { overlap, confidence } = findVerticalOverlap(prev, 100, next, 100, W);
    assert.equal(overlap, 0);
    assert.ok(confidence > 10, `expected low confidence, got ${confidence}`);
    const out = stitchVertical(prev, 100, next, 100, W, 5000);
    assert.equal(out.overlap, 0);
    assert.equal(out.duplicate, false);
    assert.equal(out.height, 200);
    // First frame intact, second frame appended directly after it.
    assert.ok(out.bitmap.subarray(0, 100 * W * 4).equals(prev));
    assert.ok(out.bitmap.subarray(100 * W * 4).equals(next));
  });

  test('refuses to grow past the maximum stitched height', () => {
    const prev = frame(W, 100, 0);
    const next = frame(W, 100, 500);
    assert.throws(() => stitchVertical(prev, 100, next, 100, W, 150), /too tall/i);
    // A normal overlapping stitch that stays under the limit still works.
    const overlapOut = stitchVertical(prev, 100, frame(W, 100, 40), 100, W, 150);
    assert.equal(overlapOut.height, 140);
  });

  test('works with frames of different heights and ignores an opaque alpha channel', () => {
    const prev = frame(W, 120, 0);
    const next = frame(W, 80, 60);
    const out = stitchVertical(prev, 120, next, 80, W, 5000);
    assert.equal(out.overlap, 60);
    assert.equal(out.height, 140);
    assert.equal(out.duplicate, false);
    for (let y = 0; y < 140; y++) {
      assert.ok(rowEquals(out.bitmap, W, y, y, W), `row ${y} should match page row ${y}`);
    }
  });

  fs.rmSync(workDir, { recursive: true, force: true });
  return results;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runUnitTests()
    .then((results) => {
      console.log(`\nUnit tests passed (${results.length}).`);
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
