import {
  AppWindow,
  History,
  Monitor,
  Repeat,
  Scan,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import type { CaptureMode, ShortcutAction } from '@shared/types';

export interface CaptureModeInfo {
  mode: CaptureMode;
  label: string;
  hint: string;
  description: string;
  icon: LucideIcon;
  shortcutAction: ShortcutAction;
  tone: 'coral' | 'blue' | 'violet' | 'green' | 'amber' | 'slate';
}

export const CAPTURE_MODES: CaptureModeInfo[] = [
  {
    mode: 'region',
    label: 'Region',
    hint: 'Drag any area',
    description: 'Freeze the screen and draw a box around exactly what you need.',
    icon: Scan,
    shortcutAction: 'captureRegion',
    tone: 'coral',
  },
  {
    mode: 'window',
    label: 'Window',
    hint: 'Pick a window',
    description: 'Choose any open window and capture it cleanly.',
    icon: AppWindow,
    shortcutAction: 'captureWindow',
    tone: 'blue',
  },
  {
    mode: 'fullscreen',
    label: 'Full screen',
    hint: 'Current display',
    description: 'Instantly grab the entire display under your pointer.',
    icon: Monitor,
    shortcutAction: 'captureFullScreen',
    tone: 'violet',
  },
  {
    mode: 'scrolling',
    label: 'Scrolling',
    hint: 'Stitch long pages',
    description: 'Capture a scrolling area frame by frame and stitch it into one tall image.',
    icon: Repeat,
    shortcutAction: 'captureScrolling',
    tone: 'green',
  },
  {
    mode: 'delayed',
    label: 'Delayed',
    hint: 'Head start',
    description: 'Choose an area, then get a countdown before the live screen is captured.',
    icon: Timer,
    shortcutAction: 'captureDelayed',
    tone: 'amber',
  },
  {
    mode: 'previous',
    label: 'Previous',
    hint: 'Same area again',
    description: 'Recapture the exact region you used last time.',
    icon: History,
    shortcutAction: 'capturePrevious',
    tone: 'slate',
  },
];

export function captureModeInfo(mode: CaptureMode): CaptureModeInfo {
  return CAPTURE_MODES.find((m) => m.mode === mode) ?? CAPTURE_MODES[0];
}
