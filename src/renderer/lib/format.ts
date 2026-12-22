import type { CaptureSource } from '@shared/types';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits).replace(/\.0+$/, '')} ${units[unit]}`;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function relativeTime(iso: string): string {
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  if (Number.isNaN(diff)) return '';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date);
}

export const SOURCE_LABELS: Record<CaptureSource, string> = {
  region: 'Region',
  fullscreen: 'Full screen',
  window: 'Window',
  previous: 'Previous area',
  delayed: 'Delayed',
  scrolling: 'Scrolling',
  import: 'Imported',
  clipboard: 'Clipboard',
  edited: 'Edited',
};

export function sourceLabel(source: CaptureSource): string {
  return SOURCE_LABELS[source] ?? 'Capture';
}

export function shortcutParts(accelerator: string, platform: string): string[] {
  return accelerator
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      if (part === 'CommandOrControl' || part === 'CmdOrCtrl') return platform === 'darwin' ? '⌘' : 'Ctrl';
      if (part === 'Command' || part === 'Cmd') return platform === 'darwin' ? '⌘' : 'Win';
      if (part === 'Control' || part === 'Ctrl') return platform === 'darwin' ? '⌃' : 'Ctrl';
      if (part === 'Alt' || part === 'Option') return platform === 'darwin' ? '⌥' : 'Alt';
      if (part === 'Shift') return platform === 'darwin' ? '⇧' : 'Shift';
      if (part === 'Super' || part === 'Meta') return platform === 'darwin' ? '⌘' : 'Win';
      if (part === 'Return' || part === 'Enter') return '↵';
      if (part === 'Escape' || part === 'Esc') return 'Esc';
      if (part === 'PrintScreen') return 'PrtSc';
      return part.length === 1 ? part.toUpperCase() : part;
    });
}

export function formatFullDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function basename(filePath: string): string {
  const parts = filePath.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts[parts.length - 1] || filePath;
}

export function directoryLabel(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length <= 2) return filePath;
  return `…/${parts.slice(-2).join('/')}`;
}
