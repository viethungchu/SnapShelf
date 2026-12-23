export type OutputFormat = 'png' | 'jpeg';

export type CaptureSource =
  | 'region'
  | 'fullscreen'
  | 'window'
  | 'previous'
  | 'delayed'
  | 'scrolling'
  | 'import'
  | 'clipboard'
  | 'edited';

export interface CaptureItem {
  id: string;
  name: string;
  filePath: string;
  thumbPath: string;
  width: number;
  height: number;
  format: OutputFormat;
  source: CaptureSource;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  favorite: boolean;
  hasEdits: boolean;
}

export type ShortcutAction =
  | 'captureRegion'
  | 'captureFullScreen'
  | 'captureWindow'
  | 'captureScrolling'
  | 'captureDelayed'
  | 'capturePrevious'
  | 'openWorkspace';

export type ShortcutMap = Record<ShortcutAction, string>;
export type ShortcutErrors = Partial<Record<ShortcutAction, string>>;

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  captureRegion: 'CommandOrControl+Shift+1',
  captureFullScreen: 'CommandOrControl+Shift+2',
  captureWindow: 'CommandOrControl+Shift+3',
  captureScrolling: 'CommandOrControl+Shift+4',
  captureDelayed: 'CommandOrControl+Shift+5',
  capturePrevious: 'CommandOrControl+Shift+6',
  openWorkspace: 'CommandOrControl+Shift+0',
};

export const SHORTCUT_ACTION_ORDER: ShortcutAction[] = [
  'captureRegion',
  'captureFullScreen',
  'captureWindow',
  'captureScrolling',
  'captureDelayed',
  'capturePrevious',
  'openWorkspace',
];

export const SHORTCUT_ACTION_LABELS: Record<ShortcutAction, string> = {
  captureRegion: 'Capture region',
  captureFullScreen: 'Capture full screen',
  captureWindow: 'Capture window',
  captureScrolling: 'Scrolling capture',
  captureDelayed: 'Delayed capture',
  capturePrevious: 'Capture previous region',
  openWorkspace: 'Open SnapShelf',
};

export interface Settings {
  outputFormat: OutputFormat;
  jpegQuality: number;
  copyToClipboard: boolean;
  openEditorAfterCapture: boolean;
  closeToTray: boolean;
  launchAtStartup: boolean;
  checkForUpdates: boolean;
  delayedSeconds: number;
  libraryDir: string;
  shortcuts: ShortcutMap;
}

export interface Bootstrap {
  items: CaptureItem[];
  settings: Settings;
  version: string;
  platform: string;
  hasLastRegion: boolean;
  shortcutErrors: ShortcutErrors;
  isPackaged: boolean;
}

export type UpdatePackageKind = 'appimage' | 'deb' | 'nsis' | 'portable' | 'dev' | 'unknown';

export interface UpdateStatus {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  releaseUrl: string | null;
  releaseName: string | null;
  publishedAt: string | null;
  checkedAt: string;
  packageKind: UpdatePackageKind;
  downloadUrl: string | null;
  downloadName: string | null;
  downloadSize: number | null;
  error?: string;
}

export interface UpdateInstallProgress {
  state: 'idle' | 'downloading' | 'verifying' | 'installing' | 'ready' | 'error';
  percent: number;
  downloadedBytes: number;
  totalBytes: number | null;
  message: string;
}

export interface UpdateInstallResult {
  ok: boolean;
  action?: 'restarting' | 'installer-launched' | 'downloaded';
  filePath?: string;
  message?: string;
  error?: string;
}

export interface GitHubReleasePayload {
  tag_name?: unknown;
  name?: unknown;
  html_url?: unknown;
  published_at?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: unknown;
}

export interface ShortcutUpdateResult {
  settings: Settings;
  shortcutErrors: ShortcutErrors;
  error?: string;
}

export type CaptureMode = 'region' | 'fullscreen' | 'window' | 'scrolling' | 'delayed' | 'previous';

export interface CaptureStartResult {
  ok: boolean;
  cancelled?: boolean;
  error?: string;
}

export interface ToastMessage {
  message: string;
  tone: 'info' | 'success' | 'error';
}

export type OverlayMode = 'region' | 'scrolling' | 'delayed';

export interface OverlayInitPayload {
  displayId: string;
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  mode: OverlayMode;
  title: string;
}

export interface OverlaySelectPayload {
  displayId: string;
  full: boolean;
  rect?: { x: number; y: number; width: number; height: number };
}

export interface PickerSource {
  id: string;
  name: string;
  thumbnail: string;
  appIcon: string | null;
}

export interface PickerInitPayload {
  sources: PickerSource[];
}

export interface ScrollingState {
  count: number;
  width: number;
  height: number;
  previewUrl: string | null;
  busy: boolean;
  message: string;
  tone: 'info' | 'success' | 'error';
  regionLabel: string;
  maxHeightReached: boolean;
}

export interface SaveEditedRequest {
  id: string;
  bytes: Uint8Array;
  width: number;
  height: number;
}

export interface ReadCaptureResult {
  item: CaptureItem;
  dataUrl: string;
}

export interface ImportResult {
  items: CaptureItem[];
  errors: string[];
}

export interface ImportClipboardResult {
  item: CaptureItem | null;
  empty?: boolean;
  error?: string;
}

export interface FolderResult {
  libraryDir: string;
  migrated: boolean;
}

export type Unsubscribe = () => void;

export interface SnapShelfApi {
  platform: string;
  bootstrap(): Promise<Bootstrap>;
  onLibraryUpdated(callback: (items: CaptureItem[]) => void): Unsubscribe;
  onSettingsUpdated(
    callback: (payload: { settings: Settings; shortcutErrors: ShortcutErrors }) => void,
  ): Unsubscribe;
  onOpenEditor(callback: (id: string) => void): Unsubscribe;
  onNavigate(callback: (path: string) => void): Unsubscribe;
  onToast(callback: (toast: ToastMessage) => void): Unsubscribe;
  getPathForFile(file: File): string;
  capture: {
    start(mode: CaptureMode): Promise<CaptureStartResult>;
  };
  overlay: {
    onInit(callback: (payload: OverlayInitPayload) => void): Unsubscribe;
    ready(): void;
    cancel(): Promise<void>;
    select(payload: OverlaySelectPayload): Promise<void>;
  };
  picker: {
    onInit(callback: (payload: PickerInitPayload) => void): Unsubscribe;
    ready(): void;
    select(sourceId: string): Promise<void>;
    refresh(): Promise<void>;
    cancel(): Promise<void>;
  };
  scrolling: {
    onState(callback: (state: ScrollingState) => void): Unsubscribe;
    ready(): void;
    next(): Promise<void>;
    finish(): Promise<void>;
    cancel(): Promise<void>;
  };
  library: {
    rename(id: string, name: string): Promise<CaptureItem | null>;
    delete(id: string): Promise<void>;
    toggleFavorite(id: string): Promise<CaptureItem | null>;
    copyImage(id: string): Promise<boolean>;
    saveAs(id: string): Promise<{ ok: boolean; cancelled?: boolean; path?: string }>;
    reveal(id: string): Promise<void>;
    read(id: string): Promise<ReadCaptureResult>;
    saveEdited(request: SaveEditedRequest): Promise<CaptureItem>;
    copyImageBytes(bytes: Uint8Array): Promise<boolean>;
    importDialog(): Promise<ImportResult>;
    importPaths(paths: string[]): Promise<ImportResult>;
    importClipboard(): Promise<ImportClipboardResult>;
  };
  settings: {
    chooseFolder(): Promise<FolderResult | null>;
    update(next: Settings): Promise<ShortcutUpdateResult>;
  };
  updates: {
    check(force?: boolean): Promise<UpdateStatus>;
    openRelease(url: string): Promise<void>;
    install(): Promise<UpdateInstallResult>;
    onProgress(callback: (progress: UpdateInstallProgress) => void): Unsubscribe;
  };
  app: {
    openLibraryFolder(): Promise<void>;
    copyText(text: string): Promise<void>;
    focusMain(): Promise<void>;
  };
  window: {
    setChrome(theme: 'light' | 'dark'): Promise<void>;
  };
}

declare global {
  interface Window {
    snapshelf: SnapShelfApi;
  }
}
