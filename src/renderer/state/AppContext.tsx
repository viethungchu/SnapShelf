import { createContext, useContext } from 'react';
import type {
  Bootstrap,
  CaptureItem,
  CaptureMode,
  Settings,
  ShortcutErrors,
  ToastMessage,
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
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppContext.Provider');
  return value;
}
