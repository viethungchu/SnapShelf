import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SHORTCUTS, type CaptureItem, type Settings } from '../shared/types';

export { DEFAULT_SHORTCUTS };

export function defaultSettings(libraryDir: string): Settings {
  return {
    outputFormat: 'png',
    jpegQuality: 92,
    copyToClipboard: true,
    openEditorAfterCapture: true,
    closeToTray: true,
    launchAtStartup: false,
    checkForUpdates: true,
    delayedSeconds: 3,
    libraryDir,
    shortcuts: { ...DEFAULT_SHORTCUTS },
  };
}

export interface LastRegion {
  displayId: string;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
}

interface StoreData {
  version: number;
  settings: Settings;
  items: CaptureItem[];
  lastRegion: LastRegion | null;
}

function sanitizeSettings(raw: Partial<Settings> | undefined, fallback: Settings): Settings {
  const merged: Settings = {
    ...fallback,
    ...(raw ?? {}),
    shortcuts: { ...DEFAULT_SHORTCUTS, ...(raw?.shortcuts ?? {}) },
  };
  if (merged.outputFormat !== 'png' && merged.outputFormat !== 'jpeg') merged.outputFormat = 'png';
  merged.jpegQuality = Math.min(100, Math.max(50, Math.round(Number(merged.jpegQuality) || 92)));
  merged.delayedSeconds = Math.min(20, Math.max(1, Math.round(Number(merged.delayedSeconds) || 3)));
  merged.copyToClipboard = Boolean(merged.copyToClipboard);
  merged.openEditorAfterCapture = Boolean(merged.openEditorAfterCapture);
  merged.closeToTray = Boolean(merged.closeToTray);
  merged.launchAtStartup = Boolean(merged.launchAtStartup);
  merged.checkForUpdates = merged.checkForUpdates !== false;
  if (!merged.libraryDir) merged.libraryDir = fallback.libraryDir;
  return merged;
}

export class Store {
  readonly statePath: string;
  data: StoreData;

  constructor(
    userDataDir: string,
    defaultLibraryDir: string,
  ) {
    this.statePath = path.join(userDataDir, 'state.json');
    this.data = {
      version: 1,
      settings: defaultSettings(defaultLibraryDir),
      items: [],
      lastRegion: null,
    };
    this.load(defaultLibraryDir);
  }

  private load(defaultLibraryDir: string) {
    try {
      if (fs.existsSync(this.statePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf8')) as Partial<StoreData>;
        this.data.settings = sanitizeSettings(parsed.settings, defaultSettings(defaultLibraryDir));
        this.data.items = Array.isArray(parsed.items)
          ? parsed.items.filter((item) => item && typeof item.id === 'string' && typeof item.filePath === 'string')
          : [];
        this.data.lastRegion = parsed.lastRegion ?? null;
      }
    } catch (error) {
      console.error('[store] Could not read state, starting fresh:', error);
      this.data = {
        version: 1,
        settings: defaultSettings(defaultLibraryDir),
        items: [],
        lastRegion: null,
      };
    }
    // Drop entries whose files were removed outside the app.
    this.data.items = this.data.items.filter((item) => fs.existsSync(item.filePath));
    this.ensureLibraryDirs();
    this.save();
  }

  ensureLibraryDirs() {
    fs.mkdirSync(this.data.settings.libraryDir, { recursive: true });
    fs.mkdirSync(path.join(this.data.settings.libraryDir, '.thumbs'), { recursive: true });
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(this.statePath), { recursive: true });
      const temp = `${this.statePath}.${process.pid}.tmp`;
      fs.writeFileSync(temp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(temp, this.statePath);
    } catch (error) {
      console.error('[store] Failed to save state:', error);
    }
  }

  get settings(): Settings {
    return this.data.settings;
  }

  setSettings(next: Settings) {
    this.data.settings = next;
    this.ensureLibraryDirs();
    this.save();
  }

  get items(): CaptureItem[] {
    return this.data.items;
  }

  sortedItems(): CaptureItem[] {
    return [...this.data.items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  getItem(id: string): CaptureItem | undefined {
    return this.data.items.find((item) => item.id === id);
  }

  addItem(item: CaptureItem) {
    this.data.items.unshift(item);
    this.save();
  }

  updateItem(id: string, patch: Partial<CaptureItem>): CaptureItem | undefined {
    const index = this.data.items.findIndex((item) => item.id === id);
    if (index === -1) return undefined;
    this.data.items[index] = { ...this.data.items[index], ...patch };
    this.save();
    return this.data.items[index];
  }

  removeItem(id: string): CaptureItem | undefined {
    const index = this.data.items.findIndex((item) => item.id === id);
    if (index === -1) return undefined;
    const [removed] = this.data.items.splice(index, 1);
    this.save();
    return removed;
  }

  get lastRegion(): LastRegion | null {
    return this.data.lastRegion;
  }

  setLastRegion(region: LastRegion | null) {
    this.data.lastRegion = region;
    this.save();
  }
}
