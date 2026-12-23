import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardPaste,
  Copy,
  Download,
  Eye,
  FolderOpen,
  Heart,
  Image as ImageIcon,
  ImagePlus,
  LayoutGrid,
  List,
  Loader2,
  MoreHorizontal,
  Pencil,
  Search,
  SearchX,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { CaptureItem, CaptureMode } from '@shared/types';
import { Sidebar, type WorkspaceFilter } from '@/components/Sidebar';
import { Topbar } from '@/components/Topbar';
import { UpdateBanner } from '@/components/UpdateBanner';
import { Kbd, Modal } from '@/components/ui';
import { api, cx, snapUrl } from '@/lib/api';
import {
  basename,
  formatBytes,
  formatDate,
  formatFullDate,
  relativeTime,
  sourceLabel,
} from '@/lib/format';
import { CAPTURE_MODES } from '@/lib/modes';
import { useApp } from '@/state/AppContext';

type SortMode = 'newest' | 'oldest' | 'name';
type ViewMode = 'grid' | 'list';

function SourceBadge({ item }: { item: CaptureItem }) {
  return <span className="source-badge">{sourceLabel(item.source)}</span>;
}

function RenameModal({
  item,
  onClose,
  onSave,
}: {
  item: CaptureItem;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(item.name);
  const [saving, setSaving] = useState(false);
  const trimmed = name.trim();

  const submit = async () => {
    if (!trimmed || saving) return;
    setSaving(true);
    await onSave(trimmed);
    setSaving(false);
  };

  return (
    <Modal
      title="Rename capture"
      subtitle="Give this screenshot a name you will recognise later."
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!trimmed || saving} onClick={() => void submit()}>
            {saving ? <Loader2 size={15} className="spin" /> : null}
            Save name
          </button>
        </>
      }
    >
      <label className="field-label" htmlFor="rename-input">
        Capture name
      </label>
      <input
        id="rename-input"
        className="text-input"
        value={name}
        maxLength={120}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void submit();
        }}
        autoFocus
        onFocus={(event) => event.currentTarget.select()}
      />
    </Modal>
  );
}

function DeleteModal({
  item,
  onClose,
  onConfirm,
}: {
  item: CaptureItem;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [deleting, setDeleting] = useState(false);
  return (
    <Modal
      title="Delete this capture?"
      subtitle="This removes the image from your shelf and from the captures folder. It cannot be undone."
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Keep it
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={deleting}
            onClick={async () => {
              setDeleting(true);
              await onConfirm();
              setDeleting(false);
            }}
          >
            {deleting ? <Loader2 size={15} className="spin" /> : <Trash2 size={15} />}
            Delete capture
          </button>
        </>
      }
    >
      <div className="delete-preview">
        <div className="delete-thumb">
          <img src={snapUrl(item.thumbPath)} alt="" />
        </div>
        <div>
          <strong>{item.name}</strong>
          <span>
            {item.width} × {item.height} · {formatBytes(item.sizeBytes)}
          </span>
        </div>
      </div>
    </Modal>
  );
}

function EmptyShelf({ onCapture, onImport }: { onCapture: () => void; onImport: () => void }) {
  return (
    <div className="empty-shelf">
      <div className="empty-art" aria-hidden="true">
        <div className="empty-frame empty-frame-back">
          <div className="empty-frame-bar" />
          <div className="empty-line w-60" />
          <div className="empty-line w-40" />
        </div>
        <div className="empty-frame empty-frame-mid">
          <div className="empty-frame-bar" />
          <div className="empty-grid">
            <span />
            <span />
            <span />
          </div>
        </div>
        <div className="empty-frame empty-frame-front">
          <div className="empty-frame-bar" />
          <div className="empty-hero-block">
            <span className="empty-hero-dot" />
            <span className="empty-line w-50" />
          </div>
          <div className="empty-arrow">
            <svg viewBox="0 0 80 50" width="76" height="48">
              <path d="M4 42 C 26 42, 44 34, 66 10" fill="none" stroke="#FA5B33" strokeWidth="5" strokeLinecap="round" />
              <path d="M48 8 L68 8 L66 28" fill="none" stroke="#FA5B33" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <span className="empty-step">1</span>
        </div>
      </div>
      <div className="empty-copy">
        <h3>Your shelf is ready for its first screenshot</h3>
        <p>
          Drag across the screen to capture a region, pick an open window, or drop an existing image
          right here. Every capture lands in your workspace ready to polish.
        </p>
        <div className="empty-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={onCapture}>
            <ImagePlus size={17} />
            Capture a region
          </button>
          <button type="button" className="btn btn-outline btn-lg" onClick={onImport}>
            <Upload size={16} />
            Import images
          </button>
        </div>
        <div className="empty-tip">
          <span>Try it from anywhere with</span>
          <Kbd>Ctrl</Kbd>
          <Kbd>Shift</Kbd>
          <Kbd>1</Kbd>
          <span>· or paste an image with</span>
          <Kbd>Ctrl</Kbd>
          <Kbd>V</Kbd>
        </div>
      </div>
    </div>
  );
}

export function WorkspacePage() {
  const { items, settings, bootstrap, busyMode, launchCapture, toast, navigateTo } = useApp();
  const [filter, setFilter] = useState<WorkspaceFilter>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortMode>('newest');
  const [view, setView] = useState<ViewMode>('grid');
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<CaptureItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CaptureItem | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [importing, setImporting] = useState(false);
  const dragDepth = useRef(0);

  const favoritesCount = items.filter((item) => item.favorite).length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (filter === 'favorites' && !item.favorite) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        sourceLabel(item.source).toLowerCase().includes(q) ||
        `${item.width}x${item.height}`.includes(q)
      );
    });
    list.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      const diff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
      return sort === 'oldest' ? diff : -diff;
    });
    return list;
  }, [items, filter, search, sort]);

  const handleImportPaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      setImporting(true);
      try {
        const result = await api.library.importPaths(paths);
        if (result.items.length > 0) {
          toast(
            `Added ${result.items.length} image${result.items.length === 1 ? '' : 's'} to your shelf.`,
            'success',
          );
        }
        if (result.errors.length > 0) {
          toast(result.errors[0], 'error');
        }
      } catch (error) {
        toast(error instanceof Error ? error.message : String(error), 'error');
      } finally {
        setImporting(false);
      }
    },
    [toast],
  );

  const handleImportDialog = useCallback(async () => {
    setImporting(true);
    try {
      const result = await api.library.importDialog();
      if (result.items.length > 0) {
        toast(
          `Added ${result.items.length} image${result.items.length === 1 ? '' : 's'} to your shelf.`,
          'success',
        );
      }
      if (result.errors.length > 0) toast(result.errors[0], 'error');
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setImporting(false);
    }
  }, [toast]);

  const handlePaste = useCallback(
    async (showEmpty: boolean) => {
      try {
        const result = await api.library.importClipboard();
        if (result.item) {
          toast('Clipboard image added to your shelf.', 'success');
        } else if (result.error) {
          toast(result.error, 'error');
        } else if (showEmpty) {
          toast('Your clipboard does not contain an image yet.', 'info');
        }
      } catch (error) {
        toast(error instanceof Error ? error.message : String(error), 'error');
      }
    },
    [toast],
  );

  // Native file drag & drop
  useEffect(() => {
    const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files');
    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current += 1;
      setDragActive(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const onDragLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragActive(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current = 0;
      setDragActive(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length === 0) return;
      const paths = files
        .map((file) => {
          try {
            return api.getPathForFile(file);
          } catch {
            return '';
          }
        })
        .filter(Boolean);
      if (paths.length === 0) {
        toast('Could not read those dropped files. Try the Import button instead.', 'error');
        return;
      }
      void handleImportPaths(paths);
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleImportPaths, toast]);

  // Paste an image straight from the clipboard
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== 'v') return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      void handlePaste(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePaste]);

  const openEditor = (id: string) => navigateTo(`/editor/${id}`);

  const copyImage = async (item: CaptureItem) => {
    setMenuFor(null);
    const ok = await api.library.copyImage(item.id);
    toast(ok ? 'Image copied to the clipboard.' : 'Could not copy that image.', ok ? 'success' : 'error');
  };

  const saveCopy = async (item: CaptureItem) => {
    setMenuFor(null);
    try {
      const result = await api.library.saveAs(item.id);
      if (result.ok && result.path) toast(`Saved a copy as ${basename(result.path)}.`, 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'error');
    }
  };

  const toggleFavorite = async (item: CaptureItem) => {
    setMenuFor(null);
    await api.library.toggleFavorite(item.id);
    toast(item.favorite ? 'Removed from favorites.' : 'Added to favorites.', 'success');
  };

  const reveal = async (item: CaptureItem) => {
    setMenuFor(null);
    await api.library.reveal(item.id);
  };

  const captureLabel = (mode: CaptureMode) =>
    busyMode === mode ? 'Capturing…' : CAPTURE_MODES.find((m) => m.mode === mode)?.label;

  const showEmptyShelf = items.length === 0 && filter === 'all' && !search.trim();
  const showNoResults = !showEmptyShelf && filtered.length === 0;
  const heading =
    filter === 'favorites' ? 'Favorites' : search.trim() ? 'Search results' : 'Your captures';
  const lede =
    filter === 'favorites'
      ? 'The screenshots you keep coming back to, all in one place.'
      : 'Grab a moment, make it clear, and keep it handy. Everything you capture lands right here.';

  return (
    <>
      <Sidebar page="workspace" filter={filter} onFilter={setFilter} />
      <main className="main-area">
        <Topbar
          crumbs={['Workspace', filter === 'favorites' ? 'Favorites' : 'All captures']}
          right={
            <div className="topbar-status">
              <span className="status-dot" />
              Ready to capture
            </div>
          }
        />
        <div className="page-scroll">
          <div className="workspace-content">
            <UpdateBanner />
            <header className="workspace-head">
              <div className="workspace-head-copy">
                <div className="eyebrow">
                  <span className="eyebrow-line" />
                  {filter === 'favorites' ? 'Pinned by you' : 'Workspace'}
                </div>
                <h1>{heading}</h1>
                <p className="lede">{lede}</p>
              </div>
              <div className="workspace-head-tools">
                <label className="search-box">
                  <Search size={17} />
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search captures…"
                    aria-label="Search captures"
                  />
                  {search ? (
                    <button type="button" onClick={() => setSearch('')} aria-label="Clear search">
                      <X size={14} />
                    </button>
                  ) : (
                    <span className="search-hint">{items.length} total</span>
                  )}
                </label>
              </div>
            </header>

            <section className="capture-dock" aria-label="Quick capture">
              <div className="dock-head">
                <div className="dock-head-copy">
                  <span className="dock-title">Quick capture</span>
                  <span className="dock-sub">Pick a mode — we handle the clipboard and the shelf.</span>
                </div>
                <div className="dock-actions">
                  <button
                    type="button"
                    className="dock-action"
                    onClick={() => void handlePaste(true)}
                    title="Paste an image from the clipboard (Ctrl+V)"
                  >
                    <ClipboardPaste size={15} />
                    Paste
                  </button>
                  <button
                    type="button"
                    className="dock-action"
                    disabled={importing}
                    onClick={() => void handleImportDialog()}
                    title="Import PNG or JPEG images"
                  >
                    {importing ? <Loader2 size={15} className="spin" /> : <Upload size={15} />}
                    Import
                  </button>
                </div>
              </div>
              <div className="capture-grid">
                {CAPTURE_MODES.map((info) => {
                  const Icon = info.icon;
                  const busy = busyMode === info.mode;
                  const isPrimary = info.mode === 'region';
                  return (
                    <button
                      key={info.mode}
                      type="button"
                      className={cx('capture-tile', `tone-${info.tone}`, isPrimary && 'is-primary')}
                      disabled={Boolean(busyMode)}
                      onClick={() => void launchCapture(info.mode)}
                      title={info.description}
                      data-testid={`capture-${info.mode}`}
                    >
                      <span className="tile-icon">
                        {busy ? <Loader2 size={19} className="spin" /> : <Icon size={19} />}
                      </span>
                      <span className="tile-copy">
                        <span className="tile-label">{captureLabel(info.mode)}</span>
                        <span className="tile-hint">{info.hint}</span>
                      </span>
                      <span className="tile-arrow" aria-hidden="true">
                        →
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="gallery-section" aria-label="Captures">
              <div className="section-head">
                <div className="section-title">
                  <h2>
                    {filter === 'favorites'
                      ? 'Pinned captures'
                      : search.trim()
                        ? 'Matching captures'
                        : 'Recent captures'}
                  </h2>
                  <span className="count-pill">{filtered.length}</span>
                  {filter === 'all' && favoritesCount > 0 && !search.trim() ? (
                    <button type="button" className="text-link" onClick={() => setFilter('favorites')}>
                      <Heart size={13} /> {favoritesCount} favorite{favoritesCount === 1 ? '' : 's'}
                    </button>
                  ) : null}
                </div>
                <div className="section-tools">
                  <label className="select-wrap">
                    <span className="sr-only">Sort captures</span>
                    <select value={sort} onChange={(event) => setSort(event.target.value as SortMode)}>
                      <option value="newest">Newest first</option>
                      <option value="oldest">Oldest first</option>
                      <option value="name">Name A–Z</option>
                    </select>
                  </label>
                  <div className="view-toggle" role="group" aria-label="Layout">
                    <button
                      type="button"
                      className={cx(view === 'grid' && 'is-active')}
                      onClick={() => setView('grid')}
                      aria-label="Grid view"
                      title="Grid view"
                    >
                      <LayoutGrid size={16} />
                    </button>
                    <button
                      type="button"
                      className={cx(view === 'list' && 'is-active')}
                      onClick={() => setView('list')}
                      aria-label="List view"
                      title="List view"
                    >
                      <List size={17} />
                    </button>
                  </div>
                </div>
              </div>

              {showEmptyShelf ? (
                <EmptyShelf
                  onCapture={() => void launchCapture('region')}
                  onImport={() => void handleImportDialog()}
                />
              ) : null}

              {showNoResults ? (
                <div className="no-results">
                  <div className="no-results-icon">
                    {search.trim() ? <SearchX size={26} /> : <Heart size={26} />}
                  </div>
                  <h3>
                    {search.trim()
                      ? `No captures match “${search.trim()}”`
                      : filter === 'favorites'
                        ? 'Nothing pinned yet'
                        : 'No captures here yet'}
                  </h3>
                  <p>
                    {search.trim()
                      ? 'Try a shorter search, or clear it to see everything on your shelf.'
                      : filter === 'favorites'
                        ? 'Tap the heart on a capture to keep your best shots close at hand.'
                        : 'Capture a region or drop an image to get started.'}
                  </p>
                  {search.trim() ? (
                    <button type="button" className="btn btn-outline" onClick={() => setSearch('')}>
                      Clear search
                    </button>
                  ) : filter === 'favorites' ? (
                    <button type="button" className="btn btn-outline" onClick={() => setFilter('all')}>
                      Browse all captures
                    </button>
                  ) : (
                    <button type="button" className="btn btn-primary" onClick={() => void launchCapture('region')}>
                      <ImagePlus size={16} /> Capture a region
                    </button>
                  )}
                </div>
              ) : null}

              {filtered.length > 0 && view === 'grid' ? (
                <div className="shot-grid" data-testid="shot-grid">
                  {filtered.map((item) => (
                    <article
                      key={item.id}
                      className="shot-card"
                      tabIndex={0}
                      role="button"
                      aria-label={`Edit ${item.name}`}
                      onClick={() => openEditor(item.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          openEditor(item.id);
                        }
                      }}
                    >
                      <div
                        className="shot-thumb"
                        style={item.height / item.width > 1.35 ? { aspectRatio: '4 / 5' } : undefined}
                      >
                        <img
                          src={snapUrl(item.thumbPath)}
                          alt={item.name}
                          loading="lazy"
                          draggable={false}
                          style={{ objectFit: item.height / item.width > 1.35 ? 'contain' : 'cover' }}
                        />
                        <div className="thumb-top">
                          <SourceBadge item={item} />
                          <button
                            type="button"
                            className={cx('fav-btn', item.favorite && 'is-fav')}
                            aria-label={item.favorite ? 'Remove from favorites' : 'Add to favorites'}
                            title={item.favorite ? 'Remove from favorites' : 'Add to favorites'}
                            onClick={(event) => {
                              event.stopPropagation();
                              void toggleFavorite(item);
                            }}
                          >
                            <Heart size={15} fill={item.favorite ? 'currentColor' : 'none'} />
                          </button>
                        </div>
                        <div className="shot-hover">
                          <span className="hover-edit">
                            <Pencil size={14} /> Edit
                          </span>
                          <span className="hover-spacer" />
                          <button
                            type="button"
                            title="Copy image"
                            aria-label="Copy image"
                            onClick={(event) => {
                              event.stopPropagation();
                              void copyImage(item);
                            }}
                          >
                            <Copy size={15} />
                          </button>
                          <button
                            type="button"
                            title="Save a copy"
                            aria-label="Save a copy"
                            onClick={(event) => {
                              event.stopPropagation();
                              void saveCopy(item);
                            }}
                          >
                            <Download size={15} />
                          </button>
                          <button
                            type="button"
                            title="More actions"
                            aria-label="More actions"
                            onClick={(event) => {
                              event.stopPropagation();
                              setMenuFor(menuFor === item.id ? null : item.id);
                            }}
                          >
                            <MoreHorizontal size={16} />
                          </button>
                        </div>
                        {menuFor === item.id ? (
                          <>
                            <div
                              className="menu-scrim"
                              onClick={(event) => {
                                event.stopPropagation();
                                setMenuFor(null);
                              }}
                            />
                            <div className="card-menu" onClick={(event) => event.stopPropagation()}>
                              <button type="button" onClick={() => openEditor(item.id)}>
                                <Pencil size={15} /> Edit capture
                              </button>
                              <button type="button" onClick={() => void copyImage(item)}>
                                <Copy size={15} /> Copy image
                              </button>
                              <button type="button" onClick={() => void saveCopy(item)}>
                                <Download size={15} /> Save a copy…
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMenuFor(null);
                                  setRenameTarget(item);
                                }}
                              >
                                <Pencil size={15} /> Rename…
                              </button>
                              <button type="button" onClick={() => void reveal(item)}>
                                <FolderOpen size={15} /> Show in folder
                              </button>
                              <div className="menu-divider" />
                              <button
                                type="button"
                                className="danger"
                                onClick={() => {
                                  setMenuFor(null);
                                  setDeleteTarget(item);
                                }}
                              >
                                <Trash2 size={15} /> Delete…
                              </button>
                            </div>
                          </>
                        ) : null}
                      </div>
                      <div className="shot-meta">
                        <div className="shot-name" title={item.name}>
                          {item.name}
                        </div>
                        <div className="shot-sub">
                          <span>
                            {item.width} × {item.height}
                          </span>
                          <span className="dot">·</span>
                          <span>{formatBytes(item.sizeBytes)}</span>
                          <span className="dot">·</span>
                          <span title={formatFullDate(item.createdAt)}>{relativeTime(item.createdAt)}</span>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : null}

              {filtered.length > 0 && view === 'list' ? (
                <div className="shot-list" data-testid="shot-list">
                  <div className="list-head">
                    <span>Capture</span>
                    <span>Type</span>
                    <span>Size</span>
                    <span>Created</span>
                    <span />
                  </div>
                  {filtered.map((item) => (
                    <div
                      key={item.id}
                      className="shot-row"
                      role="button"
                      tabIndex={0}
                      onClick={() => openEditor(item.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') openEditor(item.id);
                      }}
                    >
                      <div className="row-main">
                        <div className="row-thumb">
                          <img src={snapUrl(item.thumbPath)} alt="" loading="lazy" draggable={false} />
                        </div>
                        <div className="row-name">
                          <strong title={item.name}>{item.name}</strong>
                          <span>{item.favorite ? '★ Favorite' : formatDate(item.createdAt)}</span>
                        </div>
                      </div>
                      <div>
                        <SourceBadge item={item} />
                      </div>
                      <div className="row-size">
                        {item.width} × {item.height}
                        <span>{formatBytes(item.sizeBytes)}</span>
                      </div>
                      <div className="row-date">{relativeTime(item.createdAt)}</div>
                      <div className="row-actions">
                        <button
                          type="button"
                          className={cx('row-icon', item.favorite && 'is-fav')}
                          aria-label="Toggle favorite"
                          title="Toggle favorite"
                          onClick={(event) => {
                            event.stopPropagation();
                            void toggleFavorite(item);
                          }}
                        >
                          <Heart size={16} fill={item.favorite ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          type="button"
                          className="row-icon"
                          aria-label="Edit capture"
                          title="Edit capture"
                          onClick={(event) => {
                            event.stopPropagation();
                            openEditor(item.id);
                          }}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          className="row-icon"
                          aria-label="Copy image"
                          title="Copy image"
                          onClick={(event) => {
                            event.stopPropagation();
                            void copyImage(item);
                          }}
                        >
                          <Copy size={16} />
                        </button>
                        <button
                          type="button"
                          className="row-icon"
                          aria-label="Delete capture"
                          title="Delete capture"
                          onClick={(event) => {
                            event.stopPropagation();
                            setDeleteTarget(item);
                          }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              <footer className="workspace-foot">
                <span>
                  <ImageIcon size={14} /> {items.length} capture{items.length === 1 ? '' : 's'} on your shelf
                </span>
                <span>
                  Saved to <strong>{settings.libraryDir}</strong>
                </span>
              </footer>
            </section>
          </div>
        </div>
      </main>

      {dragActive ? (
        <div className="drop-overlay">
          <div className="drop-card">
            <div className="drop-icon">
              <ImagePlus size={30} />
            </div>
            <h3>Drop images onto your shelf</h3>
            <p>PNG and JPEG files will be imported into your captures folder.</p>
          </div>
        </div>
      ) : null}

      {renameTarget ? (
        <RenameModal
          item={renameTarget}
          onClose={() => setRenameTarget(null)}
          onSave={async (name) => {
            await api.library.rename(renameTarget.id, name);
            setRenameTarget(null);
            toast('Capture renamed.', 'success');
          }}
        />
      ) : null}

      {deleteTarget ? (
        <DeleteModal
          item={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirm={async () => {
            await api.library.delete(deleteTarget.id);
            setDeleteTarget(null);
            toast('Capture deleted.', 'info');
          }}
        />
      ) : null}
    </>
  );
}
