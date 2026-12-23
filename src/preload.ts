import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  Bootstrap,
  CaptureItem,
  CaptureMode,
  CaptureStartResult,
  FolderResult,
  ImportClipboardResult,
  ImportResult,
  OverlayInitPayload,
  OverlaySelectPayload,
  PickerInitPayload,
  ReadCaptureResult,
  SaveEditedRequest,
  ScrollingState,
  Settings,
  ShortcutErrors,
  ShortcutUpdateResult,
  SnapShelfApi,
  ToastMessage,
  Unsubscribe,
  UpdateInstallProgress,
  UpdateInstallResult,
  UpdateStatus,
} from './shared/types';

function subscribe<T>(channel: string, callback: (payload: T) => void): Unsubscribe {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: SnapShelfApi = {
  platform: process.platform,
  bootstrap: () => ipcRenderer.invoke('app:bootstrap') as Promise<Bootstrap>,
  onLibraryUpdated: (callback) => subscribe<CaptureItem[]>('library:updated', callback),
  onSettingsUpdated: (callback) =>
    subscribe<{ settings: Settings; shortcutErrors: ShortcutErrors }>('settings:updated', callback),
  onOpenEditor: (callback) => subscribe<string>('app:open-editor', callback),
  onNavigate: (callback) => subscribe<string>('app:navigate', callback),
  onToast: (callback) => subscribe<ToastMessage>('app:toast', callback),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  capture: {
    start: (mode: CaptureMode) => ipcRenderer.invoke('capture:start', mode) as Promise<CaptureStartResult>,
  },
  overlay: {
    onInit: (callback) => subscribe<OverlayInitPayload>('overlay:init', callback),
    ready: () => ipcRenderer.send('overlay:ready'),
    cancel: () => ipcRenderer.invoke('overlay:cancel') as Promise<void>,
    select: (payload: OverlaySelectPayload) => ipcRenderer.invoke('overlay:select', payload) as Promise<void>,
  },
  picker: {
    onInit: (callback) => subscribe<PickerInitPayload>('picker:init', callback),
    ready: () => ipcRenderer.send('picker:ready'),
    select: (sourceId: string) => ipcRenderer.invoke('picker:select', sourceId) as Promise<void>,
    refresh: () => ipcRenderer.invoke('picker:refresh') as Promise<void>,
    cancel: () => ipcRenderer.invoke('picker:cancel') as Promise<void>,
  },
  scrolling: {
    onState: (callback) => subscribe<ScrollingState>('scrolling:state', callback),
    ready: () => ipcRenderer.send('scrolling:ready'),
    next: () => ipcRenderer.invoke('scrolling:next') as Promise<void>,
    finish: () => ipcRenderer.invoke('scrolling:finish') as Promise<void>,
    cancel: () => ipcRenderer.invoke('scrolling:cancel') as Promise<void>,
  },
  library: {
    rename: (id, name) => ipcRenderer.invoke('library:rename', id, name) as Promise<CaptureItem | null>,
    delete: (id) => ipcRenderer.invoke('library:delete', id) as Promise<void>,
    toggleFavorite: (id) => ipcRenderer.invoke('library:toggleFavorite', id) as Promise<CaptureItem | null>,
    copyImage: (id) => ipcRenderer.invoke('library:copyImage', id) as Promise<boolean>,
    saveAs: (id) => ipcRenderer.invoke('library:saveAs', id) as Promise<{ ok: boolean; cancelled?: boolean; path?: string }>,
    reveal: (id) => ipcRenderer.invoke('library:reveal', id) as Promise<void>,
    read: (id) => ipcRenderer.invoke('library:read', id) as Promise<ReadCaptureResult>,
    saveEdited: (request: SaveEditedRequest) => ipcRenderer.invoke('library:saveEdited', request) as Promise<CaptureItem>,
    copyImageBytes: (bytes: Uint8Array) => ipcRenderer.invoke('library:copyImageBytes', bytes) as Promise<boolean>,
    importDialog: () => ipcRenderer.invoke('library:importDialog') as Promise<ImportResult>,
    importPaths: (paths: string[]) => ipcRenderer.invoke('library:importPaths', paths) as Promise<ImportResult>,
    importClipboard: () => ipcRenderer.invoke('library:importClipboard') as Promise<ImportClipboardResult>,
  },
  settings: {
    chooseFolder: () => ipcRenderer.invoke('settings:chooseFolder') as Promise<FolderResult | null>,
    update: (next: Settings) => ipcRenderer.invoke('settings:update', next) as Promise<ShortcutUpdateResult>,
  },
  updates: {
    check: (force = false) => ipcRenderer.invoke('updates:check', force) as Promise<UpdateStatus>,
    openRelease: (url: string) => ipcRenderer.invoke('updates:openRelease', url) as Promise<void>,
    install: () => ipcRenderer.invoke('updates:install') as Promise<UpdateInstallResult>,
    onProgress: (callback) => subscribe<UpdateInstallProgress>('updates:progress', callback),
  },
  app: {
    openLibraryFolder: () => ipcRenderer.invoke('app:openLibraryFolder') as Promise<void>,
    copyText: (text: string) => ipcRenderer.invoke('app:copyText', text) as Promise<void>,
    focusMain: () => ipcRenderer.invoke('app:focusMain') as Promise<void>,
  },
  window: {
    setChrome: (theme) => ipcRenderer.invoke('window:setChrome', theme) as Promise<void>,
  },
};

contextBridge.exposeInMainWorld('snapshelf', api);
