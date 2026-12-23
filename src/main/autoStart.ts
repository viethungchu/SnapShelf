import fs from 'node:fs';
import path from 'node:path';

export const LINUX_AUTOSTART_FILENAME = 'snapshelf.desktop';

export interface AutoStartEnvironment {
  platform: NodeJS.Platform;
  homeDir: string;
  isPackaged: boolean;
  execPath: string;
  appPath: string;
  appImagePath?: string;
  portableExecutableFile?: string;
  appName: string;
  iconPath: string;
}

export interface LoginItemSettings {
  openAtLogin: boolean;
  path: string;
  args: string[];
}

export interface AutoStartResult {
  ok: boolean;
  error?: string;
}

/** XDG autostart file for the current user (Linux). */
export function linuxAutostartFile(homeDir: string): string {
  return path.join(homeDir, '.config', 'autostart', LINUX_AUTOSTART_FILENAME);
}

function quoteDesktopArg(value: string): string {
  // Desktop Entry spec: inside a double-quoted Exec argument, escape
  // backslash, double quote, backtick and dollar sign.
  return `"${value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/`/g, '\\`')
    .replace(/\$/g, '\\$')}"`;
}

/**
 * Builds the XDG autostart .desktop entry used on Linux.
 *
 * - Installed deb/rpm builds launch the installed executable.
 * - AppImage builds launch the .AppImage file itself (its mount path changes
 *   every run, so process.execPath must not be used).
 * - Development builds launch Electron with the repository path.
 * Every variant passes --hidden so the app starts quietly in the tray.
 */
export function buildLinuxDesktopEntry(env: AutoStartEnvironment): string {
  let command: string[];
  if (env.isPackaged) {
    command = env.appImagePath
      ? [env.appImagePath, '--hidden']
      : [env.execPath, '--hidden'];
  } else {
    command = [env.execPath, env.appPath, '--hidden'];
  }
  const execLine = command.map(quoteDesktopArg).join(' ');
  return [
    '[Desktop Entry]',
    'Type=Application',
    `Name=${env.appName}`,
    'Comment=Capture, polish and share screenshots',
    `Exec=${execLine}`,
    `Icon=${env.iconPath}`,
    'Terminal=false',
    'Categories=Graphics;Utility;',
    'StartupNotify=false',
    'X-GNOME-Autostart-enabled=true',
    '',
  ].join('\n');
}

/**
 * Builds the login item registered with app.setLoginItemSettings on Windows.
 *
 * Portable builds run from a temporary extraction directory, so registering
 * process.execPath would break after the next launch; the stable portable
 * launcher path is exposed as PORTABLE_EXECUTABLE_FILE instead.
 */
export function buildWindowsLoginItem(env: AutoStartEnvironment): {
  path: string;
  args: string[];
} {
  const launchPath = env.portableExecutableFile || env.execPath;
  const args = env.isPackaged ? ['--hidden'] : [env.appPath, '--hidden'];
  return { path: launchPath, args };
}

/**
 * Enables or disables auto-start for the current platform. Linux writes or
 * removes the XDG autostart entry; Windows/macOS use Electron's login item API
 * through the supplied callback. Never throws: failures are returned so the
 * Settings page can surface them.
 */
export function applyAutoStart(
  enabled: boolean,
  env: AutoStartEnvironment,
  setLoginItemSettings: (settings: LoginItemSettings) => void,
): AutoStartResult {
  try {
    if (env.platform === 'linux') {
      const file = linuxAutostartFile(env.homeDir);
      if (!enabled) {
        fs.rmSync(file, { force: true });
        return { ok: true };
      }
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, buildLinuxDesktopEntry(env), { encoding: 'utf8', mode: 0o644 });
      return { ok: true };
    }

    if (env.platform === 'win32' || env.platform === 'darwin') {
      const item = buildWindowsLoginItem(env);
      setLoginItemSettings({ openAtLogin: enabled, path: item.path, args: item.args });
      return { ok: true };
    }

    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
