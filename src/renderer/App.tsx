import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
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
import { BrandMark } from '@/components/BrandMark';
import { api, cx } from '@/lib/api';
import { navigate, useHashRoute } from '@/lib/router';
import { AppContext, type AppContextValue } from '@/state/AppContext';
import { WorkspacePage } from '@/pages/WorkspacePage';
import { SettingsPage } from '@/pages/SettingsPage';
import { EditorPage } from '@/pages/editor/EditorPage';

interface ToastEntry {
  id: number;
  message: string;
  tone: ToastMessage['tone'];
}

const DISMISSED_UPDATE_KEY = 'snapshelf.dismissedUpdateVersion';

function ToastHost({ toasts, dismiss }: { toasts: ToastEntry[]; dismiss: (id: number) => void }) {
  return (
    <div className="toast-host" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={cx('toast', `toast-${toast.tone}`)}>
          {toast.tone === 'success' ? (
            <CheckCircle2 size={17} />
          ) : toast.tone === 'error' ? (
            <AlertCircle size={17} />
          ) : (
            <Info size={17} />
          )}
          <span>{toast.message}</span>
          <button type="button" onClick={() => dismiss(toast.id)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

function MainShell({ children }: { children: React.ReactNode }) {
  // Only the topbar and the sidebar's drag strip are window drag regions. Marking
  // the whole shell as draggable makes Chromium swallow mouse-wheel events over
  // the content, which prevented scrolling long pages such as Settings.
  return <div className="main-window">{children}</div>;
}

export function MainApp() {
  const route = useHashRoute();
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [items, setItems] = useState<CaptureItem[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [shortcutErrors, setShortcutErrors] = useState<ShortcutErrors>({});
  const [busyMode, setBusyMode] = useState<CaptureMode | null>(null);
  const busyRef = useRef(false);
  const [fatal, setFatal] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const nextToastId = useRef(1);
  const timers = useRef<number[]>([]);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateInstallProgress | null>(null);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const updateInstallingRef = useRef(false);
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(DISMISSED_UPDATE_KEY);
    } catch {
      return null;
    }
  });
  const updateTaskRef = useRef<Promise<UpdateStatus> | null>(null);
  const versionRef = useRef('');
  const autoUpdateCheckedRef = useRef(false);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, tone: ToastMessage['tone'] = 'info') => {
      const id = nextToastId.current++;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      const timer = window.setTimeout(() => dismissToast(id), tone === 'error' ? 5600 : 3600);
      timers.current.push(timer);
    },
    [dismissToast],
  );

  const checkForUpdates = useCallback(async (force = false): Promise<UpdateStatus> => {
    if (updateTaskRef.current) return updateTaskRef.current;
    const task = (async () => {
      setUpdateChecking(true);
      setUpdateProgress(null);
      try {
        const status = await api.updates.check(force);
        setUpdateStatus(status);
        return status;
      } catch (error) {
        const status: UpdateStatus = {
          currentVersion: versionRef.current,
          latestVersion: null,
          updateAvailable: false,
          releaseUrl: null,
          releaseName: null,
          publishedAt: null,
          checkedAt: new Date().toISOString(),
          packageKind: 'unknown',
          downloadUrl: null,
          downloadName: null,
          downloadSize: null,
          error: error instanceof Error ? error.message : String(error),
        };
        setUpdateStatus(status);
        return status;
      } finally {
        setUpdateChecking(false);
        updateTaskRef.current = null;
      }
    })();
    updateTaskRef.current = task;
    return task;
  }, []);

  const openReleasePage = useCallback(
    async (url?: string | null) => {
      const target = url || updateStatus?.releaseUrl;
      if (!target) return;
      try {
        await api.updates.openRelease(target);
      } catch (error) {
        toast(error instanceof Error ? error.message : String(error), 'error');
      }
    },
    [toast, updateStatus?.releaseUrl],
  );

  const installUpdate = useCallback(async (): Promise<UpdateInstallResult> => {
    if (updateInstallingRef.current) {
      return { ok: false, error: 'An update download is already in progress.' };
    }
    updateInstallingRef.current = true;
    setUpdateInstalling(true);
    setUpdateProgress({
      state: 'downloading',
      percent: 0,
      downloadedBytes: 0,
      totalBytes: updateStatus?.downloadSize ?? null,
      message: 'Starting update download…',
    });
    try {
      const result = await api.updates.install();
      if (!result.ok) {
        const message = result.error ?? 'The update could not be downloaded.';
        setUpdateProgress({
          state: 'error',
          percent: 0,
          downloadedBytes: 0,
          totalBytes: updateStatus?.downloadSize ?? null,
          message,
        });
        toast(message, 'error');
      } else if (result.action === 'downloaded') {
        const message = result.message ?? 'Update downloaded.';
        setUpdateProgress({
          state: 'ready',
          percent: 100,
          downloadedBytes: updateStatus?.downloadSize ?? 0,
          totalBytes: updateStatus?.downloadSize ?? null,
          message,
        });
        toast(message, 'success');
      } else {
        setUpdateProgress({
          state: 'installing',
          percent: 100,
          downloadedBytes: updateStatus?.downloadSize ?? 0,
          totalBytes: updateStatus?.downloadSize ?? null,
          message: result.message ?? 'Installing update…',
        });
      }
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setUpdateProgress({
        state: 'error',
        percent: 0,
        downloadedBytes: 0,
        totalBytes: updateStatus?.downloadSize ?? null,
        message,
      });
      toast(message, 'error');
      return { ok: false, error: message };
    } finally {
      updateInstallingRef.current = false;
      setUpdateInstalling(false);
    }
  }, [toast, updateStatus?.downloadSize]);

  const dismissUpdate = useCallback(() => {
    const version = updateStatus?.latestVersion;
    if (!version) return;
    try {
      window.localStorage.setItem(DISMISSED_UPDATE_KEY, version);
    } catch {
      // localStorage may be unavailable in restricted profiles; dismissing still works this session.
    }
    setDismissedUpdateVersion(version);
  }, [updateStatus?.latestVersion]);

  useEffect(() => {
    let cancelled = false;
    api
      .bootstrap()
      .then((data) => {
        if (cancelled) return;
        versionRef.current = data.version;
        setBootstrap(data);
        setItems(data.items);
        setSettings(data.settings);
        setShortcutErrors(data.shortcutErrors ?? {});
      })
      .catch((error) => {
        if (!cancelled) setFatal(error instanceof Error ? error.message : String(error));
      });

    const unsubscribers = [
      api.onLibraryUpdated((next) => setItems(next)),
      api.onSettingsUpdated((payload) => {
        setSettings(payload.settings);
        setShortcutErrors(payload.shortcutErrors ?? {});
      }),
      api.onOpenEditor((id) => navigate(`/editor/${id}`)),
      api.onNavigate((path) => navigate(path)),
      api.onToast((payload) => toast(payload.message, payload.tone)),
      api.updates.onProgress((payload) => setUpdateProgress(payload)),
    ];

    return () => {
      cancelled = true;
      unsubscribers.forEach((unsub) => unsub());
      timers.current.forEach((timer) => window.clearTimeout(timer));
    };
  }, [toast]);

  useEffect(() => {
    if (!bootstrap || !settings) return;
    if (!settings.checkForUpdates || autoUpdateCheckedRef.current) return;
    autoUpdateCheckedRef.current = true;
    void checkForUpdates(false);
  }, [bootstrap, settings, checkForUpdates]);

  const isEditor = route.path.startsWith('/editor/');
  useEffect(() => {
    if (!bootstrap) return;
    void api.window.setChrome(isEditor ? 'dark' : 'light');
  }, [isEditor, bootstrap]);

  const navigateTo = useCallback((path: string) => navigate(path), []);

  const launchCapture = useCallback(
    async (mode: CaptureMode) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusyMode(mode);
      try {
        const result = await api.capture.start(mode);
        if (!result.ok && result.error) toast(result.error, 'error');
      } catch (error) {
        toast(error instanceof Error ? error.message : String(error), 'error');
      } finally {
        busyRef.current = false;
        setBusyMode(null);
      }
    },
    [toast],
  );

  const updateBannerVisible = Boolean(
    updateStatus?.updateAvailable &&
      updateStatus.latestVersion &&
      updateStatus.latestVersion !== dismissedUpdateVersion,
  );

  const contextValue = useMemo<AppContextValue | null>(() => {
    if (!bootstrap || !settings) return null;
    return {
      bootstrap,
      items,
      settings,
      shortcutErrors,
      busyMode,
      launchCapture,
      toast,
      navigateTo,
      updateStatus,
      updateChecking,
      updateBannerVisible,
      checkForUpdates,
      openReleasePage,
      dismissUpdate,
      updateProgress,
      updateInstalling,
      installUpdate,
    };
  }, [
    bootstrap,
    items,
    settings,
    shortcutErrors,
    busyMode,
    launchCapture,
    toast,
    navigateTo,
    updateStatus,
    updateChecking,
    updateBannerVisible,
    checkForUpdates,
    openReleasePage,
    dismissUpdate,
    updateProgress,
    updateInstalling,
    installUpdate,
  ]);

  if (fatal) {
    return (
      <div className="boot-screen">
        <div className="boot-card">
          <AlertCircle size={28} />
          <h2>SnapShelf could not start</h2>
          <p>{fatal}</p>
        </div>
      </div>
    );
  }

  if (!contextValue) {
    return (
      <div className="boot-screen">
        <div className="boot-brand">
          <BrandMark size={52} />
          <span>SnapShelf</span>
        </div>
        <div className="boot-loading">
          <Loader2 size={17} className="spin" />
          Warming up your shelf…
        </div>
      </div>
    );
  }

  const active = contextValue;

  if (isEditor) {
    const id = decodeURIComponent(route.path.slice('/editor/'.length));
    return (
      <AppContext.Provider value={active}>
        <EditorPage key={id} id={id} />
        <ToastHost toasts={toasts} dismiss={dismissToast} />
      </AppContext.Provider>
    );
  }

  return (
    <AppContext.Provider value={active}>
      <MainShell>
        {route.path === '/settings' ? <SettingsPage /> : <WorkspacePage />}
      </MainShell>
      <ToastHost toasts={toasts} dismiss={dismissToast} />
    </AppContext.Provider>
  );
}
