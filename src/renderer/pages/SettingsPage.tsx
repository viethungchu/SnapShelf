import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  FolderInput,
  Download,
  FolderOpen,
  HardDrive,
  Info,
  Keyboard,
  Loader2,
  Power,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  DEFAULT_SHORTCUTS,
  SHORTCUT_ACTION_LABELS,
  SHORTCUT_ACTION_ORDER,
  type Settings,
  type ShortcutAction,
} from '@shared/types';
import { BrandMark } from '@/components/BrandMark';
import { Sidebar } from '@/components/Sidebar';
import { Topbar } from '@/components/Topbar';
import { UpdateBanner } from '@/components/UpdateBanner';
import { Kbd, Toggle } from '@/components/ui';
import { api, cx } from '@/lib/api';
import { formatBytes, shortcutParts } from '@/lib/format';
import { useApp } from '@/state/AppContext';

const SHORTCUT_DESCRIPTIONS: Record<ShortcutAction, string> = {
  captureRegion: 'Freeze the screen and drag out a region.',
  captureFullScreen: 'Instantly grab the display under your pointer.',
  captureWindow: 'Pick from the windows currently open.',
  captureScrolling: 'Select an area, then stitch frames into a long screenshot.',
  captureDelayed: 'Choose an area, then capture the live screen after a countdown.',
  capturePrevious: 'Recapture the exact region you used last time.',
  openWorkspace: 'Bring the SnapShelf library window to the front.',
};

const MODIFIER_KEYS = new Set([
  'Control',
  'Shift',
  'Alt',
  'Meta',
  'OS',
  'AltGraph',
  'CapsLock',
  'Fn',
  'FnLock',
]);

const CODE_KEYS: Record<string, string> = {
  Space: 'Space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Insert: 'Insert',
  Delete: 'Delete',
  Backspace: 'Backspace',
  Enter: 'Return',
  Tab: 'Tab',
  PrintScreen: 'PrintScreen',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
};

function acceleratorFromEvent(event: ReactKeyboardEvent): { accelerator?: string; error?: string } {
  const code = event.code || '';
  let main: string | undefined;
  if (/^Key[A-Z]$/.test(code)) main = code.slice(3);
  else if (/^Digit[0-9]$/.test(code)) main = code.slice(5);
  else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) main = code;
  else if (CODE_KEYS[code]) main = CODE_KEYS[code];
  else {
    const key = event.key;
    if (key.length === 1 && /[a-z0-9]/i.test(key)) main = key.toUpperCase();
    else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(key)) main = key;
    else if (key === 'PrintScreen') main = 'PrintScreen';
  }
  if (!main) return { error: 'That key cannot be used in a shortcut.' };

  const modifiers: string[] = [];
  if (event.ctrlKey || event.metaKey) modifiers.push('CommandOrControl');
  if (event.altKey) modifiers.push('Alt');
  if (event.shiftKey) modifiers.push('Shift');

  const modifierOptional = /^F([1-9]|1[0-9]|2[0-4])$/.test(main) || main === 'PrintScreen';
  if (modifiers.length === 0 && !modifierOptional) {
    return { error: 'Hold Ctrl, Alt, or Shift together with a letter, number, or function key.' };
  }
  return { accelerator: [...modifiers, main].join('+') };
}

function HotkeyInput({
  value,
  onChange,
  error,
  platform,
  label,
}: {
  value: string;
  onChange: (next: string) => void;
  error?: string;
  platform: string;
  label: string;
}) {
  const [recording, setRecording] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const parts = shortcutParts(value, platform);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!recording) return;
    if (MODIFIER_KEYS.has(event.key)) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      setRecording(false);
      setHint(null);
      return;
    }
    const result = acceleratorFromEvent(event);
    if (result.error) {
      setHint(result.error);
      return;
    }
    if (result.accelerator) onChange(result.accelerator);
    setRecording(false);
    setHint(null);
  };

  return (
    <div className="hotkey-field">
      <div
        ref={ref}
        className={cx('hotkey-input', recording && 'is-recording', error && 'has-error')}
        role="button"
        tabIndex={0}
        aria-label={`${label} shortcut. ${value ? value : 'Not set'}. Click to record.`}
        onClick={() => {
          setRecording(true);
          setHint(null);
          ref.current?.focus();
        }}
        onBlur={() => setRecording(false)}
        onKeyDown={handleKeyDown}
      >
        {recording ? (
          <span className="hotkey-recording">
            <span className="recording-dot" />
            Press shortcut… <em>Esc cancels</em>
          </span>
        ) : parts.length > 0 ? (
          <span className="hotkey-keys">
            {parts.map((part, index) => (
              <Kbd key={`${part}-${index}`}>{part}</Kbd>
            ))}
          </span>
        ) : (
          <span className="hotkey-empty">Not set — click to record</span>
        )}
        {!recording && value ? (
          <button
            type="button"
            className="hotkey-clear"
            aria-label={`Clear ${label} shortcut`}
            title="Clear shortcut"
            onClick={(event) => {
              event.stopPropagation();
              onChange('');
            }}
          >
            <X size={13} />
          </button>
        ) : null}
      </div>
      {hint ? <p className="hotkey-hint">{hint}</p> : null}
      {error ? (
        <p className="hotkey-error">
          <AlertCircle size={13} /> {error}
        </p>
      ) : null}
    </div>
  );
}

export function SettingsPage() {
  const {
    settings,
    items,
    shortcutErrors,
    bootstrap,
    toast,
    checkForUpdates,
    updateStatus,
    updateChecking,
    openReleasePage,
    updateProgress,
    updateInstalling,
    installUpdate,
  } = useApp();
  const [draft, setDraft] = useState<Settings>(settings);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const lastSubmitted = useRef<string>('');
  const requestSeq = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const settingsJson = JSON.stringify(settings);
  const draftJson = JSON.stringify(draft);
  const dirty = draftJson !== settingsJson;

  useEffect(() => {
    if (draftJson === settingsJson) {
      setSaving(false);
      setSaveError(null);
      return;
    }
    if (draftJson === lastSubmitted.current) return;
    const seq = ++requestSeq.current;
    const timer = window.setTimeout(async () => {
      lastSubmitted.current = draftJson;
      setSaving(true);
      try {
        const result = await api.settings.update(draft);
        if (!mounted.current || seq !== requestSeq.current) return;
        if (result.error) {
          setSaveError(result.error);
          lastSubmitted.current = '';
        } else {
          setSaveError(null);
          const savedJson = JSON.stringify(result.settings);
          lastSubmitted.current = savedJson;
          if (JSON.stringify(draft) !== savedJson) setDraft(result.settings);
        }
      } catch (error) {
        if (!mounted.current || seq !== requestSeq.current) return;
        setSaveError(error instanceof Error ? error.message : String(error));
        lastSubmitted.current = '';
      } finally {
        if (mounted.current && seq === requestSeq.current) setSaving(false);
      }
    }, 550);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftJson, settingsJson]);

  const totalBytes = useMemo(() => items.reduce((sum, item) => sum + item.sizeBytes, 0), [items]);
  const hasShortcutErrors = SHORTCUT_ACTION_ORDER.some((action) => Boolean(shortcutErrors[action]));
  const startupTitle = 'Start SnapShelf automatically';
  const startupDescription =
    bootstrap.platform === 'win32'
      ? 'Add SnapShelf to your Windows startup apps so it launches quietly in the tray when you sign in.'
      : 'Create a desktop autostart entry so SnapShelf launches quietly in the tray when you log in.';
  const stateLabel = saveError
    ? 'Could not save settings'
    : saving || dirty
      ? 'Saving changes…'
      : hasShortcutErrors
        ? 'Saved — some shortcuts need attention'
        : 'All changes saved';

  const update = (patch: Partial<Settings>) => setDraft((prev) => ({ ...prev, ...patch }));
  const updateShortcut = (action: ShortcutAction, value: string) =>
    setDraft((prev) => ({ ...prev, shortcuts: { ...prev.shortcuts, [action]: value } }));

  const chooseFolder = async () => {
    try {
      const result = await api.settings.chooseFolder();
      if (!result) return;
      setDraft((prev) => ({ ...prev, libraryDir: result.libraryDir }));
      if (result.migrated) {
        toast('Captures moved to the new folder.', 'success');
      } else {
        toast('Captures folder updated.', 'success');
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'error');
    }
  };

  const resetShortcuts = () => {
    setDraft((prev) => ({ ...prev, shortcuts: { ...DEFAULT_SHORTCUTS } }));
  };

  return (
    <>
      <Sidebar page="settings" />
      <main className="main-area">
        <Topbar
          crumbs={['SnapShelf', 'Settings']}
          right={
            <div className={cx('save-state', (saving || dirty) && 'is-saving', saveError && 'is-error')} data-testid="save-state">
              {saveError ? (
                <AlertCircle size={14} />
              ) : saving || dirty ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <Check size={14} />
              )}
              {stateLabel}
            </div>
          }
        />
        <div className="page-scroll">
          <div className="settings-content">
            <header className="page-heading">
              <div className="eyebrow">
                <span className="eyebrow-line" />
                Preferences
              </div>
              <h1>Settings</h1>
              <p className="lede">
                Tune how SnapShelf captures, saves, and stays out of your way. Changes save
                automatically.
              </p>
            </header>

            <UpdateBanner />

            {saveError ? (
              <div className="inline-banner is-error">
                <AlertCircle size={17} />
                <div>
                  <strong>We could not save your settings.</strong>
                  <span>{saveError}</span>
                </div>
              </div>
            ) : null}

            <div className="settings-stack">
              <section className="settings-card" aria-labelledby="settings-capture">
                <div className="settings-card-head">
                  <span className="settings-icon tone-coral">
                    <Camera size={19} />
                  </span>
                  <div>
                    <h2 id="settings-capture">Capture</h2>
                    <p>Choose what happens the moment a screenshot is taken.</p>
                  </div>
                </div>
                <div className="settings-body">
                  <div className="setting-row setting-row-stack">
                    <div className="setting-copy">
                      <span className="setting-title">Image format</span>
                      <span className="setting-desc">
                        PNG keeps every pixel sharp. JPEG makes files smaller for easy sharing.
                      </span>
                    </div>
                    <div className="format-picker" role="radiogroup" aria-label="Image format">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={draft.outputFormat === 'png'}
                        className={cx('format-option', draft.outputFormat === 'png' && 'is-active')}
                        onClick={() => update({ outputFormat: 'png' })}
                      >
                        <span className="format-name">PNG</span>
                        <span className="format-desc">Lossless · crisp text</span>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={draft.outputFormat === 'jpeg'}
                        className={cx('format-option', draft.outputFormat === 'jpeg' && 'is-active')}
                        onClick={() => update({ outputFormat: 'jpeg' })}
                      >
                        <span className="format-name">JPEG</span>
                        <span className="format-desc">Smaller files · great for sharing</span>
                      </button>
                    </div>
                  </div>

                  {draft.outputFormat === 'jpeg' ? (
                    <div className="setting-row">
                      <div className="setting-copy">
                        <span className="setting-title">JPEG quality</span>
                        <span className="setting-desc">Higher is sharper, lower is smaller.</span>
                      </div>
                      <div className="slider-field">
                        <input
                          type="range"
                          min={60}
                          max={100}
                          step={1}
                          value={draft.jpegQuality}
                          onChange={(event) => update({ jpegQuality: Number(event.target.value) })}
                          aria-label="JPEG quality"
                        />
                        <span className="slider-value">{draft.jpegQuality}%</span>
                      </div>
                    </div>
                  ) : null}

                  <div className="setting-row">
                    <div className="setting-copy">
                      <span className="setting-title">Copy captures to clipboard</span>
                      <span className="setting-desc">
                        Paste straight into a chat, doc, or ticket without opening the editor.
                      </span>
                    </div>
                    <Toggle
                      checked={draft.copyToClipboard}
                      onChange={(next) => update({ copyToClipboard: next })}
                      label="Copy captures to clipboard"
                    />
                  </div>

                  <div className="setting-row">
                    <div className="setting-copy">
                      <span className="setting-title">Open the editor after capturing</span>
                      <span className="setting-desc">
                        Jump straight into annotations. Turn off to land in the workspace instead.
                      </span>
                    </div>
                    <Toggle
                      checked={draft.openEditorAfterCapture}
                      onChange={(next) => update({ openEditorAfterCapture: next })}
                      label="Open the editor after capturing"
                    />
                  </div>

                  <div className="setting-row">
                    <div className="setting-copy">
                      <span className="setting-title">Delayed capture countdown</span>
                      <span className="setting-desc">
                        How long SnapShelf waits before capturing the live screen.
                      </span>
                    </div>
                    <div className="segmented">
                      {[3, 5, 10].map((seconds) => (
                        <button
                          key={seconds}
                          type="button"
                          className={cx(draft.delayedSeconds === seconds && 'is-active')}
                          onClick={() => update({ delayedSeconds: seconds })}
                        >
                          {seconds}s
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              <section className="settings-card" aria-labelledby="settings-library">
                <div className="settings-card-head">
                  <span className="settings-icon tone-green">
                    <FolderOpen size={19} />
                  </span>
                  <div>
                    <h2 id="settings-library">Library</h2>
                    <p>Where SnapShelf keeps your captures and thumbnails.</p>
                  </div>
                </div>
                <div className="settings-body">
                  <div className="setting-row setting-row-stack">
                    <div className="setting-copy">
                      <span className="setting-title">Captures folder</span>
                      <span className="setting-desc">
                        Changing folders moves your existing captures so nothing gets left behind.
                      </span>
                    </div>
                    <div className="folder-row">
                      <span className="folder-icon">
                        <HardDrive size={17} />
                      </span>
                      <span className="folder-path" title={draft.libraryDir} data-testid="library-dir">
                        {draft.libraryDir}
                      </span>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => void chooseFolder()}>
                        <FolderInput size={15} />
                        Change…
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void api.app.openLibraryFolder()}
                      >
                        Open
                      </button>
                    </div>
                  </div>
                  <div className="library-stats">
                    <div className="library-stat">
                      <span className="library-stat-value">{items.length}</span>
                      <span className="library-stat-label">Captures on your shelf</span>
                    </div>
                    <div className="library-stat">
                      <span className="library-stat-value">{formatBytes(totalBytes)}</span>
                      <span className="library-stat-label">Stored in your library</span>
                    </div>
                    <div className="library-stat">
                      <span className="library-stat-value">{items.filter((item) => item.favorite).length}</span>
                      <span className="library-stat-label">Favorites</span>
                    </div>
                  </div>
                </div>
              </section>

              <section className="settings-card" aria-labelledby="settings-shortcuts">
                <div className="settings-card-head">
                  <span className="settings-icon tone-blue">
                    <Keyboard size={19} />
                  </span>
                  <div>
                    <h2 id="settings-shortcuts">Global shortcuts</h2>
                    <p>Work from any app. Click a shortcut, then press the keys you want.</p>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm settings-reset" onClick={resetShortcuts}>
                    <RotateCcw size={14} />
                    Reset to defaults
                  </button>
                </div>
                <div className="settings-body">
                  {hasShortcutErrors ? (
                    <div className="inline-banner is-warning compact">
                      <AlertCircle size={16} />
                      <span>
                        Some shortcuts could not be registered. They may be reserved by your desktop
                        or another app — try a different combination.
                      </span>
                    </div>
                  ) : null}
                  <div className="shortcut-list">
                    {SHORTCUT_ACTION_ORDER.map((action) => (
                      <div key={action} className="shortcut-row">
                        <div className="setting-copy">
                          <span className="setting-title">{SHORTCUT_ACTION_LABELS[action]}</span>
                          <span className="setting-desc">{SHORTCUT_DESCRIPTIONS[action]}</span>
                        </div>
                        <HotkeyInput
                          label={SHORTCUT_ACTION_LABELS[action]}
                          value={draft.shortcuts[action]}
                          onChange={(next) => updateShortcut(action, next)}
                          error={shortcutErrors[action]}
                          platform={bootstrap.platform}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="shortcut-note">
                    <Info size={15} />
                    <span>
                      Shortcuts work globally while SnapShelf is running, including from the tray.
                      Some Linux desktops reserve certain combinations such as Print Screen.
                    </span>
                  </div>
                </div>
              </section>

              <section className="settings-card" aria-labelledby="settings-general">
                <div className="settings-card-head">
                  <span className="settings-icon tone-violet">
                    <Power size={19} />
                  </span>
                  <div>
                    <h2 id="settings-general">General</h2>
                    <p>How SnapShelf behaves between captures.</p>
                  </div>
                </div>
                <div className="settings-body">
                  <div className="setting-row">
                    <div className="setting-copy">
                      <span className="setting-title">Keep running in the tray</span>
                      <span className="setting-desc">
                        Closing the window tucks SnapShelf into the system tray so shortcuts keep working.
                      </span>
                    </div>
                    <Toggle
                      checked={draft.closeToTray}
                      onChange={(next) => update({ closeToTray: next })}
                      label="Keep running in the tray"
                    />
                  </div>
                  <div className="setting-row" data-testid="autostart-row">
                    <div className="setting-copy">
                      <span className="setting-title">{startupTitle}</span>
                      <span className="setting-desc">{startupDescription}</span>
                    </div>
                    <Toggle
                      checked={draft.launchAtStartup}
                      onChange={(next) => update({ launchAtStartup: next })}
                      label={startupTitle}
                    />
                  </div>
                </div>
              </section>

              <section className="settings-card" aria-labelledby="settings-updates" data-testid="updates-card">
                <div className="settings-card-head">
                  <span className="settings-icon tone-amber">
                    <RefreshCw size={19} />
                  </span>
                  <div>
                    <h2 id="settings-updates">Updates</h2>
                    <p>Know when a new SnapShelf version is ready.</p>
                  </div>
                </div>
                <div className="settings-body">
                  <div className="setting-row" data-testid="update-toggle-row">
                    <div className="setting-copy">
                      <span className="setting-title">Check for updates automatically</span>
                      <span className="setting-desc">
                        Ask GitHub Releases for the latest version when SnapShelf starts. No capture data is sent; turn off for fully offline use.
                      </span>
                    </div>
                    <Toggle
                      checked={draft.checkForUpdates}
                      onChange={(next) => update({ checkForUpdates: next })}
                      label="Check for updates automatically"
                    />
                  </div>
                  <div className="setting-row setting-row-stack">
                    <div className="setting-copy">
                      <span className="setting-title">SnapShelf {bootstrap.version}</span>
                      <span className="setting-desc">
                        {bootstrap.isPackaged
                          ? 'You are running an installed build. SnapShelf can download the matching update for this platform.'
                          : 'You are running a development build.'}
                      </span>
                    </div>
                    <div className="update-check-row">
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={updateChecking || updateInstalling}
                        onClick={() => void checkForUpdates(true)}
                        data-testid="check-updates"
                      >
                        {updateChecking ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
                        {updateChecking ? 'Checking…' : 'Check for updates'}
                      </button>
                      {updateStatus && !updateStatus.error && !updateStatus.updateAvailable ? (
                        <span className="update-check-note is-ok" data-testid="update-up-to-date">
                          <Check size={14} /> You're up to date
                        </span>
                      ) : null}
                    </div>
                    {updateStatus?.error ? (
                      <div className="inline-banner is-warning compact" data-testid="update-error">
                        <AlertCircle size={15} />
                        <span>{updateStatus.error}</span>
                      </div>
                    ) : null}
                    {updateStatus?.updateAvailable && updateStatus.latestVersion ? (
                      <div className="inline-banner is-success compact" data-testid="update-available">
                        <Download size={15} />
                        <span>
                          <strong>SnapShelf {updateStatus.latestVersion} is available.</strong> You're on v
                          {updateStatus.currentVersion}.
                        </span>
                        {updateStatus.downloadUrl && updateStatus.downloadName ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={updateInstalling || updateProgress?.state === 'ready'}
                            onClick={() => void installUpdate()}
                            data-testid="install-update"
                          >
                            {updateInstalling ? (
                              <Loader2 size={14} className="spin" />
                            ) : updateProgress?.state === 'ready' ? (
                              <Check size={14} />
                            ) : (
                              <Download size={14} />
                            )}
                            {updateInstalling
                              ? updateProgress?.state === 'installing'
                                ? 'Installing…'
                                : `Downloading ${updateProgress?.percent ?? 0}%…`
                              : updateProgress?.state === 'ready'
                                ? 'Downloaded'
                                : updateStatus.packageKind === 'appimage' ||
                                    updateStatus.packageKind === 'nsis'
                                  ? 'Update now'
                                  : 'Download update'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => void openReleasePage(updateStatus.releaseUrl)}
                          >
                            Open release page
                          </button>
                        )}
                      </div>
                    ) : null}
                    {updateProgress && updateProgress.state !== 'idle' ? (
                      <div
                        className={cx(
                          'inline-banner compact',
                          updateProgress.state === 'error' ? 'is-warning' : 'is-success',
                        )}
                        data-testid="update-progress"
                      >
                        {updateProgress.state === 'error' ? (
                          <AlertCircle size={15} />
                        ) : updateProgress.state === 'ready' ? (
                          <Check size={15} />
                        ) : (
                          <Loader2 size={15} className="spin" />
                        )}
                        <span>{updateProgress.message}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
              </section>

              <div className="about-card">
                <BrandMark size={46} />
                <div className="about-copy">
                  <strong>SnapShelf {bootstrap.version}</strong>
                  <span>A calm, capable screenshot studio for Windows and Linux.</span>
                </div>
                <div className="about-chips">
                  <span>No telemetry</span>
                  <span>Windows &amp; Linux</span>
                  <span>{bootstrap.isPackaged ? 'Installed build' : 'Development build'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
