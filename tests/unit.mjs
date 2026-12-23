#!/usr/bin/env node
// Unit tests for the pure bitmap helpers used by scrolling capture and the
// auto-start builders used on Linux and Windows.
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
  const require = createRequire(import.meta.url);
  const electronStub = {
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
  };
  async function bundleModule(entry, outfile) {
    const target = path.join(workDir, outfile);
    await build({
      entryPoints: [path.join(root, entry)],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile: target,
      logLevel: 'silent',
      plugins: [electronStub],
    });
    return require(target);
  }
  const { findVerticalOverlap, stitchVertical } = await bundleModule(
    'src/main/imageUtils.ts',
    'imageUtils.cjs',
  );
  const autoStart = await bundleModule('src/main/autoStart.ts', 'autoStart.cjs');
  const updateCheck = await bundleModule('src/main/updateCheck.ts', 'updateCheck.cjs');
  const updateInstall = await bundleModule('src/main/updateInstall.ts', 'updateInstall.cjs');
  const results = [];
  const test = (name, fn) => {
    fn();
    results.push(name);
    console.log(`  ✓ ${name}`);
  };
  const asyncTest = async (name, fn) => {
    await fn();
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

  // -------------------------------------------------------------------------
  // Auto-start (Linux XDG desktop entry + Windows login item)
  // -------------------------------------------------------------------------
  const linuxEnv = {
    platform: 'linux',
    homeDir: path.join(workDir, 'home-ada'),
    isPackaged: true,
    execPath: '/opt/SnapShelf/snapshelf',
    appPath: '/opt/SnapShelf/resources/app.asar',
    appName: 'SnapShelf',
    iconPath: '/opt/SnapShelf/resources/app.asar/dist-electron/assets/icon-256.png',
  };
  const windowsEnv = {
    platform: 'win32',
    homeDir: 'C:\\Users\\Ada',
    isPackaged: true,
    execPath: 'C:\\Users\\Ada\\AppData\\Local\\Programs\\SnapShelf\\SnapShelf.exe',
    appPath: 'C:\\Users\\Ada\\AppData\\Local\\Programs\\SnapShelf\\resources\\app.asar',
    appName: 'SnapShelf',
    iconPath: 'C:\\Users\\Ada\\AppData\\Local\\Programs\\SnapShelf\\resources\\app.asar\\dist-electron\\assets\\icon-256.png',
  };

  test('Linux desktop entry launches the installed executable hidden', () => {
    const entry = autoStart.buildLinuxDesktopEntry(linuxEnv);
    assert.match(entry, /^\[Desktop Entry\]/);
    assert.ok(entry.includes('Type=Application'));
    assert.ok(entry.includes('Name=SnapShelf'));
    assert.ok(entry.includes('Exec="/opt/SnapShelf/snapshelf" "--hidden"'));
    assert.ok(entry.includes(`Icon=${linuxEnv.iconPath}`));
    assert.ok(entry.includes('X-GNOME-Autostart-enabled=true'));
  });

  test('Linux desktop entry launches the AppImage path, quoting spaces', () => {
    const entry = autoStart.buildLinuxDesktopEntry({
      ...linuxEnv,
      appImagePath: '/home/ada/Apps/SnapShelf 1.0.1.AppImage',
    });
    assert.ok(entry.includes('Exec="/home/ada/Apps/SnapShelf 1.0.1.AppImage" "--hidden"'));
    assert.ok(!entry.includes('/opt/SnapShelf/snapshelf'));
  });

  test('Linux desktop entry launches Electron plus app path in development', () => {
    const entry = autoStart.buildLinuxDesktopEntry({
      ...linuxEnv,
      isPackaged: false,
      execPath: '/usr/lib/electron/electron',
      appPath: '/home/ada/SnapShelf',
    });
    assert.ok(entry.includes('Exec="/usr/lib/electron/electron" "/home/ada/SnapShelf" "--hidden"'));
  });

  test('Windows login item uses the installed exe with --hidden', () => {
    const item = autoStart.buildWindowsLoginItem(windowsEnv);
    assert.equal(item.path, windowsEnv.execPath);
    assert.deepEqual(item.args, ['--hidden']);
  });

  test('Windows portable login item uses PORTABLE_EXECUTABLE_FILE', () => {
    const portablePath = 'D:\\Apps\\SnapShelf-1.0.1-portable.exe';
    const item = autoStart.buildWindowsLoginItem({
      ...windowsEnv,
      execPath: 'C:\\Users\\Ada\\AppData\\Local\\Temp\\snapshelf\\SnapShelf.exe',
      portableExecutableFile: portablePath,
    });
    assert.equal(item.path, portablePath);
    assert.deepEqual(item.args, ['--hidden']);
  });

  test('Windows login item passes the app path in development', () => {
    const item = autoStart.buildWindowsLoginItem({
      ...windowsEnv,
      isPackaged: false,
      execPath: 'C:\\dev\\SnapShelf\\node_modules\\electron\\dist\\electron.exe',
      appPath: 'C:\\dev\\SnapShelf',
    });
    assert.equal(item.path, 'C:\\dev\\SnapShelf\\node_modules\\electron\\dist\\electron.exe');
    assert.deepEqual(item.args, ['C:\\dev\\SnapShelf', '--hidden']);
  });

  test('applying Linux auto-start writes the desktop file and disabling removes it', () => {
    const home = fs.mkdtempSync(path.join(workDir, 'autostart-home-'));
    const env = { ...linuxEnv, homeDir: home };
    const calls = [];
    const enable = autoStart.applyAutoStart(true, env, (settings) => calls.push(settings));
    assert.equal(enable.ok, true);
    const file = autoStart.linuxAutostartFile(home);
    assert.equal(file, path.join(home, '.config', 'autostart', 'snapshelf.desktop'));
    assert.ok(fs.existsSync(file));
    assert.ok(fs.readFileSync(file, 'utf8').includes('Exec="/opt/SnapShelf/snapshelf" "--hidden"'));
    assert.equal(calls.length, 0, 'Linux must not call the login item API');

    const disable = autoStart.applyAutoStart(false, env, (settings) => calls.push(settings));
    assert.equal(disable.ok, true);
    assert.equal(fs.existsSync(file), false);
  });

  test('applying Windows auto-start registers and removes the login item', () => {
    const calls = [];
    const enable = autoStart.applyAutoStart(true, windowsEnv, (settings) => calls.push(settings));
    assert.equal(enable.ok, true);
    assert.deepEqual(calls[0], {
      openAtLogin: true,
      path: windowsEnv.execPath,
      args: ['--hidden'],
    });
    autoStart.applyAutoStart(false, windowsEnv, (settings) => calls.push(settings));
    assert.deepEqual(calls[1], {
      openAtLogin: false,
      path: windowsEnv.execPath,
      args: ['--hidden'],
    });
  });

  test('auto-start failures are returned instead of thrown', () => {
    const blocker = path.join(workDir, 'not-a-directory');
    fs.writeFileSync(blocker, 'x');
    const result = autoStart.applyAutoStart(
      true,
      { ...linuxEnv, homeDir: blocker },
      () => {},
    );
    assert.equal(result.ok, false);
    assert.match(result.error, /ENOTDIR|not a directory/i);
  });

  // -------------------------------------------------------------------------
  // Update checks (version comparison, release parsing, GitHub fetch)
  // -------------------------------------------------------------------------
  test('version comparison understands semver, v prefixes and prereleases', () => {
    assert.equal(updateCheck.compareVersions('1.0.3', '1.0.2'), 1);
    assert.equal(updateCheck.compareVersions('1.10.0', '1.9.9'), 1);
    assert.equal(updateCheck.compareVersions('v2.0.0', '2.0.0'), 0);
    assert.equal(updateCheck.compareVersions('1.0.0', '1.0.1'), -1);
    assert.equal(updateCheck.compareVersions('1.0.0-beta.1', '1.0.0'), -1);
    assert.equal(updateCheck.compareVersions('1.0.0-beta.2', '1.0.0-beta.1'), 1);
    assert.equal(updateCheck.compareVersions('1.0', '1.0.0'), 0);
    assert.equal(updateCheck.compareVersions('not-a-version', '1.0.0'), 0);
  });

  test('update status marks a newer release as available', () => {
    const status = updateCheck.buildUpdateStatus(
      {
        tag_name: 'v2.4.0',
        name: 'SnapShelf 2.4.0',
        html_url: 'https://github.com/viethungchu/SnapShelf/releases/tag/v2.4.0',
        published_at: '2026-12-23T12:00:00Z',
      },
      '1.0.3',
      new Date('2026-12-23T12:05:00Z'),
    );
    assert.equal(status.latestVersion, '2.4.0');
    assert.equal(status.releaseName, 'SnapShelf 2.4.0');
    assert.equal(status.updateAvailable, true);
    assert.equal(status.error, undefined);
    assert.equal(status.releaseUrl, 'https://github.com/viethungchu/SnapShelf/releases/tag/v2.4.0');
    assert.equal(status.checkedAt, '2026-12-23T12:05:00.000Z');
  });

  test('update status treats the current or older release as up to date', () => {
    const current = updateCheck.buildUpdateStatus({ tag_name: 'v1.0.3' }, '1.0.3');
    assert.equal(current.updateAvailable, false);
    assert.equal(current.latestVersion, '1.0.3');
    const older = updateCheck.buildUpdateStatus({ tag_name: 'v1.0.2' }, '1.0.3');
    assert.equal(older.updateAvailable, false);
  });

  test('update status rejects an invalid tag and non-repository release links', () => {
    const invalid = updateCheck.buildUpdateStatus({ tag_name: 'nightly' }, '1.0.3');
    assert.equal(invalid.updateAvailable, false);
    assert.match(invalid.error, /unrecognised version/i);
    const foreign = updateCheck.buildUpdateStatus(
      { tag_name: 'v2.0.0', html_url: 'https://evil.example/releases/tag/v2.0.0' },
      '1.0.3',
    );
    assert.equal(foreign.releaseUrl, updateCheck.RELEASES_PAGE_URL);
    assert.equal(updateCheck.isAllowedReleaseUrl('https://github.com/viethungchu/SnapShelf/releases'), true);
    assert.equal(
      updateCheck.isAllowedReleaseUrl('https://github.com/viethungchu/SnapShelf/releases/tag/v1.0.4'),
      true,
    );
    assert.equal(updateCheck.isAllowedReleaseUrl('https://github.com/other/SnapShelf/releases'), false);
    assert.equal(updateCheck.isAllowedReleaseUrl('javascript:alert(1)'), false);
  });

  test('release asset selection matches the running build type', () => {
    const assets = [
      {
        name: 'SnapShelf-2.4.0-x86_64.AppImage',
        browser_download_url:
          'https://github.com/viethungchu/SnapShelf/releases/download/v2.4.0/SnapShelf-2.4.0-x86_64.AppImage',
        size: 101,
      },
      {
        name: 'SnapShelf-2.4.0-amd64.deb',
        browser_download_url:
          'https://github.com/viethungchu/SnapShelf/releases/download/v2.4.0/SnapShelf-2.4.0-amd64.deb',
        size: 102,
      },
      {
        name: 'SnapShelf-Setup-2.4.0.exe',
        browser_download_url:
          'https://github.com/viethungchu/SnapShelf/releases/download/v2.4.0/SnapShelf-Setup-2.4.0.exe',
        size: 103,
      },
      {
        name: 'SnapShelf-2.4.0-portable.exe',
        browser_download_url:
          'https://github.com/viethungchu/SnapShelf/releases/download/v2.4.0/SnapShelf-2.4.0-portable.exe',
        size: 104,
      },
    ];
    const payload = { tag_name: 'v2.4.0', assets };
    for (const [kind, expectedName, expectedSize] of [
      ['appimage', 'SnapShelf-2.4.0-x86_64.AppImage', 101],
      ['deb', 'SnapShelf-2.4.0-amd64.deb', 102],
      ['nsis', 'SnapShelf-Setup-2.4.0.exe', 103],
      ['portable', 'SnapShelf-2.4.0-portable.exe', 104],
    ]) {
      const status = updateCheck.buildUpdateStatus(payload, '1.0.3', new Date(), kind);
      assert.equal(status.packageKind, kind);
      assert.equal(status.downloadName, expectedName);
      assert.equal(status.downloadSize, expectedSize);
      assert.equal(
        status.downloadUrl,
        `https://github.com/viethungchu/SnapShelf/releases/download/v2.4.0/${expectedName}`,
      );
    }
    for (const kind of ['dev', 'unknown']) {
      const status = updateCheck.buildUpdateStatus(payload, '1.0.3', new Date(), kind);
      assert.equal(status.downloadUrl, null);
    }
    const rejected = updateCheck.buildUpdateStatus(
      {
        tag_name: 'v2.4.0',
        assets: [
          {
            name: 'SnapShelf-Setup-2.4.0.exe',
            browser_download_url: 'https://evil.example/SnapShelf-Setup-2.4.0.exe',
          },
        ],
      },
      '1.0.3',
      new Date(),
      'nsis',
    );
    assert.equal(rejected.downloadUrl, null);
    assert.equal(
      updateCheck.isAllowedDownloadUrl(
        'https://github.com/viethungchu/SnapShelf/releases/download/v2.4.0/SnapShelf-Setup-2.4.0.exe',
      ),
      true,
    );
    assert.equal(updateCheck.isAllowedDownloadUrl('https://github.com/other/repo/releases/download/x'), false);
  });

  test('update asset filenames must be plain file names', () => {
    assert.equal(updateInstall.safeUpdateFilename('SnapShelf-2.4.0-amd64.deb'), 'SnapShelf-2.4.0-amd64.deb');
    for (const bad of ['', '..', '../evil.exe', 'nested/file.exe', 'bad:name.exe', 'a\\b.exe']) {
      assert.throws(() => updateInstall.safeUpdateFilename(bad), /unsafe|no file name/i);
    }
  });

  await asyncTest('downloads a release asset with progress and verifies its size', async () => {
    const dir = fs.mkdtempSync(path.join(workDir, 'download-'));
    const part = path.join(dir, 'SnapShelf-Setup-2.4.0.exe.part');
    const progress = [];
    const seen = [];
    const payload = Buffer.from('hello world');
    const response = {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-length': String(payload.length) }),
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(payload.subarray(0, 5)));
          controller.enqueue(new Uint8Array(payload.subarray(5)));
          controller.close();
        },
      }),
    };
    const result = await updateInstall.downloadUpdateFile({
      url: 'https://github.com/viethungchu/SnapShelf/releases/download/v2.4.0/SnapShelf-Setup-2.4.0.exe',
      destinationPartPath: part,
      expectedSize: payload.length,
      userAgent: 'SnapShelf/1.0.3',
      fetchImpl: async (url, init) => {
        seen.push({ url, init });
        return response;
      },
      onProgress: (value) => progress.push(value),
    });
    assert.equal(result.bytes, payload.length);
    assert.equal(fs.readFileSync(part, 'utf8'), 'hello world');
    assert.equal(progress[progress.length - 1].percent, 100);
    assert.match(seen[0].init.headers['User-Agent'], /SnapShelf\/1\.0\.3/);
  });

  await asyncTest('download failures remove the partial file', async () => {
    const dir = fs.mkdtempSync(path.join(workDir, 'download-fail-'));
    const part = path.join(dir, 'SnapShelf-Setup-2.4.0.exe.part');
    const shortBody = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(Buffer.from('short')));
        controller.close();
      },
    });
    await assert.rejects(
      updateInstall.downloadUpdateFile({
        url: 'https://github.com/viethungchu/SnapShelf/releases/download/v2.4.0/SnapShelf-Setup-2.4.0.exe',
        destinationPartPath: part,
        expectedSize: 100,
        userAgent: 'SnapShelf/1.0.3',
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          headers: new Headers({ 'content-length': '100' }),
          body: shortBody,
        }),
      }),
      /incomplete/i,
    );
    assert.equal(fs.existsSync(part), false);
    await assert.rejects(
      updateInstall.downloadUpdateFile({
        url: 'https://github.com/viethungchu/SnapShelf/releases/download/v2.4.0/SnapShelf-Setup-2.4.0.exe',
        destinationPartPath: part,
        userAgent: 'SnapShelf/1.0.3',
        fetchImpl: async () => new Response('nope', { status: 500 }),
      }),
      /HTTP 500/,
    );
    assert.equal(fs.existsSync(part), false);
  });

  await asyncTest('update check parses a successful GitHub release response', async () => {
    const seen = [];
    const status = await updateCheck.fetchUpdateStatus('1.0.3', {
      fetchImpl: async (url, init) => {
        seen.push({ url, headers: init.headers });
        return new Response(
          JSON.stringify({
            tag_name: 'v3.1.0',
            name: 'SnapShelf v3.1.0',
            html_url: 'https://github.com/viethungchu/SnapShelf/releases/tag/v3.1.0',
            published_at: '2026-12-24T00:00:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    assert.equal(status.updateAvailable, true);
    assert.equal(status.latestVersion, '3.1.0');
    assert.equal(seen[0].url, updateCheck.LATEST_RELEASE_API_URL);
    assert.match(seen[0].headers['User-Agent'], /SnapShelf\/1\.0\.3/);
  });

  await asyncTest('update check returns friendly errors for HTTP failures and timeouts', async () => {
    const notFound = await updateCheck.fetchUpdateStatus('1.0.3', {
      fetchImpl: async () => new Response('{}', { status: 404 }),
    });
    assert.equal(notFound.updateAvailable, false);
    assert.match(notFound.error, /No published release/i);

    const rateLimited = await updateCheck.fetchUpdateStatus('1.0.3', {
      fetchImpl: async () => new Response('{}', { status: 403 }),
    });
    assert.match(rateLimited.error, /HTTP 403/);

    const offline = await updateCheck.fetchUpdateStatus('1.0.3', {
      fetchImpl: async () => {
        throw new TypeError('fetch failed');
      },
    });
    assert.match(offline.error, /Could not reach GitHub Releases/i);

    const timedOut = await updateCheck.fetchUpdateStatus('1.0.3', {
      timeoutMs: 10,
      fetchImpl: (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          });
        }),
    });
    assert.match(timedOut.error, /timed out/i);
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
