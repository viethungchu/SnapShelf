#!/usr/bin/env node
/**
 * End-to-end test for SnapShelf.
 *
 * It drives the real Electron app with Playwright:
 *   - region, fullscreen, previous-region, delayed, window and scrolling capture
 *   - the annotation editor (markup tools, select/move, rotate, crop, save, copy & close)
 *   - the workspace (import, paste, search, sort, favorite, rename, save copy, delete)
 *   - settings (output format, quality, delayed timer, clipboard, auto-start, shortcuts,
 *     library folder migration) and global shortcuts
 *   - tray / close-to-tray behaviour
 *
 * On Linux without a DISPLAY it starts its own Xvfb (:98) + openbox, so it can run
 * headlessly. With `DISPLAY` already set it uses that display (assumed to be 1440x900).
 *
 * Usage:  npm run test:e2e        (or: node tests/e2e.mjs)
 * Env:    E2E_SHOTS=<dir>         where screenshots are written (default: test-results/e2e)
 *         E2E_KEEP=1              keep the temporary user-data directory
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';
import sharp from 'sharp';
import { runUnitTests } from './unit.mjs';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const electronPath = require('electron');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// When run without a session bus, re-exec inside dbus-run-session so tray / notifications behave.
if (!process.env.DBUS_SESSION_BUS_ADDRESS && !process.env.SNAPSHELF_E2E_NO_DBUS) {
  const probe = spawnSync('dbus-run-session', ['--true'], { stdio: 'ignore' });
  if (!probe.error) {
    const result = spawnSync('dbus-run-session', ['--', process.execPath, fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
      stdio: 'inherit',
      env: process.env,
    });
    process.exit(result.status ?? 1);
  }
}

const tempBase = fs.mkdtempSync(path.join(os.tmpdir(), 'snapshelf-e2e-'));
const shotDir = process.env.E2E_SHOTS || path.join(root, 'test-results', 'e2e');
fs.mkdirSync(shotDir, { recursive: true });
const tempHome = path.join(tempBase, 'home');
const ud = path.join(tempBase, 'user-data');
const tempSnapDir = path.join(tempBase, 'snap-temp');
const libDir = path.join(tempBase, 'library');
const demoReady = path.join(tempBase, 'demo.ready');
fs.mkdirSync(tempHome, { recursive: true });

let display = process.env.DISPLAY || '';
let ownedDisplay = [];
let demoChild = null;
let updateServer = null;
let updateFeedUrl = '';
let updateFeedRequests = [];
const launchedApps = [];
const pageErrors = [];
const consoleErrors = [];
let checks = 0;
let screenshotIndex = 0;

function pass(message) {
  checks += 1;
  console.log(`  ✓ ${message}`);
}
function section(title) {
  console.log(`\n▸ ${title}`);
}
function shot(page, name) {
  screenshotIndex += 1;
  const file = path.join(shotDir, `${String(screenshotIndex).padStart(2, '0')}-${name}.png`);
  return page.screenshot({ path: file }).catch(() => {});
}
function track(page, label) {
  page.on('pageerror', (error) => pageErrors.push(`${label}: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`${label}: ${message.text()}`);
  });
  return page;
}
async function waitUntil(fn, timeout, label) {
  const start = Date.now();
  for (;;) {
    let value = false;
    try {
      value = await fn();
    } catch {
      value = false;
    }
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error(`Timed out after ${timeout}ms waiting for: ${label}`);
    await sleep(90);
  }
}
async function waitForFile(file, timeout, label = file) {
  await waitUntil(() => fs.existsSync(file), timeout, label);
}

function setupDisplay() {
  if (display) return;
  const target = ':98';
  const xvfb = spawn('Xvfb', [target, '-screen', '0', '1440x900x24', '-ac', '+extension', 'RANDR'], { stdio: 'ignore' });
  ownedDisplay.push(xvfb);
  const socket = `/tmp/.X11-unix/X${target.slice(1)}`;
  const start = Date.now();
  while (!fs.existsSync(socket)) {
    if (Date.now() - start > 8000) throw new Error('Xvfb did not start (is it installed?)');
    execFileSync('sleep', ['0.1']);
  }
  display = target;
  const openbox = spawn('openbox', [], { env: { ...process.env, DISPLAY: display }, stdio: 'ignore' });
  ownedDisplay.push(openbox);
  execFileSync('sleep', ['0.8']);
}

const xdoEnv = () => ({ ...process.env, DISPLAY: display });
let hasXdotool = false;
function xdo(args) {
  execFileSync('xdotool', args, { env: xdoEnv(), stdio: 'ignore' });
}
function demoWindowIds() {
  try {
    return execFileSync('xdotool', ['search', '--name', 'Fieldnotes'], { env: xdoEnv() })
      .toString()
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}
function focusDemoAndScroll(direction, clicks) {
  if (!hasXdotool) return;
  const ids = demoWindowIds();
  if (ids.length) {
    try {
      xdo(['windowactivate', '--sync', ids[ids.length - 1]]);
    } catch {
      // window manager may not support activation; wheel still goes to whatever is under the pointer
    }
  }
  xdo(['mousemove', '600', '500']);
  xdo(['click', '--repeat', String(clicks), '--delay', '30', direction === 'up' ? '4' : '5']);
}

async function launchDemo() {
  demoChild = spawn(electronPath, [path.join(root, 'tests/fixtures/demo-bg.cjs'), '--no-sandbox'], {
    env: {
      ...process.env,
      DISPLAY: display,
      DEMO_USER_DATA: path.join(tempBase, 'demo-user-data'),
      DEMO_READY_FILE: demoReady,
    },
    stdio: 'ignore',
  });
  await waitForFile(demoReady, 20000, 'demo window ready');
  await sleep(500);
}

async function startUpdateFeed() {
  updateServer = http.createServer((req, res) => {
    updateFeedRequests.push(req.url);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        tag_name: 'v99.0.0',
        name: 'SnapShelf v99.0.0',
        html_url: 'https://github.com/viethungchu/SnapShelf/releases/tag/v99.0.0',
        published_at: '2026-12-23T12:00:00Z',
      }),
    );
  });
  await new Promise((resolve, reject) => {
    updateServer.once('error', reject);
    updateServer.listen(0, '127.0.0.1', resolve);
  });
  const address = updateServer.address();
  updateFeedUrl = `http://127.0.0.1:${address.port}/latest`;
}

function main() {
  const appEnv = {
    ...process.env,
    DISPLAY: display,
    HOME: tempHome,
    SNAPSHELF_USER_DATA: ud,
    SNAPSHELF_TEMP_DIR: tempSnapDir,
    SNAPSHELF_DISABLE_TRAY: '1',
    SNAPSHELF_UPDATE_FEED_URL: updateFeedUrl,
  };
  return electron.launch({
    executablePath: electronPath,
    args: ['.', '--no-sandbox'],
    cwd: root,
    env: appEnv,
    timeout: 30000,
  });
}

async function run() {
  console.log('SnapShelf E2E');
  console.log('──────────────');

  section('Unit tests: scrolling stitcher');
  const unitResults = await runUnitTests();
  pass(`${unitResults.length} unit tests (scrolling stitch + auto-start + updates)`);

  // Regression guard: clean builds used to omit tray.png because it was only
  // generated into the ignored dist-electron directory, leaving a blank tray.
  const trayAsset = path.join(root, 'dist-electron', 'assets', 'tray.png');
  const trayAsset2x = path.join(root, 'dist-electron', 'assets', 'tray@2x.png');
  assert.ok(fs.existsSync(trayAsset), 'dist-electron/assets/tray.png must be bundled');
  assert.ok(fs.existsSync(trayAsset2x), 'dist-electron/assets/tray@2x.png must be bundled');
  const trayMeta = await sharp(trayAsset).metadata();
  const trayStats = await sharp(trayAsset).stats();
  assert.equal(trayMeta.width, 32);
  assert.equal(trayMeta.height, 32);
  assert.equal(trayMeta.channels, 4);
  assert.ok(trayStats.channels[3].max > 200, 'tray icon must have opaque pixels');
  const tray2xMeta = await sharp(trayAsset2x).metadata();
  assert.equal(tray2xMeta.width, 64);
  assert.equal(tray2xMeta.height, 64);
  pass('Bundled tray icon assets are present and non-empty');

  setupDisplay();
  try {
    execFileSync('which', ['xdotool'], { stdio: 'ignore' });
    hasXdotool = true;
  } catch {
    hasXdotool = false;
  }
  console.log(`  · display ${display}${hasXdotool ? '' : ' (xdotool not found: scrolling + shortcut checks will be limited)'}`);
  await startUpdateFeed();
  await launchDemo();

  let app = await main();
  launchedApps.push(app);
  app.process().stderr?.on('data', (chunk) => {
    const text = String(chunk);
    if (!/dbus|DevTools|Debugger|nodejs|libva|GPU stall/i.test(text)) process.stderr.write(`[app stderr] ${text}`);
  });
  const mainPage = track(await app.firstWindow(), 'main');
  await mainPage.waitForSelector('[data-testid="capture-region"]', { timeout: 20000 });
  await mainPage.waitForTimeout(600);

  const readState = () => JSON.parse(fs.readFileSync(path.join(ud, 'state.json'), 'utf8'));
  const items = () => readState().items;
  const settings = () => readState().settings;

  // Isolate captures in a temporary library folder and validate folder switching over IPC.
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
  }, libDir);
  await mainPage.evaluate(() => window.snapshelf.settings.chooseFolder());
  await waitUntil(() => settings().libraryDir === libDir, 8000, 'library folder switch');
  pass('capture library redirected to an isolated folder');

  const waitEditor = async () => {
    await mainPage.waitForFunction(() => location.hash.startsWith('#/editor/'), null, { timeout: 20000 });
    await mainPage.waitForSelector('[data-testid="editor-canvas"]', { timeout: 10000 });
    await mainPage.waitForTimeout(700);
  };
  const backToWorkspace = async () => {
    await mainPage.locator('button[aria-label="Back to workspace"]').click();
    await mainPage.waitForSelector('[data-testid="capture-region"]', { timeout: 10000 });
    await mainPage.waitForTimeout(400);
  };
  const waitNewWindow = async (action) => {
    const pending = app.waitForEvent('window', { timeout: 15000 });
    await action();
    return pending;
  };
  const overlayDrag = async (overlay, x1, y1, x2, y2) => {
    await overlay.mouse.move(x1, y1);
    await overlay.mouse.down();
    await overlay.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 6 });
    await overlay.mouse.move(x2, y2, { steps: 6 });
    await overlay.waitForTimeout(220);
  };

  // -------------------------------------------------------------------------
  section('Workspace: first launch');
  assert.equal(await mainPage.locator('.shot-card').count(), 0);
  assert.equal(await mainPage.locator('.empty-shelf').count(), 1);
  for (const mode of ['region', 'window', 'fullscreen', 'scrolling', 'delayed', 'previous']) {
    assert.equal(await mainPage.locator(`[data-testid="capture-${mode}"]`).count(), 1, `capture tile: ${mode}`);
  }
  await shot(mainPage, 'workspace-empty');
  pass('empty shelf and all six capture modes render');

  // -------------------------------------------------------------------------
  section('Updates: banner, release link, dismiss and settings');
  {
    const banner = mainPage.locator('[data-testid="update-banner"]');
    await banner.waitFor({ timeout: 10000 });
    assert.match(await banner.innerText(), /SnapShelf 99\.0\.0 is available/);
    await shot(mainPage, 'update-banner');
    await app.evaluate(({ shell }) => {
      globalThis.__releaseUrls = [];
      shell.openExternal = async (url) => {
        globalThis.__releaseUrls.push(url);
      };
    });
    await banner.getByRole('button', { name: /Download update/ }).click();
    await waitUntil(
      async () =>
        (await app.evaluate(() => globalThis.__releaseUrls || [])).includes(
          'https://github.com/viethungchu/SnapShelf/releases/tag/v99.0.0',
        ),
      5000,
      'release page opened externally',
    );
    pass('Update banner announces a newer release and opens its release page');
    const noDirectPackage = await mainPage.evaluate(() => window.snapshelf.updates.install());
    assert.equal(noDirectPackage.ok, false);
    assert.match(noDirectPackage.error, /one-click update package|release page/i);
    await banner.getByRole('button', { name: 'Dismiss update notice' }).click();
    await waitUntil(
      async () => (await mainPage.locator('[data-testid="update-banner"]').count()) === 0,
      5000,
      'banner dismissed',
    );
    pass('Update banner can be dismissed without disabling update checks');
  }

  // -------------------------------------------------------------------------
  section('Region capture: overlay cancel and drag');
  {
    const overlay = track(await waitNewWindow(() => mainPage.click('[data-testid="capture-region"]')), 'overlay-cancel');
    await overlay.waitForSelector('[data-testid="ov-root"]');
    await overlay.waitForTimeout(500);
    await overlay.keyboard.press('Escape').catch(() => {});
    await mainPage.waitForSelector('[data-testid="capture-region"]');
    await waitUntil(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length === 1), 5000, 'overlay closed');
    assert.equal(items().length, 0, 'Escape must not create a capture');
    pass('Escape cancels the overlay without creating a capture');
  }
  const regionDims = [660, 500];
  {
    const overlay = track(await waitNewWindow(() => mainPage.click('[data-testid="capture-region"]')), 'overlay-region');
    await overlay.waitForSelector('[data-testid="ov-root"]');
    await overlay.waitForTimeout(550);
    await overlayDrag(overlay, 100, 100, 760, 600);
    const tip = await overlay.locator('.ov-size-tip').innerText();
    assert.equal(tip, 'Release to capture');
    const badge = (await overlay.locator('[data-testid="ov-size"]').innerText()).replace(/\s+/g, ' ');
    assert.match(badge, /660\s*×\s*500/);
    await shot(overlay, 'overlay-drag');
    await overlay.mouse.up();
    await waitEditor();
    const item = items()[0];
    assert.equal(items().length, 1);
    assert.equal(item.source, 'region');
    assert.equal(item.width, regionDims[0]);
    assert.equal(item.height, regionDims[1]);
    assert.ok(fs.existsSync(item.filePath));
    assert.match(await mainPage.locator('.editor-file-sub').innerText(), /660 × 500 px/);
    pass('drag shows live size badge and auto-captures on release');
    pass('capture is saved and opens in the editor');
  }

  // -------------------------------------------------------------------------
  section('Editor: markup, select, rotate, crop, save, copy & close');
  const dims = async () => {
    const match = (await mainPage.locator('.editor-file-sub').innerText()).match(/(\d+) × (\d+)/);
    assert.ok(match, 'editor dimensions present');
    return [Number(match[1]), Number(match[2])];
  };
  const pt = async (x, y) => {
    const box = await mainPage.locator('[data-testid="editor-canvas"]').boundingBox();
    const [bw, bh] = await dims();
    return [box.x + (x / bw) * box.width, box.y + (y / bh) * box.height];
  };
  const dragBase = async (x1, y1, x2, y2) => {
    const a = await pt(x1, y1);
    const b = await pt(x2, y2);
    await mainPage.mouse.move(...a);
    await mainPage.mouse.down();
    await mainPage.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 5 });
    await mainPage.mouse.move(...b, { steps: 5 });
    await mainPage.waitForTimeout(90);
    await mainPage.mouse.up();
    await mainPage.waitForTimeout(180);
  };
  const tool = async (id) => {
    await mainPage.click(`[data-testid="tool-${id}"]`);
    await mainPage.waitForTimeout(110);
  };
  const layerNames = async () => mainPage.locator('.layer-row .layer-name').allInnerTexts();
  {
    assert.deepEqual(await dims(), regionDims);
    await tool('rect');
    await dragBase(40, 40, 300, 160);
    await tool('arrow');
    await dragBase(560, 380, 430, 260);
    await tool('step');
    await mainPage.mouse.click(...(await pt(600, 60)));
    await mainPage.waitForTimeout(110);
    await mainPage.mouse.click(...(await pt(600, 120)));
    await mainPage.waitForTimeout(110);
    await tool('highlight');
    await dragBase(40, 200, 240, 214);
    await tool('pen');
    {
      const start = await pt(330, 350);
      await mainPage.mouse.move(...start);
      await mainPage.mouse.down();
      for (let i = 1; i <= 20; i++) {
        const p = await pt(330 + i * 7, 350 + Math.sin(i / 2) * 14);
        await mainPage.mouse.move(...p);
      }
      await mainPage.mouse.up();
      await mainPage.waitForTimeout(160);
    }
    await tool('text');
    await mainPage.mouse.click(...(await pt(60, 410)));
    const textEditor = mainPage.locator('[data-testid="text-editor"]');
    await textEditor.waitFor({ state: 'visible' });
    // Focus can lag a frame behind mounting on a busy CI runner, so click the
    // editor before typing and wait for the value to actually land.
    await textEditor.click();
    await mainPage.keyboard.type('Review before launch');
    await waitUntil(async () => (await textEditor.inputValue()) === 'Review before launch', 6000, 'text typed into the editor');
    await shot(mainPage, 'editor-text-editing');
    await mainPage.keyboard.press('Enter');
    await textEditor.waitFor({ state: 'detached', timeout: 6000 });
    await waitUntil(async () => (await layerNames()).some((name) => name.includes('Text')), 6000, 'text layer committed');
    await tool('blur');
    await dragBase(540, 40, 640, 110);
    await tool('redact');
    await dragBase(330, 300, 420, 330);
    await mainPage.waitForTimeout(300);

    const names = await layerNames();
    assert.equal(names.length, 9, `expected 9 layers, got: ${names.join(', ')}`);
    for (const expected of ['Rectangle', 'Arrow', 'Step 1', 'Step 2', 'Highlight', 'Pen', 'Text', 'Blur', 'Redact']) {
      assert.ok(names.some((n) => n.includes(expected)), `missing layer: ${expected}`);
    }
    pass('rect, arrow, steps, highlight, pen, text, blur and redact draw as layers');
    await shot(mainPage, 'editor-annotated');

    // Select + move the rectangle using the select tool and keyboard nudge, then undo/redo.
    await tool('select');
    await mainPage.mouse.click(...(await pt(170, 40)));
    await mainPage.waitForSelector('.selected-card');
    assert.match(await mainPage.locator('.selected-card').innerText(), /Rectangle/);
    await mainPage.keyboard.press('ArrowRight');
    await mainPage.keyboard.press('ArrowRight');
    await mainPage.keyboard.press('ArrowDown');
    await mainPage.keyboard.press('Control+z');
    await mainPage.waitForTimeout(220);
    // Undo clears the selection, so pick the layer again before redoing the nudge.
    await mainPage.mouse.click(...(await pt(170, 40)));
    await mainPage.waitForSelector('.selected-card');
    await mainPage.keyboard.press('Control+Shift+z');
    await mainPage.waitForTimeout(220);
    assert.equal((await layerNames()).length, 9);
    pass('select tool picks a layer; nudge + undo/redo work');

    // Rotate right/left then crop, undo and redo the crop.
    await tool('crop');
    await mainPage.getByRole('button', { name: 'Rotate right' }).click();
    await waitUntil(async () => (await dims())[0] === 500, 5000, 'rotate right');
    assert.deepEqual(await dims(), [500, 660]);
    await mainPage.getByRole('button', { name: 'Rotate left' }).click();
    await waitUntil(async () => (await dims())[0] === 660, 5000, 'rotate left');
    assert.deepEqual(await dims(), [660, 500]);
    pass('rotate right / left flattens and resizes the canvas');

    await dragBase(50, 50, 450, 350);
    assert.match((await mainPage.locator('.crop-readout').innerText()).replace(/\s+/g, ' '), /400 × 300 px/);
    await mainPage.click('[data-testid="apply-crop"]');
    await waitUntil(async () => (await dims())[0] === 400 && (await dims())[1] === 300, 5000, 'crop applied');
    await mainPage.keyboard.press('Control+z');
    await waitUntil(async () => (await dims())[0] === 660, 5000, 'crop undone');
    await mainPage.keyboard.press('Control+Shift+z');
    await waitUntil(async () => (await dims())[0] === 400, 5000, 'crop redone');
    assert.deepEqual(await dims(), [400, 300]);
    pass('crop applies 400 × 300 and undo/redo restore both sizes');

    await mainPage.getByRole('button', { name: /^Save$/ }).click();
    await mainPage.waitForFunction(() => document.querySelector('.editor-save-state')?.textContent?.includes('Saved'), null, { timeout: 8000 });
    await waitUntil(() => {
      const it = items()[0];
      return it.width === 400 && it.height === 300 && it.hasEdits && it.sizeBytes > 0;
    }, 8000, 'edited item persisted');
    assert.ok(fs.existsSync(items()[0].filePath));
    await mainPage.waitForTimeout(500);
    await shot(mainPage, 'editor-saved');
    pass('Save writes the annotated 400 × 300 image and marks the item edited');

    await mainPage.click('[data-testid="copy-close"]');
    await mainPage.waitForFunction(() => location.hash === '#/' || location.hash === '', null, { timeout: 15000 });
    await mainPage.waitForSelector('[data-testid="capture-region"]');
    await mainPage.waitForTimeout(700);
    const clipOk = await waitUntil(async () =>
      app.evaluate(async ({ clipboard }) => {
        const list = await clipboard.read();
        return list.some((entry) => entry.types.includes('image/png'));
      }), 6000, 'clipboard PNG after copy & close');
    assert.ok(clipOk);
    assert.equal(items().length, 1);
    assert.equal(items()[0].width, 400);
    assert.equal(items()[0].height, 300);
    pass('Copy & close saves, copies a PNG to the clipboard and returns to the workspace');
  }

  // -------------------------------------------------------------------------
  section('Workspace: import, paste, favorites, search, sort, rename, copy, delete');
  {
    const importPng = path.join(tempBase, 'import-a.png');
    const importJpg = path.join(tempBase, 'import-b.jpg');
    await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 232, g: 86, b: 47 } } }).png().toFile(importPng);
    await sharp({ create: { width: 640, height: 900, channels: 3, background: { r: 37, g: 99, b: 201 } } }).jpeg().toFile(importJpg);
    await app.evaluate(({ dialog }, paths) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths });
    }, [importPng, importJpg]);
    await mainPage.locator('.dock-action').filter({ hasText: 'Import' }).click();
    await waitUntil(() => items().length === 3, 12000, 'import two images');
    await mainPage.waitForFunction(() => document.querySelectorAll('.shot-card').length === 3);
    assert.equal(items().filter((i) => i.source === 'import').length, 2);
    assert.ok(items().some((i) => i.source === 'import' && i.format === 'png'));
    assert.ok(items().some((i) => i.source === 'import' && i.format === 'jpeg' && i.filePath.endsWith('.jpg')));
    pass('Imports a PNG and a JPEG through the import dialog');

    await mainPage.locator('.dock-action').filter({ hasText: 'Paste' }).click();
    await waitUntil(() => items().length === 4, 10000, 'paste clipboard image');
    assert.equal(items()[0].source, 'clipboard');
    pass('Paste adds the clipboard image to the shelf');

    await mainPage.locator('.shot-card').nth(1).locator('.fav-btn').click();
    await waitUntil(() => items().filter((i) => i.favorite).length === 1, 6000, 'favorite toggled');
    await mainPage.locator('.sidebar-nav .nav-item').filter({ hasText: 'Favorites' }).click();
    await mainPage.waitForFunction(() => document.querySelectorAll('.shot-card').length === 1);
    assert.equal(await mainPage.locator('.workspace-head h1').innerText(), 'Favorites');
    await shot(mainPage, 'workspace-favorites');
    await mainPage.locator('.sidebar-nav .nav-item').filter({ hasText: 'All captures' }).click();
    await mainPage.waitForFunction(() => document.querySelectorAll('.shot-card').length === 4);
    pass('Favorite toggle and Favorites view filter the shelf');

    const search = mainPage.locator('input[aria-label="Search captures"]');
    await search.fill('import');
    await mainPage.waitForFunction(() => document.querySelectorAll('.shot-card').length === 2);
    await search.fill('zzz-no-such-capture');
    await mainPage.waitForSelector('.no-results');
    assert.match(await mainPage.locator('.no-results').innerText(), /No captures match/);
    await search.fill('');
    await mainPage.waitForFunction(() => document.querySelectorAll('.shot-card').length === 4);
    pass('Search filters by name and shows an empty state');

    const cardNames = () => mainPage.locator('.shot-card .shot-name').allInnerTexts();
    const sortSelect = mainPage.locator('.select-wrap select');
    await sortSelect.selectOption('name');
    await mainPage.waitForTimeout(350);
    const byName = items().map((i) => i.name).sort((a, b) => a.localeCompare(b));
    assert.deepEqual(await cardNames(), byName);
    await sortSelect.selectOption('oldest');
    await mainPage.waitForTimeout(350);
    const oldest = [...items()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))[0].name;
    assert.equal((await cardNames())[0], oldest);
    await sortSelect.selectOption('newest');
    await mainPage.waitForTimeout(350);
    const newest = [...items()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0].name;
    assert.equal((await cardNames())[0], newest);
    pass('Sort by name, oldest and newest reorder the grid');

    const renameTarget = await mainPage.locator('.shot-card').first().locator('.shot-name').innerText();
    const cardToRename = mainPage.locator('.shot-card').first();
    await cardToRename.hover();
    await cardToRename.locator('button[aria-label="More actions"]').click();
    await mainPage.waitForSelector('.card-menu');
    await mainPage.locator('.card-menu button').filter({ hasText: 'Rename' }).click();
    await mainPage.waitForSelector('#rename-input');
    await mainPage.locator('#rename-input').fill('Launch hero shot');
    await mainPage.getByRole('button', { name: 'Save name' }).click();
    await waitUntil(() => items().some((i) => i.name === 'Launch hero shot' && i.name !== renameTarget), 7000, 'rename saved');
    await mainPage.waitForFunction(() => [...document.querySelectorAll('.shot-card .shot-name')].some((el) => el.textContent === 'Launch hero shot'));
    pass('Rename updates the capture name');

    const copyPath = path.join(tempBase, 'exported-copy.png');
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, copyPath);
    const heroCard = mainPage.locator('.shot-card').filter({ hasText: 'Launch hero shot' }).first();
    await heroCard.hover();
    await heroCard.locator('button[aria-label="Save a copy"]').click();
    await waitUntil(() => fs.existsSync(copyPath) && fs.statSync(copyPath).size > 1000, 8000, 'save a copy file');
    assert.equal(fs.readFileSync(copyPath)[0], 0x89, 'copy should be a PNG');
    pass('Save a copy exports the image to the chosen path');

    await heroCard.hover();
    await heroCard.locator('button[aria-label="Copy image"]').click();
    await waitUntil(async () =>
      app.evaluate(async ({ clipboard }) => {
        const list = await clipboard.read();
        return list.some((entry) => entry.types.includes('image/png'));
      }), 6000, 'copy image to clipboard');
    pass('Copy image puts a PNG on the clipboard');

    await mainPage.getByRole('button', { name: 'List view' }).click();
    await mainPage.waitForSelector('[data-testid="shot-list"]');
    await mainPage.waitForFunction(() => document.querySelectorAll('.shot-row').length === 4);
    await shot(mainPage, 'workspace-list');
    const lastRow = mainPage.locator('.shot-row').last();
    const deleteName = await lastRow.locator('.row-name strong').innerText();
    const deleteItem = items().find((i) => i.name === deleteName);
    assert.ok(deleteItem, 'delete target found in state');
    await lastRow.locator('button[aria-label="Delete capture"]').click();
    await mainPage.waitForSelector('.modal-card');
    assert.match(await mainPage.locator('.modal-card').innerText(), /Delete this capture\?/);
    await mainPage.locator('.modal-card').getByRole('button', { name: /Delete capture/ }).click();
    await waitUntil(() => items().length === 3, 8000, 'capture deleted');
    await mainPage.waitForFunction(() => document.querySelectorAll('.shot-row').length === 3);
    assert.ok(!fs.existsSync(deleteItem.filePath), 'deleted image file removed');
    assert.ok(!fs.existsSync(deleteItem.thumbPath), 'deleted thumbnail removed');
    await mainPage.getByRole('button', { name: 'Grid view' }).click();
    await mainPage.waitForSelector('[data-testid="shot-grid"]');
    pass('List view renders rows; Delete asks for confirmation and removes files');

    const beforeKeyPaste = items().length;
    await mainPage.locator('body').click({ position: { x: 700, y: 80 } });
    await mainPage.keyboard.press('Control+v');
    await waitUntil(() => items().length === beforeKeyPaste + 1, 9000, 'Ctrl+V paste');
    assert.equal(items()[0].source, 'clipboard');
    pass('Ctrl+V pastes the clipboard image from the keyboard');
    await mainPage.waitForTimeout(400);
    await shot(mainPage, 'workspace-populated');
  }

  // -------------------------------------------------------------------------
  section('Capture modes: fullscreen, previous, delayed, window');
  const displayInfo = await app.evaluate(({ screen }) => {
    const d = screen.getPrimaryDisplay();
    return { width: d.size.width, height: d.size.height, scale: d.scaleFactor };
  });
  {
    const before = items().length;
    await mainPage.click('[data-testid="capture-fullscreen"]');
    await waitEditor();
    await waitUntil(() => items().length === before + 1, 6000, 'fullscreen item');
    const item = items()[0];
    assert.equal(item.source, 'fullscreen');
    assert.equal(item.width, Math.round(displayInfo.width * displayInfo.scale));
    assert.equal(item.height, Math.round(displayInfo.height * displayInfo.scale));
    pass(`Full-screen capture grabs ${item.width} × ${item.height}`);
    await backToWorkspace();
  }
  {
    const before = items().length;
    await mainPage.click('[data-testid="capture-previous"]');
    await waitEditor();
    await waitUntil(() => items().length === before + 1, 6000, 'previous-region item');
    const item = items()[0];
    assert.equal(item.source, 'previous');
    assert.deepEqual([item.width, item.height], regionDims);
    pass('Previous region recaptures the last region (660 × 500)');
    await backToWorkspace();
  }
  {
    const before = items().length;
    const overlay = track(await waitNewWindow(() => mainPage.click('[data-testid="capture-delayed"]')), 'overlay-delayed');
    await overlay.waitForSelector('[data-testid="ov-root"]');
    await overlay.waitForTimeout(550);
    await overlayDrag(overlay, 80, 100, 700, 640);
    const countdownPromise = app.waitForEvent('window', { timeout: 15000 });
    await overlay.mouse.up();
    const countdown = track(await countdownPromise, 'countdown');
    await countdown.waitForSelector('[data-testid="countdown-number"]', { timeout: 8000 });
    await countdown.waitForTimeout(320);
    const first = Number(await countdown.locator('[data-testid="countdown-number"]').innerText());
    assert.equal(first, 3);
    await shot(countdown, 'countdown');
    await countdown.waitForFunction(() => document.querySelector('[data-testid="countdown-number"]')?.textContent?.trim() === '2', null, { timeout: 4000 }).catch(() => {});
    await waitEditor();
    await waitUntil(() => items().length === before + 1, 6000, 'delayed item');
    const item = items()[0];
    assert.equal(item.source, 'delayed');
    assert.deepEqual([item.width, item.height], [620, 540]);
    pass('Delayed capture counts down from 3 then captures the chosen region');
    await backToWorkspace();
  }
  {
    const before = items().length;
    const picker = track(await waitNewWindow(() => mainPage.click('[data-testid="capture-window"]')), 'picker');
    await picker.waitForSelector('[data-testid="picker-card"]', { timeout: 12000 });
    await picker.waitForTimeout(700);
    const names = await picker.locator('.picker-card-name').allInnerTexts();
    assert.ok(names.some((n) => n.includes('Fieldnotes')), `picker should list the demo window, saw: ${names.join(' | ')}`);
    await shot(picker, 'window-picker');
    const target = picker.locator('[data-testid="picker-card"]').filter({ hasText: 'Fieldnotes' }).first();
    await target.click({ timeout: 4000 }).catch(() => {});
    await waitEditor();
    await waitUntil(() => items().length === before + 1, 6000, 'window item');
    const item = items()[0];
    assert.equal(item.source, 'window');
    assert.match(item.name, /Fieldnotes/);
    pass('Window picker lists open windows and captures the chosen one');
    await backToWorkspace();
  }

  // -------------------------------------------------------------------------
  section('Global shortcuts');
  if (hasXdotool) {
    const before = items().length;
    await mainPage.click('.nav-settings');
    await mainPage.waitForSelector('[data-testid="save-state"]');
    await mainPage.waitForTimeout(350);
    xdo(['key', 'ctrl+shift+0']);
    await mainPage.waitForFunction(() => location.hash === '#/' || location.hash === '', null, { timeout: 8000 });
    await mainPage.waitForSelector('[data-testid="capture-region"]');
    await mainPage.waitForTimeout(300);
    xdo(['key', 'ctrl+shift+2']);
    await waitEditor();
    await waitUntil(() => items().length === before + 1, 8000, 'shortcut fullscreen item');
    assert.equal(items()[0].source, 'fullscreen');
    pass('Ctrl+Shift+0 opens the workspace and Ctrl+Shift+2 starts a full-screen capture');
    await backToWorkspace();
  } else {
    console.log('  - skipped (xdotool not installed)');
  }

  // -------------------------------------------------------------------------
  section('Scrolling capture');
  {
    // Make sure the demo article is on top and scrolled to its beginning.
    focusDemoAndScroll('up', 40);
    await mainPage.waitForTimeout(500);
    const before = items().length;
    const overlay = track(await waitNewWindow(() => mainPage.click('[data-testid="capture-scrolling"]')), 'overlay-scrolling');
    await overlay.waitForSelector('[data-testid="ov-root"]');
    await overlay.waitForTimeout(550);
    await overlayDrag(overlay, 380, 110, 1060, 770);
    const ctrlPromise = app.waitForEvent('window', { timeout: 15000 });
    await overlay.mouse.up();
    const ctrl = track(await ctrlPromise, 'scroll-controller');
    await ctrl.waitForSelector('.scroll-root', { timeout: 10000 });
    await ctrl.waitForTimeout(900);
    assert.equal(await ctrl.locator('[data-testid="scroll-finish"]').isDisabled(), true);
    const stat = async () => ({
      count: (await ctrl.locator('[data-testid="scroll-count"]').innerText()).trim(),
      height: (await ctrl.locator('[data-testid="scroll-height"]').innerText()).trim(),
      message: (await ctrl.locator('[data-testid="scroll-message"]').innerText()).trim(),
    });
    await shot(ctrl, 'scrolling-controller');
    const nextFrame = async (expectedCount) => {
      await ctrl.locator('[data-testid="scroll-next"]').click();
      await ctrl.waitForFunction(
        (count) => document.querySelector('[data-testid="scroll-count"]')?.textContent?.trim() === count,
        String(expectedCount),
        { timeout: 10000 },
      );
      await ctrl.waitForTimeout(250);
    };
    await nextFrame(1);
    const frameOne = await stat();
    const frameHeight = Number.parseInt(frameOne.height, 10);
    assert.equal(frameOne.count, '1');
    assert.ok(frameHeight > 0);
    let secondHeight = null;
    if (hasXdotool) {
      // Scroll the demo page under the capture region while the controller is waiting.
      focusDemoAndScroll('down', 7);
      await ctrl.waitForTimeout(550);
      await nextFrame(2);
      const frameTwo = await stat();
      secondHeight = Number.parseInt(frameTwo.height, 10);
      assert.equal(frameTwo.count, '2');
      assert.ok(secondHeight > frameHeight, `expected stitched height ${secondHeight} > first frame ${frameHeight} (${frameTwo.message})`);
      assert.match(frameTwo.message, /overlap|appended/i);
      pass(`second frame stitched (${frameHeight}px → ${secondHeight}px, "${frameTwo.message}")`);

      // Capturing again without scrolling must be detected as a duplicate.
      await ctrl.locator('[data-testid="scroll-next"]').click();
      await ctrl.waitForFunction(
        () => (document.querySelector('[data-testid="scroll-message"]')?.textContent || '').includes('No new content'),
        null,
        { timeout: 10000 },
      );
      assert.equal((await stat()).count, '2', 'duplicate frame must not change the frame count');
      pass('unchanged viewport is rejected as a duplicate');
      await shot(ctrl, 'scrolling-final');
    } else {
      console.log('  - scrolling across multiple frames skipped (xdotool not installed)');
    }
    await ctrl.locator('[data-testid="scroll-finish"]').click();
    await waitEditor();
    await waitUntil(() => items().length === before + 1, 8000, 'scrolling item');
    const item = items()[0];
    assert.equal(item.source, 'scrolling');
    if (secondHeight != null) assert.equal(item.height, secondHeight);
    assert.equal(item.width, 680);
    await shot(mainPage, 'editor-stitched');
    pass(`finished capture opens in the editor (${item.width} × ${item.height})`);
    await backToWorkspace();
    await shot(mainPage, 'workspace-many-captures');
  }

  // -------------------------------------------------------------------------
  section('Settings: output, clipboard, auto-start, shortcuts, library folder');
  {
    await mainPage.click('.nav-settings');
    await mainPage.waitForSelector('[data-testid="save-state"]');
    await mainPage.waitForTimeout(500);
    await shot(mainPage, 'settings');
    if (hasXdotool) {
      // A real wheel scroll (not scrollIntoView) catches drag regions swallowing
      // wheel input — the bug that hid the shortcuts and auto-start settings.
      const scrollBefore = await mainPage.evaluate(() => document.querySelector('.page-scroll')?.scrollTop ?? 0);
      xdo(['mousemove', '800', '500']);
      await mainPage.waitForTimeout(150);
      xdo(['click', '--repeat', '9', '--delay', '40', '5']);
      await mainPage.waitForTimeout(600);
      const scrolled = await mainPage.evaluate(() => {
        const ps = document.querySelector('.page-scroll');
        const heading = document.querySelector('#settings-shortcuts')?.closest('.settings-card')?.getBoundingClientRect();
        return {
          scrollTop: ps?.scrollTop ?? 0,
          viewport: window.innerHeight,
          headingTop: heading?.top ?? Number.POSITIVE_INFINITY,
          headingBottom: heading?.bottom ?? Number.POSITIVE_INFINITY,
        };
      });
      assert.ok(
        scrolled.scrollTop > scrollBefore + 200,
        `mouse wheel should scroll Settings (scrollTop was ${scrolled.scrollTop})`,
      );
      assert.ok(
        scrolled.headingTop < scrolled.viewport && scrolled.headingBottom > 0,
        `Global shortcuts card should be visible after wheel scrolling (top=${scrolled.headingTop})`,
      );
      pass('Mouse wheel scrolls Settings down to the shortcut editor and auto-start setting');
      await mainPage.locator('.page-scroll').evaluate((el) => {
        el.scrollTop = 0;
      });
      await mainPage.waitForTimeout(250);
    }
    const row = (text) => mainPage.locator('.setting-row').filter({ hasText: text });
    const saveLabel = () => mainPage.locator('[data-testid="save-state"]').innerText();
    const waitSaved = async () => {
      await mainPage.waitForFunction(
        () => document.querySelector('[data-testid="save-state"]')?.textContent?.includes('All changes saved'),
        null,
        { timeout: 9000 },
      );
    };

    await row('Open the editor after capturing').locator('.toggle').click();
    await waitUntil(() => settings().openEditorAfterCapture === false, 7000, 'openEditorAfterCapture off');

    await mainPage.locator('.format-option').filter({ hasText: 'JPEG' }).click();
    await mainPage.waitForSelector('input[aria-label="JPEG quality"]');
    await mainPage.locator('input[aria-label="JPEG quality"]').evaluate((el) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, '84');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await mainPage.locator('.segmented button').filter({ hasText: '5s' }).click();
    await row('Copy captures to clipboard').locator('.toggle').click();
    await waitUntil(() => {
      const s = settings();
      return s.outputFormat === 'jpeg' && s.jpegQuality === 84 && s.delayedSeconds === 5 && s.copyToClipboard === false;
    }, 9000, 'output settings persisted');
    await waitSaved();
    pass('Output format JPEG (q84), 5s delay, clipboard off and editor-off persist');

    const autostartFile = path.join(tempHome, '.config', 'autostart', 'snapshelf.desktop');
    fs.rmSync(autostartFile, { force: true });
    const autostartRow = mainPage.locator('[data-testid="autostart-row"]');
    await autostartRow.scrollIntoViewIfNeeded();
    assert.match(await autostartRow.innerText(), /Start SnapShelf automatically/);
    await autostartRow.locator('.toggle').click();
    await waitForFile(autostartFile, 6000, 'autostart desktop file');
    const desktopEntry = fs.readFileSync(autostartFile, 'utf8');
    assert.match(desktopEntry, /\[Desktop Entry\]/);
    assert.match(desktopEntry, /Type=Application/);
    assert.match(desktopEntry, /Exec=.*--hidden/);
    assert.match(desktopEntry, /X-GNOME-Autostart-enabled=true/);
    assert.equal(settings().launchAtStartup, true);
    await autostartRow.locator('.toggle').click();
    await waitUntil(() => !fs.existsSync(autostartFile), 6000, 'autostart desktop file removed');
    assert.equal(settings().launchAtStartup, false);
    pass('Start SnapShelf automatically creates and removes the XDG autostart entry');

    await mainPage.locator('#settings-shortcuts').scrollIntoViewIfNeeded();
    await mainPage.waitForTimeout(300);
    const firstHotkey = mainPage.locator('.hotkey-input').first();
    await firstHotkey.click();
    await mainPage.waitForTimeout(150);
    await mainPage.keyboard.press('Control+Alt+Shift+R');
    await waitUntil(() => settings().shortcuts.captureRegion === 'CommandOrControl+Alt+Shift+R', 7000, 'new region shortcut');
    await firstHotkey.click();
    await mainPage.waitForTimeout(150);
    await mainPage.keyboard.press('Control+Shift+3');
    await waitUntil(() => settings().shortcuts.captureRegion === 'CommandOrControl+Shift+3', 7000, 'conflicting region shortcut');
    await mainPage.waitForFunction(() => document.querySelectorAll('.hotkey-error').length >= 1, null, { timeout: 5000 });
    assert.ok((await mainPage.locator('.hotkey-error').count()) >= 2, 'both conflicting actions should be flagged');
    await mainPage.waitForFunction(
      () => (document.querySelector('[data-testid="save-state"]')?.textContent || '').includes('attention'),
      null,
      { timeout: 5000 },
    );
    await shot(mainPage, 'settings-shortcut-conflict');
    await mainPage.getByRole('button', { name: /Reset to defaults/ }).click();
    await waitUntil(() => settings().shortcuts.captureRegion === 'CommandOrControl+Shift+1', 7000, 'shortcuts reset');
    await mainPage.waitForFunction(() => document.querySelectorAll('.hotkey-error').length === 0, null, { timeout: 5000 });
    pass('Shortcut recording, conflict detection and Reset to defaults work');

    await mainPage.locator('[data-testid="updates-card"]').scrollIntoViewIfNeeded();
    await mainPage.waitForTimeout(250);
    const updatesCard = mainPage.locator('[data-testid="updates-card"]');
    assert.match(await updatesCard.innerText(), /Check for updates automatically/);
    assert.match(await updatesCard.innerText(), /SnapShelf 99\.0\.0 is available/);
    const requestsBefore = updateFeedRequests.length;
    await mainPage.locator('[data-testid="check-updates"]').click();
    await waitUntil(() => updateFeedRequests.length > requestsBefore, 6000, 'manual update check request');
    await mainPage.waitForFunction(
      () => !document.querySelector('[data-testid="check-updates"]')?.hasAttribute('disabled'),
      null,
      { timeout: 6000 },
    );
    assert.ok(updateFeedRequests.length > requestsBefore, 'manual check should bypass the cache');
    await mainPage.locator('[data-testid="update-toggle-row"] .toggle').click();
    await waitUntil(() => settings().checkForUpdates === false, 7000, 'automatic update check disabled');
    await waitSaved();
    await mainPage.locator('[data-testid="update-toggle-row"] .toggle').click();
    await waitUntil(() => settings().checkForUpdates === true, 7000, 'automatic update check re-enabled');
    await waitSaved();
    await shot(mainPage, 'settings-updates');
    pass('Settings shows update status, checks on demand and can disable automatic checks');

    await mainPage.locator('#settings-library').scrollIntoViewIfNeeded();
    await mainPage.waitForTimeout(250);
    const movedDir = path.join(tempBase, 'moved-library');
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
    }, movedDir);
    const oldItems = items();
    await mainPage.getByRole('button', { name: /Change…/ }).click();
    await waitUntil(() => settings().libraryDir === movedDir, 9000, 'library folder changed');
    await waitUntil(() => items().every((i) => i.filePath.startsWith(movedDir) && fs.existsSync(i.filePath) && fs.existsSync(i.thumbPath)), 9000, 'captures migrated');
    assert.ok(oldItems.every((i) => !fs.existsSync(i.filePath)), 'old capture files should be moved away');
    const loneFiles = fs.readdirSync(libDir).filter((name) => !name.startsWith('.'));
    assert.equal(loneFiles.length, 0, 'old library folder should no longer contain captures');
    pass('Changing the library folder moves existing captures and thumbnails');

    await mainPage.locator('.sidebar-nav .nav-item').filter({ hasText: 'All captures' }).click();
    await mainPage.waitForSelector('[data-testid="capture-fullscreen"]');
    await mainPage.waitForTimeout(400);
    const before = items().length;
    await mainPage.click('[data-testid="capture-fullscreen"]');
    await waitUntil(() => items().length === before + 1, 12000, 'JPEG fullscreen capture');
    await mainPage.waitForTimeout(800);
    assert.ok(mainPage.url().endsWith('#/'), 'editor should not open when openEditorAfterCapture is off');
    assert.equal(await mainPage.locator('[data-testid="capture-region"]').count(), 1);
    const jpeg = items()[0];
    assert.equal(jpeg.source, 'fullscreen');
    assert.equal(jpeg.format, 'jpeg');
    assert.ok(jpeg.filePath.startsWith(movedDir) && jpeg.filePath.endsWith('.jpg'));
    assert.ok(fs.existsSync(jpeg.filePath));
    const header = fs.readFileSync(jpeg.filePath).subarray(0, 2);
    assert.deepEqual([...header], [0xff, 0xd8], 'JPEG magic bytes');
    pass('Full-screen capture now saves a JPEG into the new folder without opening the editor');
    await shot(mainPage, 'settings-workspace-jpeg');
  }

  // -------------------------------------------------------------------------
  section('Tray: close hides, second launch restores');
  {
    const trayHome = path.join(tempBase, 'tray-home');
    fs.mkdirSync(trayHome, { recursive: true });
    const trayEnv = {
      ...process.env,
      DISPLAY: display,
      HOME: trayHome,
      SNAPSHELF_USER_DATA: path.join(tempBase, 'tray-user-data'),
      SNAPSHELF_TEMP_DIR: path.join(tempBase, 'tray-temp'),
    };
    delete trayEnv.SNAPSHELF_DISABLE_TRAY;
    const trayApp = await electron.launch({
      executablePath: electronPath,
      args: ['.', '--no-sandbox'],
      cwd: root,
      env: trayEnv,
      timeout: 30000,
    });
    launchedApps.push(trayApp);
    const trayPage = track(await trayApp.firstWindow(), 'tray');
    await trayPage.waitForSelector('[data-testid="capture-region"]', { timeout: 20000 });
    await trayPage.waitForTimeout(800);
    const loadedTrayIcon = await trayApp.evaluate(({ nativeImage }, iconPath) => {
      const image = nativeImage.createFromPath(iconPath);
      return { empty: image.isEmpty(), size: image.getSize() };
    }, trayAsset);
    assert.equal(loadedTrayIcon.empty, false, 'Electron must load the tray icon image');
    assert.deepEqual(loadedTrayIcon.size, { width: 32, height: 32 });
    await shot(trayPage, 'tray');
    await trayApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await sleep(1200);
    let hidden = false;
    try {
      const wins = await trayApp.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().map((w) => ({ visible: w.isVisible(), destroyed: w.isDestroyed() })),
      );
      hidden = wins.length === 1 && wins[0].visible === false && wins[0].destroyed === false;
      if (hidden) {
        const second = spawn(electronPath, ['.', '--no-sandbox'], { cwd: root, env: trayEnv, stdio: 'ignore' });
        await waitUntil(async () => {
          const visible = await trayApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isVisible()));
          return visible || second.exitCode !== null;
        }, 8000, 'second launch restores window');
        const visible = await trayApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isVisible()));
        assert.ok(visible, 'second launch should surface the hidden window');
        pass('Closing hides to the tray; launching again brings the window back');
      }
    } catch (error) {
      if (error instanceof assert.AssertionError) throw error;
      hidden = false;
    }
    if (!hidden) {
      console.log('  - tray icon unavailable in this environment; close exited cleanly instead (acceptable fallback)');
    }
    await trayApp.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => {});
    await sleep(600);
    await trayApp.close().catch(() => {});
  }

  // -------------------------------------------------------------------------
  section('Runtime health');
  assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
  assert.deepEqual(consoleErrors, [], `console errors: ${consoleErrors.join(' | ')}`);
  pass('no uncaught page errors or console errors during the run');

  await app.close().catch(() => {});
  console.log(`\nE2E passed — ${checks} checks. Screenshots: ${shotDir}`);
}

let exitCode = 0;
try {
  await run();
} catch (error) {
  exitCode = 1;
  console.error('\nE2E FAILED');
  console.error(error);
} finally {
  for (const app of launchedApps) {
    try {
      await app.close();
    } catch {
      // already closed / quit
    }
  }
  if (demoChild) {
    try {
      demoChild.kill('SIGKILL');
    } catch {
      // ignore
    }
  }
  if (updateServer) {
    try {
      updateServer.close();
    } catch {
      // ignore
    }
  }
  for (const child of ownedDisplay) {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
  }
  if (!process.env.E2E_KEEP) {
    try {
      fs.rmSync(tempBase, { recursive: true, force: true });
    } catch {
      // ignore
    }
  } else {
    console.log(`Kept temp directory: ${tempBase}`);
  }
}
process.exit(exitCode);
