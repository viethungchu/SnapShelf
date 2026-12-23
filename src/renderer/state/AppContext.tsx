import { createContext, useContext } from 'react';
import type {
  Bootstrap,
  CaptureItem,
  CaptureMode,
  Settings,
  ShortcutErrors,
  ToastMessage,
  UpdateInstallProgress,
  UpdateInstallResult,
  UpdateStatus,
} from '@shared/types';

export interface AppContextValue {
  bootstrap: Bootstrap;
  items: CaptureItem[];
  settings: Settings;
  shortcutErrors: ShortcutErrors;
  busyMode: CaptureMode | null;
  launchCapture: (mode: CaptureMode) => Promise<void>;
  toast: (message: string, tone?: ToastMessage['tone']) => void;
  navigateTo: (path: string) => void;
  updateStatus: UpdateStatus | null;
  updateChecking: boolean;
  updateBannerVisible: boolean;
  checkForUpdates: (force?: boolean) => Promise<UpdateStatus>;
  openReleasePage: (url?: string | null) => Promise<void>;
  dismissUpdate: () => void;
  updateProgress: UpdateInstallProgress | null;
  updateInstalling: boolean;
  installUpdate: () => Promise<UpdateInstallResult>;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppContext.Provider');
  return value;
}
