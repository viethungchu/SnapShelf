import { Download, X } from 'lucide-react';
import { useApp } from '@/state/AppContext';

export function UpdateBanner() {
  const { updateStatus, updateBannerVisible, dismissUpdate, openReleasePage } = useApp();
  if (!updateBannerVisible || !updateStatus?.latestVersion) return null;

  return (
    <div className="update-banner" role="status" data-testid="update-banner">
      <span className="update-banner-icon" aria-hidden="true">
        <Download size={17} />
      </span>
      <div className="update-banner-copy">
        <strong>SnapShelf {updateStatus.latestVersion} is available</strong>
        <span>You're on v{updateStatus.currentVersion}. Get the latest fixes and features from GitHub Releases.</span>
      </div>
      <div className="update-banner-actions">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => void openReleasePage(updateStatus.releaseUrl)}
        >
          <Download size={14} />
          Download update
        </button>
        <button
          type="button"
          className="update-banner-dismiss"
          aria-label="Dismiss update notice"
          title="Dismiss"
          onClick={dismissUpdate}
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
