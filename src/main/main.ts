import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  net,
  protocol,
  screen,
  shell,
  Tray,
  type Display,
  type NativeImage,
} from 'electron';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type {
  Bootstrap,
  CaptureItem,
  CaptureMode,
  CaptureSource,
  CaptureStartResult,
  FolderResult,
  ImportClipboardResult,
  ImportResult,
  OutputFormat,
  OverlayInitPayload,
  OverlayMode,
  OverlaySelectPayload,
  PickerInitPayload,
  PickerSource,
  ReadCaptureResult,
  SaveEditedRequest,
  ScrollingState,
  Settings,
  ShortcutErrors,
  ShortcutUpdateResult,
  ToastMessage,
  UpdateInstallProgress,
  UpdateInstallResult,
  UpdatePackageKind,
  UpdateStatus,
} from '../shared/types';
import {
  applyAutoStart as applyAutoStartSetting,
  type AutoStartEnvironment,
  type AutoStartResult,
} from './autoStart';
import { cropImage, stitchVertical } from './imageUtils';
import { registerShortcuts, type ShortcutHandlers } from './shortcuts';
import {
  fetchUpdateStatus,
  isAllowedReleaseUrl,
  updateFailureStatus,
} from './updateCheck';
import { downloadUpdateFile, safeUpdateFilename } from './updateInstall';
import { DEFAULT_SHORTCUTS, Store, type LastRegion } from './store';

const APP_NAME = 'SnapShelf';
const IS_DEV = Boolean(process.env.VITE_DEV_SERVER_URL);
const DISABLE_TRAY = process.env.SNAPSHELF_DISABLE_TRAY === '1';
const MAX_STITCH_HEIGHT = 20000;

app.setName(APP_NAME);
if (process.env.SNAPSHELF_USER_DATA) {
  app.setPath('userData', process.env.SNAPSHELF_USER_DATA);
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'snapfile',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

app.commandLine.appendSwitch('enable-features', 'WebRTCPipeWireCapturer');

let store: Store;
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let tempRoot = '';
let shortcutErrors: ShortcutErrors = {};
let trayHintShown = false;

let overlaySession: OverlaySession | null = null;
let pickerContext: PickerContext | null = null;
let scrollingSession: ScrollingSession | null = null;
let countdownWindow: BrowserWindow | null = null;
let captureStarting = false;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function cleanupDir(dir: string | null | undefined) {
  if (!dir) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // best effort
  }
}

function snapUrl(filePath: string): string {
  return `snapfile://local/file?path=${encodeURIComponent(filePath)}`;
}

// Electron 45 uses the async, W3C-style clipboard API. These helpers keep the
// rest of the capture pipeline simple by writing/reading PNG images.
async function writeImageToClipboard(image: NativeImage): Promise<boolean> {
  try {
    const png = image.toPNG();
    if (!png || png.length === 0) return false;
    const blob = new Blob([new Uint8Array(png)], { type: 'image/png' });
    await clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch (error) {
    console.error('[clipboard] Could not copy the image:', error);
    return false;
  }
}

async function readImageFromClipboard(): Promise<NativeImage | null> {
  try {
    const items = await clipboard.read();
    for (const item of items) {
      const type = item.types.find((candidate) => candidate.startsWith('image/'));
      if (!type) continue;
      const payload = await item.getType(type);
      if (payload instanceof Blob) {
        const buffer = Buffer.from(await payload.arrayBuffer());
        const image = nativeImage.createFromBuffer(buffer);
        if (!image.isEmpty()) return image;
      }
    }
  } catch (error) {
    console.error('[clipboard] Could not read an image from the clipboard:', error);
  }
  return null;
}

function pageUrl(hashRoute = '/'): string {
  const base = IS_DEV
    ? process.env.VITE_DEV_SERVER_URL!
    : pathToFileURL(path.join(__dirname, '../dist/index.html')).toString();
  return `${base}#${hashRoute}`;
}

function assetPath(name: string): string {
  return path.join(__dirname, 'assets', name);
}

function webPreferences() {
  return {
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: false,
    spellcheck: true,
  } as const;
}

function isInside(root: string, candidate: string): boolean {
  const rel = path.relative(path.resolve(root), path.resolve(candidate));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function broadcastLibrary() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('library:updated', store.sortedItems());
  }
}

function broadcastSettings() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('settings:updated', {
      settings: store.settings,
      shortcutErrors,
    });
  }
}

function sendToast(message: string, tone: ToastMessage['tone'] = 'info') {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app:toast', { message, tone });
  }
}

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------

function navigateMain(route: string) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const send = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('app:navigate', route);
    }
  };
  if (mainWindow.webContents.isLoading()) {
    mainWindow.webContents.once('did-finish-load', send);
  } else {
    send();
  }
}

function showMain(route?: string) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow(true, route ?? '/');
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  if (route) navigateMain(route);
}

function toggleMainWindow() {
  if (mainWindow && mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    showMain();
  }
}

function createMainWindow(show = true, initialRoute = '/'): BrowserWindow {
  const win = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1060,
    minHeight: 700,
    show: false,
    backgroundColor: '#F7F4EE',
    title: APP_NAME,
    icon: assetPath('icon-256.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#F7F4EE', symbolColor: '#2B2723', height: 40 },
    webPreferences: webPreferences(),
  });
  mainWindow = win;

  win.once('ready-to-show', () => {
    if (show) win.show();
  });

  win.on('close', (event) => {
    if (!isQuitting && store.settings.closeToTray && tray) {
      event.preventDefault();
      win.hide();
      if (!trayHintShown) {
        trayHintShown = true;
      }
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
    if (!isQuitting) {
      isQuitting = true;
      app.quit();
    }
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    const current = win.webContents.getURL();
    if (url.split('#')[0] !== current.split('#')[0]) event.preventDefault();
  });

  void win.loadURL(pageUrl(initialRoute));
  return win;
}

function setMainChrome(theme: 'light' | 'dark') {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const colors =
      theme === 'dark'
        ? { color: '#181614', symbolColor: '#F5F0E8' }
        : { color: '#F7F4EE', symbolColor: '#2B2723' };
    mainWindow.setTitleBarOverlay({ ...colors, height: 40 });
  } catch {
    // titleBarOverlay is not available on every Linux window manager
  }
}

// ---------------------------------------------------------------------------
// Capture files, persistence and thumbnails
// ---------------------------------------------------------------------------

function makeThumb(image: NativeImage): NativeImage {
  const size = image.getSize();
  const targetWidth = Math.min(640, Math.max(1, size.width));
  try {
    return image.resize({ width: targetWidth, quality: 'good' });
  } catch {
    return image;
  }
}

function formatCaptureName(date: Date): string {
  let formatted: string;
  try {
    formatted = new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(date);
  } catch {
    formatted = date.toISOString();
  }
  return `Capture ${formatted}`;
}

function uniquePath(dir: string, baseName: string, ext: string): string {
  const cleanBase = baseName.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'capture';
  let candidate = path.join(dir, `${cleanBase}.${ext}`);
  let n = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${cleanBase}-${n}.${ext}`);
    n += 1;
  }
  return candidate;
}

function writeImageFile(image: NativeImage, filePath: string, format: OutputFormat, quality: number) {
  const data = format === 'png' ? image.toPNG() : image.toJPEG(quality);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, data);
}

interface PersistOptions {
  source: CaptureSource;
  name?: string;
  format?: OutputFormat;
  copyToClipboard?: boolean;
  notify?: boolean;
}

function persistCapture(image: NativeImage, options: PersistOptions): CaptureItem {
  if (image.isEmpty()) throw new Error('The captured image is empty.');
  const settings = store.settings;
  const size = image.getSize();
  const now = new Date();
  const format = options.format ?? settings.outputFormat;
  const ext = format === 'png' ? 'png' : 'jpg';
  const base = `snap-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate(),
  ).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(
    2,
    '0',
  )}${String(now.getSeconds()).padStart(2, '0')}`;
  const filePath = uniquePath(settings.libraryDir, base, ext);
  writeImageFile(image, filePath, format, settings.jpegQuality);

  const id = crypto.randomUUID();
  const thumbPath = path.join(settings.libraryDir, '.thumbs', `${id}.png`);
  fs.mkdirSync(path.dirname(thumbPath), { recursive: true });
  fs.writeFileSync(thumbPath, makeThumb(image).toPNG());

  const nowIso = now.toISOString();
  const displayName = options.name?.trim() || formatCaptureName(now);
  const item: CaptureItem = {
    id,
    name: displayName,
    filePath,
    thumbPath,
    width: size.width,
    height: size.height,
    format,
    source: options.source,
    sizeBytes: fs.statSync(filePath).size,
    createdAt: nowIso,
    updatedAt: nowIso,
    favorite: false,
    hasEdits: false,
  };
  store.addItem(item);

  if (options.copyToClipboard ?? settings.copyToClipboard) {
    void writeImageToClipboard(image);
  }
  if (options.notify !== false) broadcastLibrary();
  return item;
}

function deliverCapture(item: CaptureItem, openEditor = store.settings.openEditorAfterCapture) {
  const route = openEditor ? `/editor/${item.id}` : '/';
  if (mainWindow && !mainWindow.isDestroyed()) {
    showMain(route);
  } else {
    createMainWindow(true, route);
  }
}

// ---------------------------------------------------------------------------
// Screen sources
// ---------------------------------------------------------------------------

interface FrozenDisplay {
  displayId: string;
  display: Display;
  image: NativeImage;
  imageWidth: number;
  imageHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  filePath: string;
}

function maxPhysicalSize(displays: Display[]): { width: number; height: number } {
  return {
    width: Math.max(1, ...displays.map((d) => Math.round(d.bounds.width * d.scaleFactor))),
    height: Math.max(1, ...displays.map((d) => Math.round(d.bounds.height * d.scaleFactor))),
  };
}

function matchSourcesToDisplays(
  displays: Display[],
  sources: Electron.DesktopCapturerSource[],
): Array<{ display: Display; source: Electron.DesktopCapturerSource }> {
  const used = new Set<string>();
  const result: Array<{ display: Display; source: Electron.DesktopCapturerSource }> = [];
  for (const display of displays) {
    let chosen = sources.find((s) => !used.has(s.id) && s.display_id === String(display.id));
    if (!chosen) {
      const aspect = display.bounds.width / display.bounds.height;
      const candidates = sources.filter((s) => !used.has(s.id));
      candidates.sort((a, b) => {
        const as = a.thumbnail.getSize();
        const bs = b.thumbnail.getSize();
        const da = Math.abs(as.width / Math.max(1, as.height) - aspect);
        const db = Math.abs(bs.width / Math.max(1, bs.height) - aspect);
        return da - db;
      });
      chosen = candidates[0];
    }
    if (chosen) {
      used.add(chosen.id);
      result.push({ display, source: chosen });
    }
  }
  return result;
}

async function captureDisplaySources(): Promise<
  Array<{ display: Display; image: NativeImage }>
> {
  const displays = screen.getAllDisplays();
  const maxSize = maxPhysicalSize(displays);
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: maxSize,
    fetchWindowIcons: false,
  });
  const matched = matchSourcesToDisplays(displays, sources);
  const out: Array<{ display: Display; image: NativeImage }> = [];
  for (const { display, source } of matched) {
    if (source.thumbnail && !source.thumbnail.isEmpty()) {
      out.push({ display, image: source.thumbnail });
    }
  }
  if (out.length === 0) {
    throw new Error(
      'Screen capture is not available in this desktop session. On Linux Wayland, grant screen-sharing permission or sign in with an X11 session.',
    );
  }
  return out;
}

function captureFailureHint(error: unknown): string {
  const message = errorMessage(error);
  if (/screen capture|desktop session/i.test(message)) return message;
  return `Could not capture the screen: ${message}`;
}

async function hideForCapture() {
  if (countdownWindow && !countdownWindow.isDestroyed()) {
    countdownWindow.destroy();
    countdownWindow = null;
  }
  const wasVisible = Boolean(mainWindow && mainWindow.isVisible());
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
  await delay(wasVisible ? 300 : 160);
}

interface ActiveCaptureState {
  overlay: boolean;
  picker: boolean;
  scrolling: boolean;
  starting: boolean;
  countdown: boolean;
}

function activeCaptureState(): ActiveCaptureState {
  return {
    overlay: Boolean(overlaySession),
    picker: Boolean(pickerContext),
    scrolling: Boolean(scrollingSession),
    starting: captureStarting,
    countdown: Boolean(countdownWindow),
  };
}

function isBusyCapturing(): boolean {
  const s = activeCaptureState();
  return s.overlay || s.picker || s.scrolling || s.starting || s.countdown;
}

// ---------------------------------------------------------------------------
// Region / delayed / scrolling overlay capture
// ---------------------------------------------------------------------------

interface OverlayEntry {
  window: BrowserWindow;
  frozen: FrozenDisplay;
  mode: OverlayMode;
  title: string;
}

interface OverlaySession {
  id: string;
  tempDir: string;
  entries: OverlayEntry[];
  frozenById: Map<string, FrozenDisplay>;
  resolved: boolean;
  mode: OverlayMode;
  resolveStart: (result: CaptureStartResult) => void;
}

function overlayTitle(mode: OverlayMode, delayedSeconds: number): string {
  if (mode === 'scrolling') return 'Scrolling capture';
  if (mode === 'delayed') return `Delayed capture · ${delayedSeconds}s`;
  return 'Screenshot region';
}

async function prepareFrozenDisplays(): Promise<{ sessionId: string; dir: string; frozen: FrozenDisplay[] }> {
  const sessionId = crypto.randomUUID();
  const dir = path.join(tempRoot, 'sessions', sessionId);
  fs.mkdirSync(dir, { recursive: true });
  const sources = await captureDisplaySources();
  const frozen: FrozenDisplay[] = [];
  for (const { display, image } of sources) {
    const size = image.getSize();
    const safeId = String(display.id).replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePath = path.join(dir, `display-${safeId}.png`);
    fs.writeFileSync(filePath, image.toPNG());
    frozen.push({
      displayId: String(display.id),
      display,
      image,
      imageWidth: size.width,
      imageHeight: size.height,
      viewportWidth: display.bounds.width,
      viewportHeight: display.bounds.height,
      filePath,
    });
  }
  return { sessionId, dir, frozen };
}

function createOverlayWindows(
  sessionId: string,
  dir: string,
  frozen: FrozenDisplay[],
  mode: OverlayMode,
  resolveStart: (result: CaptureStartResult) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const title = overlayTitle(mode, store.settings.delayedSeconds);
    const session: OverlaySession = {
      id: sessionId,
      tempDir: dir,
      entries: [],
      frozenById: new Map(frozen.map((f) => [f.displayId, f])),
      resolved: false,
      mode,
      resolveStart,
    };
    overlaySession = session;
    const cursor = screen.getCursorScreenPoint();
    const cursorDisplay = screen.getDisplayNearestPoint(cursor);
    let focused = false;
    let loadErrors = 0;

    for (const item of frozen) {
      const { bounds } = item.display;
      const win = new BrowserWindow({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        useContentSize: true,
        frame: false,
        transparent: false,
        show: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        hasShadow: false,
        backgroundColor: '#0E0D0C',
        title: `${APP_NAME} ${title}`,
        webPreferences: { ...webPreferences(), backgroundThrottling: false },
      });
      win.setAlwaysOnTop(true, 'screen-saver');
      try {
        win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      } catch {
        // not supported on every platform
      }
      const entry: OverlayEntry = { window: win, frozen: item, mode, title };
      session.entries.push(entry);

      win.once('ready-to-show', () => {
        if (win.isDestroyed()) return;
        win.setBounds(bounds);
        win.show();
        if (!focused && cursorDisplay.id === item.display.id) {
          focused = true;
          win.focus();
        }
      });
      win.webContents.on('did-fail-load', (_event, code, description) => {
        loadErrors += 1;
        if (overlaySession === session && loadErrors >= frozen.length) {
          closeOverlaySession(session);
          reject(new Error(`Capture overlay failed to load (${description || code}).`));
        }
      });
      win.on('closed', () => {
        if (overlaySession === session) {
          // All overlay windows are controlled by the main process. If every
          // overlay disappeared unexpectedly, treat it as a cancel.
          const alive = session.entries.some((e) => !e.window.isDestroyed());
          if (!alive && !session.resolved) {
            session.resolved = true;
            overlaySession = null;
            cleanupDir(session.tempDir);
            session.resolveStart({ ok: true, cancelled: true });
          }
        }
      });
      void win.loadURL(pageUrl('/overlay'));
    }
    // Resolve once windows have been created; initialization is handshaked.
    setTimeout(resolve, 0);
  });
}

function closeOverlaySession(session: OverlaySession) {
  if (overlaySession === session) overlaySession = null;
  for (const entry of session.entries) {
    if (!entry.window.isDestroyed()) entry.window.destroy();
  }
  cleanupDir(session.tempDir);
}

function closeAllOverlays() {
  if (overlaySession) closeOverlaySession(overlaySession);
}

ipcMain.on('overlay:ready', (event) => {
  const session = overlaySession;
  if (!session) return;
  const entry = session.entries.find((e) => e.window.webContents.id === event.sender.id);
  if (!entry) return;
  const payload: OverlayInitPayload = {
    displayId: entry.frozen.displayId,
    imageUrl: snapUrl(entry.frozen.filePath),
    imageWidth: entry.frozen.imageWidth,
    imageHeight: entry.frozen.imageHeight,
    viewportWidth: entry.frozen.viewportWidth,
    viewportHeight: entry.frozen.viewportHeight,
    mode: entry.mode,
    title: entry.title,
  };
  event.sender.send('overlay:init', payload);
});

ipcMain.handle('overlay:cancel', () => {
  const session = overlaySession;
  if (!session) return;
  if (!session.resolved) {
    session.resolved = true;
    closeOverlaySession(session);
    session.resolveStart({ ok: true, cancelled: true });
    showMain('/');
  }
});

ipcMain.handle('overlay:select', (event, payload: OverlaySelectPayload) => {
  const session = overlaySession;
  if (!session || session.resolved) return;
  const entry = session.entries.find((e) => e.window.webContents.id === event.sender.id);
  if (!entry) return;
  session.resolved = true;
  closeOverlaySession(session);
  void processOverlaySelection(entry, payload, session.mode, session.resolveStart);
});

function clampRectToImage(
  rect: { x: number; y: number; width: number; height: number },
  imgW: number,
  imgH: number,
): { x: number; y: number; width: number; height: number } {
  const x = Math.max(0, Math.min(imgW - 1, Math.round(rect.x)));
  const y = Math.max(0, Math.min(imgH - 1, Math.round(rect.y)));
  const width = Math.max(1, Math.min(imgW - x, Math.round(rect.width)));
  const height = Math.max(1, Math.min(imgH - y, Math.round(rect.height)));
  return { x, y, width, height };
}

function saveLastRegion(displayId: string, rect: { x: number; y: number; width: number; height: number }, imgW: number, imgH: number) {
  const region: LastRegion = {
    displayId,
    xRatio: rect.x / imgW,
    yRatio: rect.y / imgH,
    wRatio: rect.width / imgW,
    hRatio: rect.height / imgH,
  };
  store.setLastRegion(region);
  return region;
}

async function processOverlaySelection(
  entry: OverlayEntry,
  payload: OverlaySelectPayload,
  mode: OverlayMode,
  resolveStart: (result: CaptureStartResult) => void,
) {
  const { frozen } = entry;
  const rect = payload.full
    ? { x: 0, y: 0, width: frozen.imageWidth, height: frozen.imageHeight }
    : clampRectToImage(
        payload.rect ?? { x: 0, y: 0, width: frozen.imageWidth, height: frozen.imageHeight },
        frozen.imageWidth,
        frozen.imageHeight,
      );

  try {
    if (mode === 'scrolling') {
      const region = saveLastRegion(frozen.displayId, rect, frozen.imageWidth, frozen.imageHeight);
      await startScrollingSession(frozen.display, region, rect.width, rect.height);
      resolveStart({ ok: true });
      return;
    }

    const region = saveLastRegion(frozen.displayId, rect, frozen.imageWidth, frozen.imageHeight);

    if (mode === 'delayed') {
      const seconds = store.settings.delayedSeconds;
      await runCountdown(seconds, frozen.display);
      const live = await captureDisplaySources();
      const target = live.find((l) => String(l.display.id) === frozen.displayId) ?? live[0];
      const liveSize = target.image.getSize();
      const liveRect = clampRectToImage(
        {
          x: region.xRatio * liveSize.width,
          y: region.yRatio * liveSize.height,
          width: region.wRatio * liveSize.width,
          height: region.hRatio * liveSize.height,
        },
        liveSize.width,
        liveSize.height,
      );
      const cropped = cropImage(target.image, liveRect);
      const item = persistCapture(cropped, { source: 'delayed' });
      resolveStart({ ok: true });
      deliverCapture(item);
      return;
    }

    const cropped = cropImage(frozen.image, rect);
    const item = persistCapture(cropped, { source: 'region' });
    resolveStart({ ok: true });
    deliverCapture(item);
  } catch (error) {
    showMain('/');
    resolveStart({ ok: false, error: captureFailureHint(error) });
  }
}

function runCountdown(seconds: number, display: Display): Promise<void> {
  return new Promise((resolve) => {
    const width = 236;
    const height = 144;
    const win = new BrowserWindow({
      width,
      height,
      x: Math.round(display.bounds.x + display.bounds.width / 2 - width / 2),
      y: display.bounds.y + 56,
      frame: false,
      transparent: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      focusable: false,
      show: false,
      backgroundColor: '#181614',
      title: 'SnapShelf countdown',
      webPreferences: webPreferences(),
    });
    countdownWindow = win;
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setIgnoreMouseEvents(true);
    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) win.showInactive();
    });
    void win.loadURL(pageUrl(`/countdown?seconds=${seconds}`));
    setTimeout(() => {
      if (!win.isDestroyed()) win.destroy();
      if (countdownWindow === win) countdownWindow = null;
      setTimeout(resolve, 200);
    }, seconds * 1000 + 450);
  });
}

async function startOverlayFlow(mode: OverlayMode): Promise<CaptureStartResult> {
  await hideForCapture();
  let prepared: Awaited<ReturnType<typeof prepareFrozenDisplays>>;
  try {
    prepared = await prepareFrozenDisplays();
  } catch (error) {
    showMain('/');
    return { ok: false, error: captureFailureHint(error) };
  }

  return new Promise<CaptureStartResult>((resolveStart) => {
    createOverlayWindows(prepared.sessionId, prepared.dir, prepared.frozen, mode, resolveStart).catch(
      (error) => {
        closeAllOverlays();
        cleanupDir(prepared.dir);
        showMain('/');
        resolveStart({ ok: false, error: captureFailureHint(error) });
      },
    );
  });
}

async function captureFullScreen(): Promise<CaptureStartResult> {
  await hideForCapture();
  try {
    const cursor = screen.getCursorScreenPoint();
    const cursorDisplay = screen.getDisplayNearestPoint(cursor);
    const live = await captureDisplaySources();
    const target = live.find((l) => l.display.id === cursorDisplay.id) ?? live[0];
    const item = persistCapture(target.image, { source: 'fullscreen' });
    deliverCapture(item);
    return { ok: true };
  } catch (error) {
    showMain('/');
    return { ok: false, error: captureFailureHint(error) };
  }
}

async function capturePreviousRegion(): Promise<CaptureStartResult> {
  const region = store.lastRegion;
  if (!region) return startOverlayFlow('region');

  await hideForCapture();
  try {
    const live = await captureDisplaySources();
    let target = live.find((l) => String(l.display.id) === region.displayId);
    if (!target) {
      const cursorDisplay = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
      target = live.find((l) => l.display.id === cursorDisplay.id) ?? live[0];
    }
    const size = target.image.getSize();
    const rect = clampRectToImage(
      {
        x: region.xRatio * size.width,
        y: region.yRatio * size.height,
        width: region.wRatio * size.width,
        height: region.hRatio * size.height,
      },
      size.width,
      size.height,
    );
    const item = persistCapture(cropImage(target.image, rect), { source: 'previous' });
    deliverCapture(item);
    return { ok: true };
  } catch (error) {
    showMain('/');
    return { ok: false, error: captureFailureHint(error) };
  }
}

// ---------------------------------------------------------------------------
// Scrolling capture
// ---------------------------------------------------------------------------

interface ScrollingSession {
  id: string;
  displayId: string;
  region: LastRegion;
  controller: BrowserWindow;
  previewDir: string;
  previewPath: string | null;
  width: number;
  height: number;
  expectedWidth: number;
  expectedHeight: number;
  accum: Buffer | null;
  count: number;
  busy: boolean;
  finished: boolean;
  message: string;
  tone: ScrollingState['tone'];
  maxHeightReached: boolean;
}

function scrollingState(session: ScrollingSession): ScrollingState {
  return {
    count: session.count,
    width: session.width,
    height: session.height,
    previewUrl: session.previewPath ? snapUrl(session.previewPath) : null,
    busy: session.busy,
    message: session.message,
    tone: session.tone,
    regionLabel: `${session.width} × ${session.height} px region`,
    maxHeightReached: session.maxHeightReached,
  };
}

function sendScrollingState(session: ScrollingSession | null = scrollingSession) {
  if (!session || session.controller.isDestroyed()) return;
  session.controller.webContents.send('scrolling:state', scrollingState(session));
}

async function startScrollingSession(
  display: Display,
  region: LastRegion,
  expectedWidth: number,
  expectedHeight: number,
): Promise<void> {
  const previewDir = path.join(tempRoot, 'scrolling', crypto.randomUUID());
  fs.mkdirSync(previewDir, { recursive: true });
  const width = 392;
  const height = 548;
  const bounds = display.bounds;
  const x = Math.round(Math.max(bounds.x + 16, bounds.x + bounds.width - width - 24));
  const y = Math.round(Math.min(bounds.y + bounds.height - height - 24, bounds.y + 72));
  const controller = new BrowserWindow({
    width,
    height,
    x,
    y,
    frame: false,
    transparent: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: false,
    alwaysOnTop: true,
    backgroundColor: '#181614',
    title: `${APP_NAME} Scrolling Capture`,
    icon: assetPath('icon-256.png'),
    webPreferences: webPreferences(),
  });
  controller.setAlwaysOnTop(true, 'floating');
  try {
    controller.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch {
    // optional
  }

  const session: ScrollingSession = {
    id: crypto.randomUUID(),
    displayId: String(display.id),
    region,
    controller,
    previewDir,
    previewPath: null,
    width: expectedWidth,
    height: expectedHeight,
    expectedWidth,
    expectedHeight,
    accum: null,
    count: 0,
    busy: false,
    finished: false,
    message: 'Scroll the page a little, then choose “Capture frame”. Repeat until the whole page is covered.',
    tone: 'info',
    maxHeightReached: false,
  };
  scrollingSession = session;

  controller.once('ready-to-show', () => {
    if (!controller.isDestroyed()) {
      controller.show();
      controller.focus();
    }
  });
  controller.on('closed', () => {
    if (scrollingSession === session) {
      const wasFinished = session.finished;
      scrollingSession = null;
      cleanupDir(session.previewDir);
      if (!wasFinished) showMain('/');
    }
  });
  await controller.loadURL(pageUrl('/scroll'));
}

async function captureLiveRegion(region: LastRegion): Promise<NativeImage> {
  const live = await captureDisplaySources();
  const target = live.find((l) => String(l.display.id) === region.displayId) ?? live[0];
  const size = target.image.getSize();
  const rect = clampRectToImage(
    {
      x: region.xRatio * size.width,
      y: region.yRatio * size.height,
      width: region.wRatio * size.width,
      height: region.hRatio * size.height,
    },
    size.width,
    size.height,
  );
  return cropImage(target.image, rect);
}

async function scrollingNext() {
  const session = scrollingSession;
  if (!session || session.busy || session.finished) return;
  session.busy = true;
  session.message = 'Capturing frame…';
  session.tone = 'info';
  sendScrollingState(session);

  try {
    session.controller.hide();
    await delay(280);
    const cropped = await captureLiveRegion(session.region);
    let bitmap: Buffer;
    let frameSize = cropped.getSize();

    if (session.accum === null) {
      session.width = frameSize.width;
      session.height = frameSize.height;
      bitmap = cropped.toBitmap();
      if (bitmap.length !== session.width * session.height * 4) {
        throw new Error('Unexpected frame format from the desktop capture.');
      }
      session.accum = bitmap;
      session.count = 1;
      session.message = 'Frame 1 captured. Scroll a little, then capture the next frame.';
      session.tone = 'success';
    } else {
      if (frameSize.width !== session.width || frameSize.height !== session.expectedHeight) {
        const resized = cropped.resize({ width: session.width, height: session.expectedHeight, quality: 'best' });
        frameSize = resized.getSize();
        bitmap = resized.toBitmap();
      } else {
        bitmap = cropped.toBitmap();
      }
      if (bitmap.length !== session.width * session.expectedHeight * 4) {
        throw new Error('Unexpected frame format from the desktop capture.');
      }
      const result = stitchVertical(
        session.accum,
        session.height,
        bitmap,
        session.expectedHeight,
        session.width,
        MAX_STITCH_HEIGHT,
      );
      if (result.duplicate) {
        session.message = 'No new content detected. Scroll further, then capture again.';
        session.tone = 'info';
      } else {
        session.accum = result.bitmap;
        session.height = result.height;
        session.count += 1;
        if (result.overlap === 0) {
          session.message = `Frame ${session.count} added (no overlap found — appended).`;
          session.tone = 'info';
        } else {
          session.message = `Frame ${session.count} stitched with ${result.overlap}px overlap.`;
          session.tone = 'success';
        }
      }
    }

    const image = nativeImage.createFromBitmap(session.accum, {
      width: session.width,
      height: session.height,
      scaleFactor: 1,
    });
    const newPreview = path.join(session.previewDir, `preview-${session.count}-${Date.now()}.png`);
    fs.writeFileSync(newPreview, image.toPNG());
    if (session.previewPath) {
      try {
        fs.rmSync(session.previewPath, { force: true });
      } catch {
        // best effort
      }
    }
    session.previewPath = newPreview;
  } catch (error) {
    const msg = errorMessage(error);
    session.message = /too tall/i.test(msg) ? msg : `Could not capture this frame: ${msg}`;
    session.tone = 'error';
    session.maxHeightReached = /too tall/i.test(msg);
  } finally {
    session.busy = false;
    if (!session.controller.isDestroyed()) {
      session.controller.showInactive();
      session.controller.focus();
    }
    sendScrollingState(session);
  }
}

async function scrollingFinish() {
  const session = scrollingSession;
  if (!session || session.busy || session.finished) return;
  if (session.count === 0 || !session.accum) {
    session.message = 'Capture at least one frame before finishing.';
    session.tone = 'error';
    sendScrollingState(session);
    return;
  }
  session.finished = true;
  session.busy = true;
  sendScrollingState(session);

  try {
    const image = nativeImage.createFromBitmap(session.accum, {
      width: session.width,
      height: session.height,
      scaleFactor: 1,
    });
    if (!session.controller.isDestroyed()) session.controller.destroy();
    if (scrollingSession === session) scrollingSession = null;
    cleanupDir(session.previewDir);
    const item = persistCapture(image, { source: 'scrolling' });
    deliverCapture(item);
  } catch (error) {
    if (scrollingSession === session) scrollingSession = null;
    cleanupDir(session.previewDir);
    showMain('/');
    sendToast(`Could not finish scrolling capture: ${errorMessage(error)}`, 'error');
  }
}

function scrollingCancel() {
  const session = scrollingSession;
  if (!session) return;
  scrollingSession = null;
  cleanupDir(session.previewDir);
  if (!session.controller.isDestroyed()) session.controller.destroy();
  showMain('/');
}

ipcMain.on('scrolling:ready', (event) => {
  const session = scrollingSession;
  if (!session || session.controller.isDestroyed()) return;
  if (session.controller.webContents.id === event.sender.id) sendScrollingState(session);
});
ipcMain.handle('scrolling:next', async () => {
  await scrollingNext();
});
ipcMain.handle('scrolling:finish', async () => {
  await scrollingFinish();
});
ipcMain.handle('scrolling:cancel', () => {
  scrollingCancel();
});

// ---------------------------------------------------------------------------
// Window picker
// ---------------------------------------------------------------------------

interface PickerContext {
  window: BrowserWindow;
  sources: PickerSource[];
  selecting: boolean;
}

async function collectWindowSources(preview: boolean): Promise<PickerSource[]> {
  const displays = screen.getAllDisplays();
  const maxSize = preview
    ? { width: 560, height: 360 }
    : maxPhysicalSize(displays);
  const ownIds = new Set<string>();
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue;
    try {
      ownIds.add(win.getMediaSourceId());
    } catch {
      // ignore windows without a media id
    }
  }
  const sources = await desktopCapturer.getSources({
    types: ['window'],
    thumbnailSize: maxSize,
    fetchWindowIcons: true,
  });
  const result: PickerSource[] = [];
  for (const source of sources) {
    if (ownIds.has(source.id)) continue;
    const name = (source.name || '').trim();
    if (!name) continue;
    if (!source.thumbnail || source.thumbnail.isEmpty()) continue;
    const thumb = source.thumbnail;
    const size = thumb.getSize();
    // Skip tiny invisible helper windows.
    if (size.width < 40 || size.height < 30) continue;
    result.push({
      id: source.id,
      name,
      thumbnail: thumb.toDataURL(),
      appIcon: source.appIcon && !source.appIcon.isEmpty() ? source.appIcon.toDataURL() : null,
    });
    if (result.length >= 48) break;
  }
  return result;
}

async function startWindowPicker(): Promise<CaptureStartResult> {
  await hideForCapture();
  try {
    const sources = await collectWindowSources(true);
    if (sources.length === 0) {
      showMain('/');
      return {
        ok: false,
        error: 'No capturable windows were found. Open the window you want to capture and try again.',
      };
    }
    const win = new BrowserWindow({
      width: 980,
      height: 690,
      minWidth: 720,
      minHeight: 520,
      show: false,
      backgroundColor: '#181614',
      title: `${APP_NAME} — Choose a window`,
      icon: assetPath('icon-256.png'),
      alwaysOnTop: true,
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#181614', symbolColor: '#F5F0E8', height: 40 },
      webPreferences: webPreferences(),
    });
    const context: PickerContext = { window: win, sources, selecting: false };
    pickerContext = context;
    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) {
        win.show();
        win.focus();
      }
    });
    win.on('closed', () => {
      if (pickerContext === context) {
        pickerContext = null;
        showMain('/');
      }
    });
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') {
        event.preventDefault();
        cancelWindowPicker();
      }
    });
    await win.loadURL(pageUrl('/picker'));
    return { ok: true };
  } catch (error) {
    showMain('/');
    return { ok: false, error: captureFailureHint(error) };
  }
}

function cancelWindowPicker() {
  const context = pickerContext;
  if (!context) return;
  pickerContext = null;
  if (!context.window.isDestroyed()) context.window.destroy();
  showMain('/');
}

ipcMain.on('picker:ready', (event) => {
  const context = pickerContext;
  if (!context || context.window.isDestroyed()) return;
  if (context.window.webContents.id !== event.sender.id) return;
  const payload: PickerInitPayload = { sources: context.sources };
  event.sender.send('picker:init', payload);
});

ipcMain.handle('picker:refresh', async () => {
  const context = pickerContext;
  if (!context || context.selecting) return;
  try {
    const sources = await collectWindowSources(true);
    context.sources = sources;
    if (!context.window.isDestroyed()) {
      context.window.webContents.send('picker:init', { sources } satisfies PickerInitPayload);
    }
  } catch {
    // keep the previous list
  }
});

ipcMain.handle('picker:cancel', () => {
  cancelWindowPicker();
});

ipcMain.handle('picker:select', async (event, sourceId: string) => {
  const context = pickerContext;
  if (!context || context.selecting) return;
  if (context.window.webContents.id !== event.sender.id) return;
  context.selecting = true;
  const chosenName = context.sources.find((s) => s.id === sourceId)?.name ?? 'Window';
  pickerContext = null;
  if (!context.window.isDestroyed()) context.window.destroy();

  try {
    await delay(280);
    const sources = await desktopCapturer.getSources({
      types: ['window'],
      thumbnailSize: maxPhysicalSize(screen.getAllDisplays()),
      fetchWindowIcons: false,
    });
    const chosen = sources.find((s) => s.id === sourceId);
    if (!chosen || !chosen.thumbnail || chosen.thumbnail.isEmpty()) {
      throw new Error('That window closed before it could be captured.');
    }
    const item = persistCapture(chosen.thumbnail, { source: 'window', name: chosenName });
    deliverCapture(item);
  } catch (error) {
    showMain('/');
    sendToast(`Could not capture the window: ${errorMessage(error)}`, 'error');
  }
});

// ---------------------------------------------------------------------------
// Capture entry point
// ---------------------------------------------------------------------------

async function startCapture(mode: CaptureMode): Promise<CaptureStartResult> {
  if (isBusyCapturing()) {
    return { ok: false, error: 'A capture is already in progress. Finish or cancel it first.' };
  }
  captureStarting = true;
  try {
    switch (mode) {
      case 'region':
        return await startOverlayFlow('region');
      case 'delayed':
        return await startOverlayFlow('delayed');
      case 'scrolling':
        return await startOverlayFlow('scrolling');
      case 'fullscreen':
        return await captureFullScreen();
      case 'previous':
        return await capturePreviousRegion();
      case 'window':
        return await startWindowPicker();
      default:
        return { ok: false, error: 'Unknown capture mode.' };
    }
  } catch (error) {
    showMain('/');
    return { ok: false, error: captureFailureHint(error) };
  } finally {
    captureStarting = false;
  }
}

ipcMain.handle('capture:start', async (_event, mode: CaptureMode) => {
  return startCapture(mode);
});

const shortcutHandlers: ShortcutHandlers = {
  captureRegion: () => void runShortcutCapture('region'),
  captureFullScreen: () => void runShortcutCapture('fullscreen'),
  captureWindow: () => void runShortcutCapture('window'),
  captureScrolling: () => void runShortcutCapture('scrolling'),
  captureDelayed: () => void runShortcutCapture('delayed'),
  capturePrevious: () => void runShortcutCapture('previous'),
  openWorkspace: () => showMain('/'),
};

async function runShortcutCapture(mode: CaptureMode) {
  const result = await startCapture(mode);
  if (!result.ok && result.error) {
    sendToast(result.error, 'error');
  }
}

// ---------------------------------------------------------------------------
// Library IPC
// ---------------------------------------------------------------------------

function getItemOrThrow(id: string): CaptureItem {
  const item = store.getItem(id);
  if (!item) throw new Error('That capture is no longer in your library.');
  if (!fs.existsSync(item.filePath)) throw new Error('The capture file could not be found on disk.');
  return item;
}

ipcMain.handle('library:rename', (_event, id: string, rawName: string) => {
  const name = String(rawName ?? '').trim().slice(0, 120);
  if (!name) return null;
  const updated = store.updateItem(id, { name, updatedAt: new Date().toISOString() });
  if (updated) broadcastLibrary();
  return updated ?? null;
});

ipcMain.handle('library:delete', (_event, id: string) => {
  const removed = store.removeItem(id);
  if (!removed) return;
  for (const file of [removed.filePath, removed.thumbPath]) {
    try {
      fs.rmSync(file, { force: true });
    } catch {
      // best effort
    }
  }
  broadcastLibrary();
});

ipcMain.handle('library:toggleFavorite', (_event, id: string) => {
  const item = store.getItem(id);
  if (!item) return null;
  const updated = store.updateItem(id, { favorite: !item.favorite, updatedAt: new Date().toISOString() });
  if (updated) broadcastLibrary();
  return updated ?? null;
});

ipcMain.handle('library:copyImage', async (_event, id: string) => {
  try {
    const item = getItemOrThrow(id);
    const image = nativeImage.createFromPath(item.filePath);
    if (image.isEmpty()) return false;
    return await writeImageToClipboard(image);
  } catch {
    return false;
  }
});

ipcMain.handle('library:saveAs', async (_event, id: string) => {
  const item = getItemOrThrow(id);
  const ext = item.format === 'png' ? 'png' : 'jpg';
  const suggested = item.name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'capture';
  const options: Electron.SaveDialogOptions = {
    title: 'Save a copy',
    defaultPath: path.join(app.getPath('pictures'), `${suggested}.${ext}`),
    filters: [
      { name: 'PNG image', extensions: ['png'] },
      { name: 'JPEG image', extensions: ['jpg', 'jpeg'] },
    ],
  };
  const result =
    mainWindow && !mainWindow.isDestroyed()
      ? await dialog.showSaveDialog(mainWindow, options)
      : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) return { ok: false, cancelled: true };
  const image = nativeImage.createFromPath(item.filePath);
  if (image.isEmpty()) throw new Error('The capture file could not be read.');
  const targetExt = path.extname(result.filePath).toLowerCase();
  const format: OutputFormat = targetExt === '.jpg' || targetExt === '.jpeg' ? 'jpeg' : 'png';
  const finalPath = path.extname(result.filePath) ? result.filePath : `${result.filePath}.${format === 'png' ? 'png' : 'jpg'}`;
  writeImageFile(image, finalPath, format, store.settings.jpegQuality);
  return { ok: true, path: finalPath };
});

ipcMain.handle('library:reveal', (_event, id: string) => {
  try {
    const item = getItemOrThrow(id);
    shell.showItemInFolder(item.filePath);
  } catch {
    // ignore
  }
});

ipcMain.handle('library:read', (_event, id: string): ReadCaptureResult => {
  const item = getItemOrThrow(id);
  const data = fs.readFileSync(item.filePath);
  const mime = item.filePath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
  return { item, dataUrl: `data:${mime};base64,${data.toString('base64')}` };
});

ipcMain.handle('library:saveEdited', (_event, request: SaveEditedRequest): CaptureItem => {
  const item = getItemOrThrow(request.id);
  const buffer = Buffer.from(request.bytes);
  if (buffer.length === 0) throw new Error('Nothing to save.');
  const image = nativeImage.createFromBuffer(buffer);
  if (image.isEmpty()) throw new Error('The edited image could not be encoded.');
  const size = image.getSize();
  writeImageFile(image, item.filePath, item.format, 95);
  fs.mkdirSync(path.dirname(item.thumbPath), { recursive: true });
  fs.writeFileSync(item.thumbPath, makeThumb(image).toPNG());
  const updated = store.updateItem(item.id, {
    width: size.width,
    height: size.height,
    sizeBytes: fs.statSync(item.filePath).size,
    updatedAt: new Date().toISOString(),
    hasEdits: true,
  });
  if (!updated) throw new Error('That capture is no longer in your library.');
  broadcastLibrary();
  return updated;
});

ipcMain.handle('library:copyImageBytes', async (_event, bytes: Uint8Array) => {
  try {
    const image = nativeImage.createFromBuffer(Buffer.from(bytes));
    if (image.isEmpty()) return false;
    return await writeImageToClipboard(image);
  } catch {
    return false;
  }
});

async function importFilePaths(filePaths: string[]): Promise<ImportResult> {
  const result: ImportResult = { items: [], errors: [] };
  const settings = store.settings;
  for (const raw of filePaths) {
    const filePath = String(raw ?? '');
    try {
      if (!filePath) continue;
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) continue;
      const ext = path.extname(filePath).toLowerCase();
      if (!['.png', '.jpg', '.jpeg'].includes(ext)) {
        result.errors.push(`${path.basename(filePath)} is not a PNG or JPEG image.`);
        continue;
      }
      const image = nativeImage.createFromPath(filePath);
      if (image.isEmpty()) {
        result.errors.push(`${path.basename(filePath)} could not be read as an image.`);
        continue;
      }
      const base = path.basename(filePath, ext);
      const format: OutputFormat = ext === '.png' ? 'png' : 'jpeg';
      const target = uniquePath(settings.libraryDir, base, format === 'png' ? 'png' : 'jpg');
      const size = image.getSize();
      writeImageFile(image, target, format, 95);
      const id = crypto.randomUUID();
      const thumbPath = path.join(settings.libraryDir, '.thumbs', `${id}.png`);
      fs.mkdirSync(path.dirname(thumbPath), { recursive: true });
      fs.writeFileSync(thumbPath, makeThumb(image).toPNG());
      const nowIso = new Date().toISOString();
      const item: CaptureItem = {
        id,
        name: base,
        filePath: target,
        thumbPath,
        width: size.width,
        height: size.height,
        format,
        source: 'import',
        sizeBytes: fs.statSync(target).size,
        createdAt: nowIso,
        updatedAt: nowIso,
        favorite: false,
        hasEdits: false,
      };
      store.addItem(item);
      result.items.push(item);
    } catch (error) {
      result.errors.push(`${path.basename(filePath || 'file')}: ${errorMessage(error)}`);
    }
  }
  if (result.items.length > 0) broadcastLibrary();
  return result;
}

ipcMain.handle('library:importDialog', async (): Promise<ImportResult> => {
  const options: Electron.OpenDialogOptions = {
    title: 'Import images',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg'] }],
  };
  const result =
    mainWindow && !mainWindow.isDestroyed()
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
  if (result.canceled) return { items: [], errors: [] };
  return importFilePaths(result.filePaths);
});

ipcMain.handle('library:importPaths', async (_event, paths: string[]): Promise<ImportResult> => {
  if (!Array.isArray(paths)) return { items: [], errors: [] };
  return importFilePaths(paths);
});

ipcMain.handle('library:importClipboard', async (): Promise<ImportClipboardResult> => {
  const image = await readImageFromClipboard();
  if (!image || image.isEmpty()) return { item: null, empty: true };
  try {
    const size = image.getSize();
    if (size.width < 1 || size.height < 1) return { item: null, empty: true };
    const item = persistCapture(image, {
      source: 'clipboard',
      copyToClipboard: false,
      name: `Pasted image ${new Intl.DateTimeFormat(undefined, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date())}`,
    });
    return { item };
  } catch (error) {
    return { item: null, error: errorMessage(error) };
  }
});

// ---------------------------------------------------------------------------
// Settings, auto-start, tray, shortcuts
// ---------------------------------------------------------------------------

function sanitizeIncomingSettings(next: Settings, current: Settings): Settings {
  const shortcuts = { ...DEFAULT_SHORTCUTS };
  if (next.shortcuts) {
    for (const key of Object.keys(shortcuts) as Array<keyof typeof shortcuts>) {
      const value = next.shortcuts[key];
      if (typeof value === 'string') shortcuts[key] = value.trim().slice(0, 80);
    }
  }
  return {
    outputFormat: next.outputFormat === 'jpeg' ? 'jpeg' : 'png',
    jpegQuality: Math.min(100, Math.max(50, Math.round(Number(next.jpegQuality) || 92))),
    copyToClipboard: Boolean(next.copyToClipboard),
    openEditorAfterCapture: Boolean(next.openEditorAfterCapture),
    closeToTray: Boolean(next.closeToTray),
    launchAtStartup: Boolean(next.launchAtStartup),
    checkForUpdates: next.checkForUpdates !== false,
    delayedSeconds: Math.min(20, Math.max(1, Math.round(Number(next.delayedSeconds) || 3))),
    libraryDir: current.libraryDir,
    shortcuts,
  };
}

function autoStartEnvironment(): AutoStartEnvironment {
  return {
    platform: process.platform,
    homeDir: os.homedir(),
    isPackaged: app.isPackaged,
    execPath: process.execPath,
    appPath: app.getAppPath(),
    appImagePath: process.env.APPIMAGE || undefined,
    portableExecutableFile: process.env.PORTABLE_EXECUTABLE_FILE || undefined,
    appName: APP_NAME,
    iconPath: assetPath('icon-256.png'),
  };
}

function applyAutoStart(enabled: boolean): AutoStartResult {
  const result = applyAutoStartSetting(enabled, autoStartEnvironment(), (settings) =>
    app.setLoginItemSettings(settings),
  );
  if (!result.ok) {
    console.error('[autostart] Could not update startup setting:', result.error);
  }
  return result;
}

ipcMain.handle('settings:update', (_event, incoming: Settings): ShortcutUpdateResult => {
  if (!incoming || typeof incoming !== 'object') {
    return { settings: store.settings, shortcutErrors, error: 'Invalid settings payload.' };
  }
  const current = store.settings;
  const next = sanitizeIncomingSettings(incoming, current);
  let startupError: string | undefined;
  if (next.launchAtStartup !== current.launchAtStartup) {
    const result = applyAutoStart(next.launchAtStartup);
    if (!result.ok) {
      // Keep the previous state so the toggle reflects reality, and surface the
      // reason through the Settings page instead of failing silently.
      next.launchAtStartup = current.launchAtStartup;
      startupError = `Could not update auto-start: ${result.error ?? 'unknown error'}`;
    }
  }
  store.setSettings(next);
  shortcutErrors = registerShortcuts(next, shortcutHandlers);
  refreshTrayMenu();
  broadcastSettings();
  return {
    settings: store.settings,
    shortcutErrors,
    ...(startupError ? { error: startupError } : {}),
  };
});

async function chooseLibraryFolder(): Promise<FolderResult | null> {
  const oldDir = store.settings.libraryDir;
  const options: Electron.OpenDialogOptions = {
    title: 'Choose a captures folder',
    defaultPath: oldDir,
    properties: ['openDirectory', 'createDirectory'],
  };
  const picked =
    mainWindow && !mainWindow.isDestroyed()
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
  if (picked.canceled || picked.filePaths.length === 0) return null;
  const newDir = path.resolve(picked.filePaths[0]);
  if (newDir === path.resolve(oldDir)) return { libraryDir: newDir, migrated: false };

  fs.mkdirSync(newDir, { recursive: true });
  fs.mkdirSync(path.join(newDir, '.thumbs'), { recursive: true });
  const movedFiles: Array<{ oldFile: string; newFile: string }> = [];
  const oldThumbDir = path.join(oldDir, '.thumbs');

  for (const item of [...store.items]) {
    try {
      const ext = path.extname(item.filePath);
      const base = path.basename(item.filePath, ext);
      const newFile = uniquePath(newDir, base, ext.replace('.', ''));
      fs.copyFileSync(item.filePath, newFile);
      const newThumb = path.join(newDir, '.thumbs', `${item.id}.png`);
      if (fs.existsSync(item.thumbPath)) {
        fs.copyFileSync(item.thumbPath, newThumb);
      } else {
        const image = nativeImage.createFromPath(newFile);
        if (!image.isEmpty()) fs.writeFileSync(newThumb, makeThumb(image).toPNG());
      }
      movedFiles.push({ oldFile: item.filePath, newFile });
      store.updateItem(item.id, { filePath: newFile, thumbPath: newThumb });
    } catch (error) {
      console.error('[library] Could not move capture to the new folder:', error);
    }
  }

  const nextSettings: Settings = { ...store.settings, libraryDir: newDir };
  store.setSettings(nextSettings);
  for (const { oldFile } of movedFiles) {
    try {
      fs.rmSync(oldFile, { force: true });
    } catch {
      // best effort
    }
  }
  try {
    if (fs.existsSync(oldThumbDir) && fs.readdirSync(oldThumbDir).length === 0) fs.rmdirSync(oldThumbDir);
  } catch {
    // ignore
  }
  broadcastLibrary();
  broadcastSettings();
  return { libraryDir: newDir, migrated: movedFiles.length > 0 };
}

ipcMain.handle('settings:chooseFolder', async () => chooseLibraryFolder());

function refreshTrayMenu() {
  if (!tray) return;
  const s = store.settings.shortcuts;
  const menu = Menu.buildFromTemplate([
    { label: 'Open SnapShelf', accelerator: s.openWorkspace || undefined, click: () => showMain() },
    { type: 'separator' },
    {
      label: 'Capture region',
      accelerator: s.captureRegion || undefined,
      click: () => void runShortcutCapture('region'),
    },
    {
      label: 'Capture window…',
      accelerator: s.captureWindow || undefined,
      click: () => void runShortcutCapture('window'),
    },
    {
      label: 'Capture full screen',
      accelerator: s.captureFullScreen || undefined,
      click: () => void runShortcutCapture('fullscreen'),
    },
    {
      label: 'Scrolling capture',
      accelerator: s.captureScrolling || undefined,
      click: () => void runShortcutCapture('scrolling'),
    },
    {
      label: 'Delayed capture',
      accelerator: s.captureDelayed || undefined,
      click: () => void runShortcutCapture('delayed'),
    },
    {
      label: 'Capture previous region',
      accelerator: s.capturePrevious || undefined,
      enabled: Boolean(store.lastRegion),
      click: () => void runShortcutCapture('previous'),
    },
    { type: 'separator' },
    { label: 'Settings…', click: () => showMain('/settings') },
    {
      label: 'Open captures folder',
      click: () => void shell.openPath(store.settings.libraryDir),
    },
    { type: 'separator' },
    {
      label: 'Quit SnapShelf',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function loadTrayIcon(): NativeImage {
  const icon = nativeImage.createFromPath(assetPath('tray.png'));
  if (!icon.isEmpty()) return icon;
  // Fall back to the full app icon if the dedicated tray image is missing so
  // the tray still gets a visible icon; if that fails too, createTray() treats
  // the tray as unavailable instead of showing an invisible placeholder.
  const fallback = nativeImage.createFromPath(assetPath('icon-256.png'));
  if (!fallback.isEmpty()) return fallback.resize({ width: 32, height: 32 });
  throw new Error('Tray icon asset is missing or unreadable.');
}

function createTray() {
  if (DISABLE_TRAY) return;
  try {
    const icon = loadTrayIcon();
    tray = new Tray(icon);
    tray.setToolTip(`${APP_NAME} — capture, polish, share`);
    refreshTrayMenu();
    tray.on('click', () => toggleMainWindow());
    tray.on('double-click', () => showMain());
  } catch (error) {
    console.error('[tray] Could not create tray icon:', error);
    tray = null;
  }
}

// ---------------------------------------------------------------------------
// Misc IPC and protocol
// ---------------------------------------------------------------------------

ipcMain.handle('app:bootstrap', (): Bootstrap => {
  return {
    items: store.sortedItems(),
    settings: store.settings,
    version: app.getVersion(),
    platform: process.platform,
    hasLastRegion: Boolean(store.lastRegion),
    shortcutErrors,
    isPackaged: app.isPackaged,
  };
});

ipcMain.handle('app:openLibraryFolder', async () => {
  await shell.openPath(store.settings.libraryDir);
});

const UPDATE_CACHE_MS = 10 * 60 * 1000;
let cachedUpdate: { fetchedAt: number; status: UpdateStatus } | null = null;
let activeUpdateInstall: Promise<UpdateInstallResult> | null = null;
let pendingAfterQuit: (() => void) | null = null;

function currentPackageKind(): UpdatePackageKind {
  const override = process.env.SNAPSHELF_PACKAGE_KIND;
  if (
    override === 'appimage' ||
    override === 'deb' ||
    override === 'nsis' ||
    override === 'portable' ||
    override === 'dev' ||
    override === 'unknown'
  ) {
    return override;
  }
  if (!app.isPackaged) return 'dev';
  if (process.platform === 'linux') return process.env.APPIMAGE ? 'appimage' : 'deb';
  if (process.platform === 'win32') return process.env.PORTABLE_EXECUTABLE_FILE ? 'portable' : 'nsis';
  return 'unknown';
}

async function checkForUpdatesInMain(force: boolean): Promise<UpdateStatus> {
  const currentVersion = app.getVersion();
  const packageKind = currentPackageKind();
  if (process.env.SNAPSHELF_DISABLE_UPDATE_CHECK === '1') {
    return updateFailureStatus(currentVersion, 'Update checks are disabled.', packageKind);
  }
  if (!force && cachedUpdate && Date.now() - cachedUpdate.fetchedAt < UPDATE_CACHE_MS) {
    return cachedUpdate.status;
  }
  const status = await fetchUpdateStatus(currentVersion, {
    url: process.env.SNAPSHELF_UPDATE_FEED_URL || undefined,
    packageKind,
  });
  if (!status.error) cachedUpdate = { fetchedAt: Date.now(), status };
  return status;
}

ipcMain.handle('updates:check', async (_event, force = false): Promise<UpdateStatus> =>
  checkForUpdatesInMain(Boolean(force)),
);

ipcMain.handle('updates:openRelease', async (_event, url: unknown) => {
  if (!isAllowedReleaseUrl(url)) {
    throw new Error('Blocked a link that is not a SnapShelf release page.');
  }
  await shell.openExternal(url);
});

function sendUpdateProgress(progress: UpdateInstallProgress) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updates:progress', progress);
  }
}

function uniqueDownloadPath(dir: string, filename: string): string {
  const initial = path.join(dir, filename);
  if (!fs.existsSync(initial)) return initial;
  const ext = path.extname(filename);
  const base = path.basename(filename, ext);
  let i = 2;
  let candidate = path.join(dir, `${base}-${i}${ext}`);
  while (fs.existsSync(candidate)) {
    i += 1;
    candidate = path.join(dir, `${base}-${i}${ext}`);
  }
  return candidate;
}

interface UpdateTarget {
  finalPath: string;
  partPath: string;
  replaceAppImage: boolean;
}

function resolveUpdateTarget(kind: UpdatePackageKind, filename: string): UpdateTarget {
  if (kind === 'appimage' && process.env.APPIMAGE) {
    try {
      const appImagePath = fs.realpathSync(process.env.APPIMAGE);
      const dir = path.dirname(appImagePath);
      fs.accessSync(dir, fs.constants.W_OK);
      return {
        finalPath: appImagePath,
        partPath: path.join(dir, `.${path.basename(appImagePath)}.update-${process.pid}.part`),
        replaceAppImage: true,
      };
    } catch {
      // Fall through to the Downloads folder when the AppImage location is read-only.
    }
  }
  const downloads = app.getPath('downloads');
  fs.mkdirSync(downloads, { recursive: true });
  const finalPath = uniqueDownloadPath(downloads, filename);
  return {
    finalPath,
    partPath: `${finalPath}.part-${process.pid}`,
    replaceAppImage: false,
  };
}

async function installUpdateInMain(): Promise<UpdateInstallResult> {
  if (activeUpdateInstall) return activeUpdateInstall;
  const task = (async (): Promise<UpdateInstallResult> => {
    let partPath: string | null = null;
    let target: UpdateTarget | null = null;
    try {
      const status = await checkForUpdatesInMain(false);
      if (
        !status.updateAvailable ||
        !status.latestVersion ||
        !status.downloadUrl ||
        !status.downloadName
      ) {
        return {
          ok: false,
          error:
            status.error ??
            'No one-click update package is available for this build. Open the release page to download it.',
        };
      }
      const filename = safeUpdateFilename(status.downloadName);
      target = resolveUpdateTarget(status.packageKind, filename);
      partPath = target.partPath;
      sendUpdateProgress({
        state: 'downloading',
        percent: 0,
        downloadedBytes: 0,
        totalBytes: status.downloadSize,
        message: `Downloading SnapShelf ${status.latestVersion}…`,
      });
      await downloadUpdateFile({
        url: status.downloadUrl,
        destinationPartPath: target.partPath,
        expectedSize: status.downloadSize,
        userAgent: `SnapShelf/${app.getVersion()}`,
        onProgress: (progress) => {
          sendUpdateProgress({
            state: 'downloading',
            percent: progress.percent,
            downloadedBytes: progress.downloadedBytes,
            totalBytes: progress.totalBytes,
            message: `Downloading SnapShelf ${status.latestVersion}… ${progress.percent}%`,
          });
        },
      });

      const finishAtomicMove = () => {
        if (!target) throw new Error('Update target was not resolved.');
        // On Linux, rename() atomically replaces an existing AppImage. Other
        // targets use a unique path in Downloads that does not exist yet.
        fs.renameSync(target.partPath, target.finalPath);
        if (process.platform !== 'win32') fs.chmodSync(target.finalPath, 0o755);
        partPath = null;
      };

      if (status.packageKind === 'appimage' && target.replaceAppImage) {
        sendUpdateProgress({
          state: 'installing',
          percent: 100,
          downloadedBytes: status.downloadSize ?? 0,
          totalBytes: status.downloadSize,
          message: `Installing SnapShelf ${status.latestVersion} and restarting…`,
        });
        finishAtomicMove();
        const newAppImage = target.finalPath;
        pendingAfterQuit = () => {
          // Wait until this process has released the single-instance lock, then
          // launch the freshly replaced AppImage.
          const child = spawn(
            '/bin/sh',
            [
              '-c',
              'while kill -0 "$2" 2>/dev/null; do sleep 0.2; done; exec "$1"',
              'snapshelf-relaunch',
              newAppImage,
              String(process.pid),
            ],
            { detached: true, stdio: 'ignore' },
          );
          child.unref();
        };
        setTimeout(() => {
          isQuitting = true;
          app.quit();
        }, 700);
        return {
          ok: true,
          action: 'restarting',
          filePath: newAppImage,
          message: `Restarting with SnapShelf ${status.latestVersion}…`,
        };
      }

      finishAtomicMove();
      if (status.packageKind === 'nsis') {
        sendUpdateProgress({
          state: 'installing',
          percent: 100,
          downloadedBytes: status.downloadSize ?? 0,
          totalBytes: status.downloadSize,
          message: `Opening the SnapShelf ${status.latestVersion} installer…`,
        });
        const installerPath = target.finalPath;
        pendingAfterQuit = () => {
          const child = spawn(installerPath, [], { detached: true, stdio: 'ignore' });
          child.unref();
        };
        setTimeout(() => {
          isQuitting = true;
          app.quit();
        }, 700);
        return {
          ok: true,
          action: 'installer-launched',
          filePath: installerPath,
          message: `Opening the SnapShelf ${status.latestVersion} installer…`,
        };
      }

      shell.showItemInFolder(target.finalPath);
      if (status.packageKind === 'deb') {
        return {
          ok: true,
          action: 'downloaded',
          filePath: target.finalPath,
          message: `Downloaded SnapShelf ${status.latestVersion}. Open the .deb file to finish installing.`,
        };
      }
      if (status.packageKind === 'portable') {
        return {
          ok: true,
          action: 'downloaded',
          filePath: target.finalPath,
          message: `Downloaded SnapShelf ${status.latestVersion}. Quit SnapShelf, then replace your portable exe with the new file.`,
        };
      }
      return {
        ok: true,
        action: 'downloaded',
        filePath: target.finalPath,
        message: `Downloaded SnapShelf ${status.latestVersion} to your Downloads folder.`,
      };
    } catch (error) {
      if (partPath) {
        try {
          fs.rmSync(partPath, { force: true });
        } catch {
          // ignore cleanup errors
        }
      }
      const message = errorMessage(error);
      sendUpdateProgress({
        state: 'error',
        percent: 0,
        downloadedBytes: 0,
        totalBytes: null,
        message,
      });
      return { ok: false, error: message };
    } finally {
      activeUpdateInstall = null;
    }
  })();
  activeUpdateInstall = task;
  return task;
}

ipcMain.handle('updates:install', async (): Promise<UpdateInstallResult> => installUpdateInMain());

ipcMain.handle('app:copyText', async (_event, text: string) => {
  try {
    await clipboard.writeText(String(text ?? ''));
  } catch (error) {
    console.error('[clipboard] Could not copy text:', error);
  }
});

ipcMain.handle('app:focusMain', () => {
  showMain();
});

ipcMain.handle('window:setChrome', (_event, theme: 'light' | 'dark') => {
  setMainChrome(theme === 'dark' ? 'dark' : 'light');
});

function registerSnapFileProtocol() {
  protocol.handle('snapfile', async (request) => {
    try {
      const file = new URL(request.url).searchParams.get('path');
      if (!file) return new Response('Bad request', { status: 400 });
      const roots = [tempRoot, store.settings.libraryDir];
      if (!roots.some((root) => isInside(root, file))) {
        return new Response('Forbidden', { status: 403 });
      }
      if (!fs.existsSync(file)) return new Response('Not found', { status: 404 });
      return await net.fetch(pathToFileURL(file).toString());
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (app.isReady()) showMain('/');
  });

  app.whenReady().then(async () => {
    tempRoot = process.env.SNAPSHELF_TEMP_DIR || path.join(app.getPath('temp'), 'snapshelf-captures');
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // old temporary files may be locked; ignore
    }
    fs.mkdirSync(path.join(tempRoot, 'sessions'), { recursive: true });
    fs.mkdirSync(path.join(tempRoot, 'scrolling'), { recursive: true });

    const defaultLibraryDir = path.join(app.getPath('pictures'), APP_NAME);
    store = new Store(app.getPath('userData'), defaultLibraryDir);
    store.ensureLibraryDirs();
    registerSnapFileProtocol();

    shortcutErrors = registerShortcuts(store.settings, shortcutHandlers);
    if (store.settings.launchAtStartup) applyAutoStart(true);
    createTray();

    // A login-launched instance stays out of the way only when a tray icon is
    // actually available to bring it back; otherwise show the window.
    const startHidden = process.argv.includes('--hidden') && !DISABLE_TRAY && tray !== null;
    createMainWindow(!startHidden, '/');
  });

  app.on('activate', () => {
    showMain();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (scrollingSession) cleanupDir(scrollingSession.previewDir);
    if (overlaySession) cleanupDir(overlaySession.tempDir);
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    cleanupDir(tempRoot);
    const launchAfterQuit = pendingAfterQuit;
    pendingAfterQuit = null;
    if (launchAfterQuit) {
      try {
        launchAfterQuit();
      } catch (error) {
        console.error('[updates] Could not launch the update after quitting:', error);
      }
    }
  });

  app.on('window-all-closed', () => {
    // SnapShelf stays available in the tray until the user quits explicitly.
    if (isQuitting || DISABLE_TRAY) app.quit();
  });
}
