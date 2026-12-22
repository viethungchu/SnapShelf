import {
  FolderOpen,
  Heart,
  Images,
  Settings,
  Sparkles,
} from 'lucide-react';
import { api, cx } from '@/lib/api';
import { directoryLabel, formatBytes, shortcutParts } from '@/lib/format';
import { CAPTURE_MODES } from '@/lib/modes';
import { useApp } from '@/state/AppContext';
import { BrandMark } from '@/components/BrandMark';

export type WorkspaceFilter = 'all' | 'favorites';

export function Sidebar({
  filter,
  onFilter,
  page,
}: {
  filter?: WorkspaceFilter;
  onFilter?: (filter: WorkspaceFilter) => void;
  page: 'workspace' | 'settings';
}) {
  const { items, settings, bootstrap, busyMode, launchCapture, navigateTo } = useApp();
  const favorites = items.filter((item) => item.favorite).length;
  const totalBytes = items.reduce((sum, item) => sum + item.sizeBytes, 0);

  return (
    <aside className="sidebar">
      <div className="sidebar-top-drag" />
      <div className="brand">
        <BrandMark size={38} />
        <div className="brand-text">
          <span className="brand-name">SnapShelf</span>
          <span className="brand-tag">Capture studio</span>
        </div>
      </div>

      <button
        type="button"
        className="sidebar-capture"
        disabled={Boolean(busyMode)}
        onClick={() => void launchCapture('region')}
      >
        <span className="sidebar-capture-icon">
          <Sparkles size={17} />
        </span>
        <span>{busyMode === 'region' ? 'Capturing…' : 'New capture'}</span>
        <span className="sidebar-capture-keys">
          {shortcutParts(settings.shortcuts.captureRegion || 'Ctrl+Shift+1', bootstrap.platform)
            .slice(-2)
            .map((part, index) => (
              <kbd key={`${part}-${index}`}>{part}</kbd>
            ))}
        </span>
      </button>

      <nav className="sidebar-nav" aria-label="Library">
        <p className="sidebar-label">Library</p>
        <button
          type="button"
          className={cx('nav-item', page === 'workspace' && filter === 'all' && 'is-active')}
          onClick={() => {
            onFilter?.('all');
            if (page !== 'workspace') navigateTo('/');
          }}
        >
          <Images size={17} />
          <span>All captures</span>
          <span className="nav-count">{items.length}</span>
        </button>
        <button
          type="button"
          className={cx('nav-item', page === 'workspace' && filter === 'favorites' && 'is-active')}
          onClick={() => {
            onFilter?.('favorites');
            if (page !== 'workspace') navigateTo('/');
          }}
        >
          <Heart size={17} />
          <span>Favorites</span>
          <span className="nav-count">{favorites}</span>
        </button>
      </nav>

      <nav className="sidebar-nav sidebar-modes" aria-label="Capture modes">
        <p className="sidebar-label">Capture</p>
        {CAPTURE_MODES.map((info) => {
          const Icon = info.icon;
          const keys = shortcutParts(settings.shortcuts[info.shortcutAction] || '', bootstrap.platform);
          return (
            <button
              key={info.mode}
              type="button"
              className={cx('nav-item nav-mode', busyMode === info.mode && 'is-busy')}
              disabled={Boolean(busyMode)}
              onClick={() => void launchCapture(info.mode)}
              title={info.description}
            >
              <Icon size={17} />
              <span>{info.label === 'Previous' ? 'Previous area' : info.label === 'Full screen' ? 'Full screen' : info.label === 'Delayed' ? 'Delayed capture' : info.label}</span>
              {keys.length ? <span className="nav-keys">{keys.slice(-2).join(' ')}</span> : null}
            </button>
          );
        })}
      </nav>

      <div className="sidebar-spacer" />

      <button
        type="button"
        className="storage-card"
        onClick={() => void api.app.openLibraryFolder()}
        title="Open captures folder"
      >
        <span className="storage-icon">
          <FolderOpen size={16} />
        </span>
        <span className="storage-text">
          <span className="storage-title">Captures folder</span>
          <span className="storage-path">{directoryLabel(settings.libraryDir)}</span>
        </span>
        <span className="storage-size">{formatBytes(totalBytes)}</span>
      </button>

      <button
        type="button"
        className={cx('nav-item nav-settings', page === 'settings' && 'is-active')}
        onClick={() => navigateTo('/settings')}
      >
        <Settings size={17} />
        <span>Settings</span>
      </button>
      <div className="sidebar-footer">SnapShelf v{bootstrap.version}</div>
    </aside>
  );
}
