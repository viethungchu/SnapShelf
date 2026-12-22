import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { PickerSource } from '@shared/types';
import { BrandMark } from '@/components/BrandMark';
import { api, cx } from '@/lib/api';

export function PickerPage() {
  const [sources, setSources] = useState<PickerSource[] | null>(null);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const selectingRef = useRef(false);
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const off = api.picker.onInit((payload) => {
      setSources(payload.sources);
      setQuery('');
      setHighlight(0);
      setRefreshing(false);
    });
    api.picker.ready();
    const focusTimer = window.setTimeout(() => searchRef.current?.focus(), 120);
    return () => {
      off();
      window.clearTimeout(focusTimer);
    };
  }, []);

  const filtered = useMemo(() => {
    const list = sources ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((source) => source.name.toLowerCase().includes(q));
  }, [sources, query]);

  useEffect(() => {
    setHighlight((prev) => Math.min(Math.max(0, prev), Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

  const choose = useCallback((source: PickerSource) => {
    if (selectingRef.current) return;
    selectingRef.current = true;
    setSelectingId(source.id);
    void api.picker.select(source.id);
  }, []);

  const refresh = useCallback(async () => {
    if (refreshing || selectingRef.current) return;
    setRefreshing(true);
    try {
      await api.picker.refresh();
    } finally {
      window.setTimeout(() => setRefreshing(false), 350);
    }
  }, [refreshing]);

  const cancel = useCallback(() => {
    if (selectingRef.current) return;
    void api.picker.cancel();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (selectingRef.current) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        cancel();
        return;
      }
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        event.preventDefault();
        setHighlight((prev) => Math.min(filtered.length - 1, prev + 1));
        return;
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        event.preventDefault();
        setHighlight((prev) => Math.max(0, prev - 1));
        return;
      }
      if (event.key === 'Enter') {
        const target = filtered[highlight];
        if (target) {
          event.preventDefault();
          choose(target);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cancel, choose, filtered, highlight]);

  const loading = sources === null;
  const total = sources?.length ?? 0;

  return (
    <div className="picker-root">
      <header className="picker-top drag-window">
        <div className="picker-brand">
          <BrandMark size={30} />
          <div className="picker-brand-copy">
            <span className="picker-title">Choose a window</span>
            <span className="picker-sub">
              {loading ? 'Looking for open windows…' : `${total} window${total === 1 ? '' : 's'} available`}
            </span>
          </div>
        </div>
        <div className="picker-tools no-drag">
          <label className="picker-search">
            <Search size={15} />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter by window title…"
              aria-label="Filter windows"
              disabled={Boolean(selectingId)}
              data-testid="picker-search"
            />
            {query ? (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear filter">
                <X size={13} />
              </button>
            ) : null}
          </label>
          <button
            type="button"
            className="picker-icon-btn"
            onClick={() => void refresh()}
            title="Refresh window list"
            aria-label="Refresh window list"
            disabled={refreshing || Boolean(selectingId)}
          >
            <RefreshCw size={16} className={cx(refreshing && 'spin')} />
          </button>
          <button
            type="button"
            className="picker-cancel"
            onClick={cancel}
            disabled={Boolean(selectingId)}
            data-testid="picker-cancel"
          >
            Cancel
          </button>
        </div>
      </header>

      <div className="picker-body">
        {loading ? (
          <div className="picker-empty">
            <Loader2 size={26} className="spin" />
            <h3>Scanning open windows…</h3>
            <p>This only takes a moment.</p>
          </div>
        ) : null}

        {!loading && total === 0 ? (
          <div className="picker-empty">
            <div className="picker-empty-icon">
              <AppWindow size={28} />
            </div>
            <h3>No capturable windows found</h3>
            <p>Open the app or page you want to capture, then refresh the list.</p>
            <div className="picker-empty-actions">
              <button type="button" className="picker-btn-primary" onClick={() => void refresh()}>
                <RefreshCw size={15} /> Refresh list
              </button>
              <button type="button" className="picker-btn-ghost" onClick={cancel}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {!loading && total > 0 && filtered.length === 0 ? (
          <div className="picker-empty">
            <div className="picker-empty-icon">
              <Search size={26} />
            </div>
            <h3>No windows match “{query.trim()}”</h3>
            <p>Try a shorter phrase, or clear the filter to see every open window.</p>
            <div className="picker-empty-actions">
              <button type="button" className="picker-btn-ghost" onClick={() => setQuery('')}>
                Clear filter
              </button>
            </div>
          </div>
        ) : null}

        {filtered.length > 0 ? (
          <div className="picker-grid" role="listbox" aria-label="Open windows" data-testid="picker-grid">
            {filtered.map((source, index) => {
              const selecting = selectingId === source.id;
              return (
                <button
                  key={source.id}
                  type="button"
                  role="option"
                  aria-selected={highlight === index}
                  className={cx(
                    'picker-card',
                    highlight === index && 'is-highlighted',
                    selecting && 'is-selecting',
                    Boolean(selectingId) && !selecting && 'is-dimmed',
                  )}
                  onMouseEnter={() => setHighlight(index)}
                  onClick={() => choose(source)}
                  onDoubleClick={() => choose(source)}
                  disabled={Boolean(selectingId)}
                  data-testid="picker-card"
                >
                  <span className="picker-thumb">
                    <img src={source.thumbnail} alt="" draggable={false} />
                    {selecting ? (
                      <span className="picker-capturing">
                        <Loader2 size={22} className="spin" />
                        <span>Capturing…</span>
                      </span>
                    ) : (
                      <span className="picker-pick">
                        <AppWindow size={14} />
                        Capture this window
                      </span>
                    )}
                  </span>
                  <span className="picker-card-meta">
                    {source.appIcon ? (
                      <img className="picker-app-icon" src={source.appIcon} alt="" draggable={false} />
                    ) : (
                      <span className="picker-app-icon picker-app-icon-fallback">
                        <AppWindow size={13} />
                      </span>
                    )}
                    <span className="picker-card-name" title={source.name}>
                      {source.name}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <footer className="picker-foot">
        <span className="picker-foot-tip">
          <kbd>←</kbd>
          <kbd>→</kbd> move
          <span className="picker-foot-sep" />
          <kbd>Enter</kbd> capture
          <span className="picker-foot-sep" />
          <kbd>Esc</kbd> cancel
        </span>
        <span>Click a window to grab a fresh, high-resolution capture</span>
      </footer>
    </div>
  );
}
