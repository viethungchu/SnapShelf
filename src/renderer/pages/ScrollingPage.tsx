import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Image as ImageIcon,
  Info,
  Loader2,
  Plus,
  Repeat,
  X,
} from 'lucide-react';
import type { ScrollingState } from '@shared/types';
import { api, cx } from '@/lib/api';

const INITIAL_STATE: ScrollingState = {
  count: 0,
  width: 0,
  height: 0,
  previewUrl: null,
  busy: false,
  message: 'Preparing your stitching panel…',
  tone: 'info',
  regionLabel: '',
  maxHeightReached: false,
};

export function ScrollingPage() {
  const [state, setState] = useState<ScrollingState>(INITIAL_STATE);
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    const off = api.scrolling.onState((next) => {
      setState(next);
      if (!next.busy) setFinishing(false);
    });
    api.scrolling.ready();
    return off;
  }, []);

  const busy = state.busy || finishing;

  const captureNext = () => {
    if (busy) return;
    void api.scrolling.next();
  };

  const finish = () => {
    if (busy || state.count === 0) return;
    setFinishing(true);
    void api.scrolling.finish();
  };

  const cancel = () => {
    void api.scrolling.cancel();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        void api.scrolling.cancel();
      }
      if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        captureNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const MessageIcon =
    state.tone === 'error' ? AlertCircle : state.tone === 'success' ? CheckCircle2 : Info;

  return (
    <div className="scroll-root">
      <header className="scroll-head">
        <span className="scroll-head-icon">
          <Repeat size={16} />
        </span>
        <div className="scroll-head-copy">
          <strong>Scrolling capture</strong>
          <span>{state.regionLabel || 'Stitch a long page frame by frame'}</span>
        </div>
        <button
          type="button"
          className="scroll-close"
          onClick={cancel}
          aria-label="Cancel scrolling capture"
          title="Cancel"
          data-testid="scroll-close"
        >
          <X size={16} />
        </button>
      </header>

      <div className="scroll-preview">
        {state.previewUrl ? (
          <>
            <img src={state.previewUrl} alt="Stitched preview" draggable={false} />
            <span className="scroll-preview-badge">
              {state.width} × {state.height} px
            </span>
          </>
        ) : (
          <div className="scroll-preview-empty">
            {state.busy ? <Loader2 size={24} className="spin" /> : <ImageIcon size={24} />}
            <span>Your stitched preview will appear here</span>
          </div>
        )}
        {state.busy ? (
          <div className="scroll-preview-busy">
            <Loader2 size={20} className="spin" />
          </div>
        ) : null}
      </div>

      <div className="scroll-stats">
        <div className="scroll-stat">
          <span>Frames</span>
          <strong data-testid="scroll-count">{state.count}</strong>
        </div>
        <div className="scroll-stat">
          <span>Total height</span>
          <strong data-testid="scroll-height">{state.height ? `${state.height} px` : '—'}</strong>
        </div>
        <div className="scroll-stat">
          <span>Width</span>
          <strong>{state.width ? `${state.width} px` : '—'}</strong>
        </div>
      </div>

      <div className={cx('scroll-msg', `tone-${state.tone}`)} role="status" data-testid="scroll-message">
        {state.busy ? <Loader2 size={15} className="spin" /> : <MessageIcon size={15} />}
        <span>{state.message}</span>
      </div>

      <div className="scroll-actions">
        <button
          type="button"
          className="scroll-btn scroll-btn-primary"
          onClick={captureNext}
          disabled={busy}
          data-testid="scroll-next"
        >
          {busy && state.count === 0 ? <Loader2 size={16} className="spin" /> : <Plus size={16} />}
          {state.count === 0 ? 'Capture first frame' : 'Capture next frame'}
        </button>
        <div className="scroll-actions-row">
          <button
            type="button"
            className="scroll-btn scroll-btn-finish"
            onClick={finish}
            disabled={busy || state.count === 0}
            data-testid="scroll-finish"
          >
            {finishing ? <Loader2 size={15} className="spin" /> : <CheckCircle2 size={15} />}
            Finish &amp; save
          </button>
          <button
            type="button"
            className="scroll-btn scroll-btn-ghost"
            onClick={cancel}
            data-testid="scroll-cancel"
          >
            Cancel
          </button>
        </div>
      </div>

      <p className="scroll-tip">
        {state.count === 0
          ? 'This panel hides itself while each frame is taken. Scroll the page behind it before capturing the next frame.'
          : 'Scroll down a little, then capture again. Matching rows are detected and stitched automatically.'}
      </p>
    </div>
  );
}
