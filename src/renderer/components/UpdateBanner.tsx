import { AlertCircle, Check, Download, Loader2, X } from 'lucide-react';
import { cx } from '@/lib/api';
import { useApp } from '@/state/AppContext';

export function UpdateBanner() {
  const {
    updateStatus,
    updateBannerVisible,
    dismissUpdate,
    openReleasePage,
    updateProgress,
    installUpdate,
  } = useApp();
  if (!updateBannerVisible || !updateStatus?.latestVersion) return null;

  const directUpdate = Boolean(updateStatus.downloadUrl && updateStatus.downloadName);
  const busy =
    updateProgress?.state === 'downloading' ||
    updateProgress?.state === 'verifying' ||
    updateProgress?.state === 'installing';
  const ready = updateProgress?.state === 'ready';
  const autoInstall = updateStatus.packageKind === 'appimage' || updateStatus.packageKind === 'nsis';
  const percent = updateProgress?.percent ?? 0;
  const label = busy
    ? updateProgress?.state === 'installing'
      ? 'Installing…'
      : `Updating… ${percent}%`
    : ready
      ? 'Downloaded'
      : directUpdate
        ? autoInstall
          ? 'Update now'
          : 'Download update'
        : 'Download update';

  return (
    <div className="update-banner" role="status" data-testid="update-banner">
      <span className="update-banner-icon" aria-hidden="true">
        <Download size={17} />
      </span>
      <div className="update-banner-copy">
        <strong>SnapShelf {updateStatus.latestVersion} is available</strong>
        <span>You're on v{updateStatus.currentVersion}. Get the latest fixes and features from GitHub Releases.</span>
        {updateProgress && updateProgress.state !== 'idle' ? (
          <div
            className={cx('update-banner-status', updateProgress.state === 'error' && 'is-error')}
            data-testid="update-progress"
          >
            {updateProgress.state === 'error' ? <AlertCircle size={13} /> : null}
            {updateProgress.state === 'ready' ? <Check size={13} /> : null}
            <span>{updateProgress.message}</span>
          </div>
        ) : null}
        {busy && updateProgress?.state === 'downloading' ? (
          <div
            className="update-banner-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-label="Update download progress"
          >
            <span style={{ width: `${percent}%` }} />
          </div>
        ) : null}
      </div>
      <div className="update-banner-actions">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={busy || ready}
          onClick={() => {
            if (directUpdate) void installUpdate();
            else void openReleasePage(updateStatus.releaseUrl);
          }}
        >
          {busy ? <Loader2 size={14} className="spin" /> : ready ? <Check size={14} /> : <Download size={14} />}
          {label}
        </button>
        <button
          type="button"
          className="update-banner-dismiss"
          aria-label="Dismiss update notice"
          title="Dismiss"
          disabled={busy}
          onClick={dismissUpdate}
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
