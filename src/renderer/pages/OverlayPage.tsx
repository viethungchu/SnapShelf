import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Maximize2, MousePointer2 } from 'lucide-react';
import type { OverlayInitPayload } from '@shared/types';
import { api } from '@/lib/api';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface CursorState {
  x: number;
  y: number;
  visible: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalize(x1: number, y1: number, x2: number, y2: number): Box {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
  };
}

function hintFor(payload: OverlayInitPayload): string {
  if (payload.mode === 'scrolling') {
    return 'Drag over the content you want to stitch into one long screenshot';
  }
  if (payload.mode === 'delayed') {
    return 'Drag to choose the area — the countdown starts after you release';
  }
  return 'Drag to choose the area you want to capture';
}

export function OverlayPage() {
  const [payload, setPayload] = useState<OverlayInitPayload | null>(null);
  const [rect, setRect] = useState<Box | null>(null);
  const [dragging, setDragging] = useState(false);
  const [cursor, setCursor] = useState<CursorState>({ x: 0, y: 0, visible: false });
  const [submitting, setSubmitting] = useState(false);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });

  const payloadRef = useRef<OverlayInitPayload | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const rectRef = useRef<Box | null>(null);
  const draggingRef = useRef(false);
  const submittedRef = useRef(false);

  useEffect(() => {
    const off = api.overlay.onInit((next) => {
      payloadRef.current = next;
      setPayload(next);
    });
    api.overlay.ready();
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => {
      off();
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const setBox = useCallback((box: Box | null) => {
    rectRef.current = box;
    setRect(box);
  }, []);

  const scale = useCallback(() => {
    const info = payloadRef.current;
    const img = imgRef.current;
    if (!info) return { x: 1, y: 1 };
    const imgRect = img?.getBoundingClientRect();
    const width = imgRect && imgRect.width > 0 ? imgRect.width : info.viewportWidth || window.innerWidth;
    const height = imgRect && imgRect.height > 0 ? imgRect.height : info.viewportHeight || window.innerHeight;
    return { x: info.imageWidth / width, y: info.imageHeight / height };
  }, []);

  const submitFull = useCallback(() => {
    const info = payloadRef.current;
    if (!info || submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    void api.overlay.select({ displayId: info.displayId, full: true });
  }, []);

  const submitRect = useCallback(
    (box: Box) => {
      const info = payloadRef.current;
      if (!info || submittedRef.current) return;
      const s = scale();
      const x = clamp(Math.round(box.x * s.x), 0, info.imageWidth - 1);
      const y = clamp(Math.round(box.y * s.y), 0, info.imageHeight - 1);
      const width = clamp(Math.round(box.w * s.x), 1, info.imageWidth - x);
      const height = clamp(Math.round(box.h * s.y), 1, info.imageHeight - y);
      submittedRef.current = true;
      setSubmitting(true);
      void api.overlay.select({
        displayId: info.displayId,
        full: width >= info.imageWidth - 1 && height >= info.imageHeight - 1 && x === 0 && y === 0,
        rect: { x, y, width, height },
      });
    },
    [scale],
  );

  const cancel = useCallback(() => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    void api.overlay.cancel();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (draggingRef.current) {
          draggingRef.current = false;
          startRef.current = null;
          setDragging(false);
          setBox(null);
        } else {
          cancel();
        }
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        if (draggingRef.current) return;
        const current = rectRef.current;
        if (current && current.w >= 4 && current.h >= 4) submitRect(current);
        else submitFull();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cancel, setBox, submitFull, submitRect]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !payloadRef.current || submittedRef.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const x = clamp(event.clientX, 0, window.innerWidth);
    const y = clamp(event.clientY, 0, window.innerHeight);
    startRef.current = { x, y };
    draggingRef.current = true;
    setDragging(true);
    setBox({ x, y, w: 0, h: 0 });
    setCursor({ x, y, visible: true });
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const x = clamp(event.clientX, 0, window.innerWidth);
    const y = clamp(event.clientY, 0, window.innerHeight);
    setCursor({ x, y, visible: true });
    if (!draggingRef.current || !startRef.current) return;
    const box = normalize(startRef.current.x, startRef.current.y, x, y);
    setBox({ ...box, w: Math.min(box.w, window.innerWidth - box.x), h: Math.min(box.h, window.innerHeight - box.y) });
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>, cancelled = false) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // pointer capture might already be gone
    }
    const start = startRef.current;
    startRef.current = null;
    if (cancelled || !start) {
      setBox(null);
      return;
    }
    const x = clamp(event.clientX, 0, window.innerWidth);
    const y = clamp(event.clientY, 0, window.innerHeight);
    const box = normalize(start.x, start.y, x, y);
    const clamped: Box = {
      x: box.x,
      y: box.y,
      w: Math.min(box.w, window.innerWidth - box.x),
      h: Math.min(box.h, window.innerHeight - box.y),
    };
    if (clamped.w < 5 || clamped.h < 5) {
      setBox(null);
      return;
    }
    setBox(clamped);
    submitRect(clamped);
  };

  const info = payload;
  const sc = scale();
  const showMagnifier = Boolean(info) && cursor.visible && !submitting;

  let dim: { top: number; left: number; w: number; h: number }[] = [];
  if (rect) {
    const vw = viewport.w;
    const vh = viewport.h;
    dim = [
      { left: 0, top: 0, w: vw, h: rect.y },
      { left: 0, top: rect.y + rect.h, w: vw, h: Math.max(0, vh - rect.y - rect.h) },
      { left: 0, top: rect.y, w: rect.x, h: rect.h },
      { left: rect.x + rect.w, top: rect.y, w: Math.max(0, vw - rect.x - rect.w), h: rect.h },
    ];
  }

  const physicalW = rect ? Math.round(rect.w * sc.x) : 0;
  const physicalH = rect ? Math.round(rect.h * sc.y) : 0;
  const cursorPhysicalX = cursor.visible && info ? clamp(Math.round(cursor.x * sc.x), 0, info.imageWidth) : 0;
  const cursorPhysicalY = cursor.visible && info ? clamp(Math.round(cursor.y * sc.y), 0, info.imageHeight) : 0;

  // Magnifier placement: keep the loupe inside the viewport.
  const magW = 136;
  const magH = 106;
  const magZoom = 2.4;
  let magLeft = 0;
  let magTop = 0;
  if (showMagnifier) {
    magLeft = cursor.x + 26;
    magTop = cursor.y + 26;
    if (magLeft + magW > viewport.w - 8) magLeft = cursor.x - magW - 26;
    if (magTop + magH > viewport.h - 8) magTop = cursor.y - magH - 26;
    magLeft = clamp(magLeft, 8, Math.max(8, viewport.w - magW - 8));
    magTop = clamp(magTop, 8, Math.max(8, viewport.h - magH - 8));
  }

  const badgeAbove = rect ? rect.y >= 52 : false;
  const badgeLeft = rect ? clamp(rect.x, 10, Math.max(10, viewport.w - 210)) : 0;
  const badgeTop = rect ? (badgeAbove ? rect.y - 40 : Math.min(viewport.h - 40, rect.y + rect.h + 10)) : 0;

  return (
    <div
      className="ov-root"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => finishDrag(event, false)}
      onPointerCancel={(event) => finishDrag(event, true)}
      onPointerLeave={() => {
        if (!draggingRef.current) setCursor((prev) => ({ ...prev, visible: false }));
      }}
      onContextMenu={(event) => event.preventDefault()}
      data-testid="ov-root"
    >
      {info ? (
        <img
          ref={imgRef}
          className="ov-image"
          src={info.imageUrl}
          alt=""
          draggable={false}
          onLoad={() => setViewport({ w: window.innerWidth, h: window.innerHeight })}
        />
      ) : null}

      {info ? (
        <div className="ov-dim" aria-hidden="true">
          {dim.length === 0 ? (
            <div className="ov-dim-piece" style={{ left: 0, top: 0, width: '100%', height: '100%' }} />
          ) : (
            dim.map((piece, index) => (
              <div
                key={index}
                className="ov-dim-piece"
                style={{ left: piece.left, top: piece.top, width: piece.w, height: piece.h }}
              />
            ))
          )}
        </div>
      ) : null}

      {dragging && cursor.visible ? (
        <>
          <div className="ov-cross ov-cross-v" style={{ left: cursor.x }} aria-hidden="true" />
          <div className="ov-cross ov-cross-h" style={{ top: cursor.y }} aria-hidden="true" />
        </>
      ) : null}

      {rect && rect.w > 0 && rect.h > 0 ? (
        <>
          <div
            className="ov-selection"
            style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
            aria-hidden="true"
          >
            <span className="ov-corner ov-corner-tl" />
            <span className="ov-corner ov-corner-tr" />
            <span className="ov-corner ov-corner-bl" />
            <span className="ov-corner ov-corner-br" />
          </div>
          <div className="ov-size" style={{ left: badgeLeft, top: badgeTop }} data-testid="ov-size">
            <span className="ov-size-dims">
              {submitting ? (
                'Capturing…'
              ) : (
                <>
                  {physicalW} × {physicalH}
                  <em>px</em>
                </>
              )}
            </span>
            {dragging && !submitting ? <span className="ov-size-tip">Release to capture</span> : null}
          </div>
        </>
      ) : null}

      {showMagnifier && info ? (
        <div
          className="ov-magnifier"
          style={{ left: magLeft, top: magTop, width: magW, height: magH }}
          aria-hidden="true"
        >
          <div
            className="ov-magnifier-view"
            style={{
              backgroundImage: `url("${info.imageUrl}")`,
              backgroundSize: `${Math.max(1, viewport.w) * magZoom}px ${Math.max(1, viewport.h) * magZoom}px`,
              backgroundPosition: `${-(cursor.x * magZoom - magW / 2)}px ${-(cursor.y * magZoom - (magH - 24) / 2)}px`,
            }}
          >
            <span className="ov-mag-cross-v" />
            <span className="ov-mag-cross-h" />
          </div>
          <div className="ov-magnifier-label">
            {cursorPhysicalX}, {cursorPhysicalY} px
          </div>
        </div>
      ) : null}

      {info ? (
        <div className="ov-top" aria-hidden="true">
          <div className="ov-hint-pill">
            <MousePointer2 size={15} />
            <span className="ov-hint-title">{info.title}</span>
            <span className="ov-hint-sep" />
            <span className="ov-hint-text">{hintFor(info)}</span>
          </div>
        </div>
      ) : null}

      {info ? (
        <div className="ov-bottom" aria-hidden="true">
          <div className="ov-keys">
            <span>
              <kbd>Drag</kbd> select area
            </span>
            <span>
              <kbd>Enter</kbd>{' '}
              <Maximize2 size={11} style={{ verticalAlign: '-1px', marginRight: 2 }} />
              full display
            </span>
            <span>
              <kbd>Esc</kbd> cancel
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
