import { globalShortcut } from 'electron';
import {
  SHORTCUT_ACTION_ORDER,
  type Settings,
  type ShortcutAction,
  type ShortcutErrors,
  type ShortcutMap,
} from '../shared/types';

export const SHORTCUT_ACTIONS: ShortcutAction[] = SHORTCUT_ACTION_ORDER;

export type ShortcutHandlers = Record<ShortcutAction, () => void>;

export function registerShortcuts(settings: Settings, handlers: ShortcutHandlers): ShortcutErrors {
  globalShortcut.unregisterAll();
  const errors: ShortcutErrors = {};
  const shortcuts: ShortcutMap = settings.shortcuts;
  const seen = new Map<string, ShortcutAction[]>();

  for (const action of SHORTCUT_ACTIONS) {
    const accelerator = (shortcuts[action] || '').trim();
    if (!accelerator) continue;
    const key = accelerator.toLowerCase().replace(/\s+/g, '');
    const list = seen.get(key) ?? [];
    list.push(action);
    seen.set(key, list);
  }

  for (const [, list] of seen) {
    if (list.length > 1) {
      for (const action of list) errors[action] = 'This shortcut is assigned more than once.';
    }
  }

  for (const action of SHORTCUT_ACTIONS) {
    if (errors[action]) continue;
    const accelerator = (shortcuts[action] || '').trim();
    if (!accelerator) continue;
    try {
      const ok = globalShortcut.register(accelerator, handlers[action]);
      if (!ok) {
        errors[action] = 'Unavailable — another application or the system is using this shortcut.';
      }
    } catch {
      errors[action] = 'This combination is not a valid shortcut.';
    }
  }

  return errors;
}
