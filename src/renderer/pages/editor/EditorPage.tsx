import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCheck,
  Copy,
  Crop as CropIcon,
  Image as ImageIcon,
  Info,
  Layers,
  Loader2,
  Maximize,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CaptureItem } from '@shared/types';
import { BrandMark } from '@/components/BrandMark';
import { api, cx } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import { useApp } from '@/state/AppContext';
import {
  COLOR_PALETTE,
  DEFAULT_CORAL,
  DEFAULT_DARK,
  DEFAULT_HIGHLIGHT,
  TOOLS,
  annotationBounds,
  annotationLabel,
  canvasToBytes,
  clampCropRect,
  clampPointToImage,
  constrainCropRect,
  createAnnotationForTool,
  cropDocToBase,
  drawBaseAndAnnotations,
  drawCropOverlay,
  drawSelectionOverlay,
  flattenDoc,
  getHandles,
  getMeasureContext,
  hitTestAnnotation,
  isDraftTooSmall,
  loadImage,
  nextStepNumber,
  normalizeRect,
  resizeWithHandle,
  rotateDocToBase,
  styleMetrics,
  toolDef,
  translateAnnotation,
  updateDraft,
  withPenPoint,
  type Annotation,
  type BaseImage,
  type EditorDoc,
  type EditorStyle,
  type HandleId,
  type InkAnnotation,
  type Point,
  type Rect,
  type SizeChoice,
  type TextAnnotation,
  type ToolId,
} from './model';

type Interaction =
  | { kind: 'draw'; tool: ToolId; startDoc: EditorDoc; draftId: string; start: Point }
  | { kind: 'move'; startDoc: EditorDoc; annId: string; start: Point; original: Annotation }
  | {
      kind: 'resize';
      startDoc: EditorDoc;
      annId: string;
      handle: HandleId;
      start: Point;
      original: Annotation;
    }
  | { kind: 'crop-new'; start: Point }
  | { kind: 'crop-move'; start: Point; original: Rect }
  | { kind: 'crop-resize'; handle: HandleId; start: Point; original: Rect };

interface CropHandle {
  id: HandleId;
  x: number;
  y: number;
  cursor: string;
}

function cropHandles(rect: Rect): CropHandle[] {
  const { x, y, w, h } = rect;
  return [
    { id: 'nw', x, y, cursor: 'nwse-resize' },
    { id: 'n', x: x + w / 2, y, cursor: 'ns-resize' },
    { id: 'ne', x: x + w, y, cursor: 'nesw-resize' },
    { id: 'e', x: x + w, y: y + h / 2, cursor: 'ew-resize' },
    { id: 'se', x: x + w, y: y + h, cursor: 'nwse-resize' },
    { id: 's', x: x + w / 2, y: y + h, cursor: 'ns-resize' },
    { id: 'sw', x, y: y + h, cursor: 'nesw-resize' },
    { id: 'w', x, y: y + h / 2, cursor: 'ew-resize' },
  ];
}

function resizeCropRect(rect: Rect, handle: HandleId, dx: number, dy: number, width: number, height: number): Rect {
  let left = rect.x;
  let top = rect.y;
  let right = rect.x + rect.w;
  let bottom = rect.y + rect.h;
  if (handle.includes('w')) left = Math.min(right - 12, Math.max(0, left + dx));
  if (handle.includes('e')) right = Math.max(left + 12, Math.min(width, right + dx));
  if (handle.includes('n')) top = Math.min(bottom - 12, Math.max(0, top + dy));
  if (handle.includes('s')) bottom = Math.max(top + 12, Math.min(height, bottom + dy));
  return { x: left, y: top, w: right - left, h: bottom - top };
}

function nearestSize(values: Record<SizeChoice, number>, value: number): SizeChoice {
  const choices: SizeChoice[] = ['S', 'M', 'L'];
  let best: SizeChoice = 'M';
  let bestDiff = Infinity;
  for (const choice of choices) {
    const diff = Math.abs(values[choice] - value);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = choice;
    }
  }
  return best;
}

function sizeOfAnnotation(ann: Annotation, baseWidth: number): SizeChoice | null {
  const m = styleMetrics(baseWidth);
  switch (ann.type) {
    case 'text':
      return nearestSize(m.font, ann.fontSize);
    case 'step':
      return nearestSize(m.radius, ann.radius);
    case 'highlight':
      return nearestSize(m.highlight, ann.strokeWidth);
    case 'rect':
    case 'ellipse':
    case 'arrow':
    case 'line':
    case 'pen':
      return nearestSize(m.stroke, ann.strokeWidth);
    default:
      return null;
  }
}

function annotationWithSize(ann: Annotation, size: SizeChoice, baseWidth: number): Annotation {
  const m = styleMetrics(baseWidth);
  switch (ann.type) {
    case 'text':
      return { ...ann, fontSize: m.font[size] };
    case 'step':
      return { ...ann, radius: m.radius[size] };
    case 'highlight':
      return { ...ann, strokeWidth: m.highlight[size] };
    case 'rect':
    case 'ellipse':
    case 'arrow':
    case 'line':
    case 'pen':
      return { ...ann, strokeWidth: m.stroke[size] };
    default:
      return ann;
  }
}

const TOOL_KEYS: Record<string, ToolId> = {
  v: 'select',
  c: 'crop',
  b: 'blur',
  d: 'redact',
  r: 'rect',
  o: 'ellipse',
  a: 'arrow',
  l: 'line',
  p: 'pen',
  h: 'highlight',
  t: 'text',
  n: 'step',
};

const TOOL_BY_ID = Object.fromEntries(TOOLS.map((t) => [t.id, t])) as Record<ToolId, (typeof TOOLS)[number]>;

export function EditorPage({ id }: { id: string }) {
  const { toast, navigateTo } = useApp();

  // -------------------------------------------------------------------------
  // Core document state
  // -------------------------------------------------------------------------
  const [item, setItem] = useState<CaptureItem | null>(null);
  const [doc, setDocState] = useState<EditorDoc | null>(null);
  const docRef = useRef<EditorDoc | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const pastRef = useRef<EditorDoc[]>([]);
  const futureRef = useRef<EditorDoc[]>([]);
  const [historyTick, setHistoryTick] = useState(0);
  const revisionRef = useRef(0);

  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [copying, setCopying] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [saveTick, setSaveTick] = useState(0);

  // -------------------------------------------------------------------------
  // Tools, style, selection, editing and viewport
  // -------------------------------------------------------------------------
  const [tool, setToolState] = useState<ToolId>('select');
  const toolRef = useRef<ToolId>('select');
  const [style, setStyleState] = useState<EditorStyle>({
    color: DEFAULT_CORAL,
    size: 'M',
    blurStrength: 20,
  });
  const styleRef = useRef(style);
  styleRef.current = style;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [crop, setCropState] = useState<Rect | null>(null);
  const cropRef = useRef<Rect | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editingRef = useRef<{ id: string; startDoc: EditorDoc } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const [fitMode, setFitModeState] = useState(true);
  const fitModeRef = useRef(true);
  const [hoverCursor, setHoverCursor] = useState('default');
  const [interactionActive, setInteractionActive] = useState(false);
  const interactionRef = useRef<Interaction | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const selectedAnn = useMemo(
    () => doc?.annotations.find((ann) => ann.id === selectedId) ?? null,
    [doc, selectedId],
  );
  const editingAnn = useMemo(
    () => (doc && editingId ? (doc.annotations.find((a) => a.id === editingId) as TextAnnotation | undefined) ?? null : null),
    [doc, editingId],
  );

  const setDocBoth = useCallback((next: EditorDoc) => {
    docRef.current = next;
    revisionRef.current += 1;
    setDocState(next);
  }, []);

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    setDirty(true);
  }, []);

  const setFitMode = useCallback((next: boolean) => {
    fitModeRef.current = next;
    setFitModeState(next);
  }, []);

  const setCrop = useCallback((next: Rect | null) => {
    cropRef.current = next;
    setCropState(next);
  }, []);

  const pushPast = useCallback((snapshot: EditorDoc) => {
    pastRef.current = [...pastRef.current.slice(-39), snapshot];
    futureRef.current = [];
    setHistoryTick((t) => t + 1);
  }, []);

  const commitDoc = useCallback(
    (next: EditorDoc, historyBase: EditorDoc | null = docRef.current) => {
      if (historyBase) pushPast(historyBase);
      setDocBoth(next);
      markDirty();
    },
    [markDirty, pushPast, setDocBoth],
  );

  // -------------------------------------------------------------------------
  // Load the capture
  // -------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await api.library.read(id);
        const src = await loadImage(result.dataUrl);
        if (cancelled) return;
        const width = src.naturalWidth || result.item.width;
        const height = src.naturalHeight || result.item.height;
        const base: BaseImage = { dataUrl: result.dataUrl, src, width, height };
        const initial: EditorDoc = { base, annotations: [] };
        docRef.current = initial;
        setDocState(initial);
        setItem(result.item);
        setStyleState({
          color: DEFAULT_CORAL,
          size: 'M',
          blurStrength: Math.max(8, Math.round(width / 90 / 2) * 2),
        });
        setLoaded(true);
      } catch (error) {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : String(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // -------------------------------------------------------------------------
  // Fit / zoom
  // -------------------------------------------------------------------------
  const computeFit = useCallback(() => {
    const stage = stageRef.current;
    const current = docRef.current;
    if (!stage || !current) return 1;
    const availableW = Math.max(140, stage.clientWidth - 96);
    const availableH = Math.max(140, stage.clientHeight - 96);
    return Math.max(0.04, Math.min(1, availableW / current.base.width, availableH / current.base.height));
  }, []);

  useEffect(() => {
    if (!loaded || !doc) return;
    if (fitMode) setZoom(computeFit());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, fitMode, doc?.base.width, doc?.base.height]);

  useEffect(() => {
    if (!loaded) return;
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => {
      if (fitModeRef.current) setZoom(computeFit());
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [loaded, computeFit]);

  const zoomBy = useCallback((factor: number) => {
    fitModeRef.current = false;
    setFitModeState(false);
    setZoom((prev) => Math.max(0.04, Math.min(5, prev * factor)));
  }, []);

  const fitToScreen = useCallback(() => {
    fitModeRef.current = true;
    setFitModeState(true);
    setZoom(computeFit());
  }, [computeFit]);

  const actualSize = useCallback(() => {
    fitModeRef.current = false;
    setFitModeState(false);
    setZoom(1);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      zoomBy(event.deltaY < 0 ? 1.12 : 1 / 1.12);
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [loaded, zoomBy]);

  // -------------------------------------------------------------------------
  // Saving
  // -------------------------------------------------------------------------
  async function saveCurrent(options: { silent?: boolean } = {}): Promise<boolean> {
    const current = docRef.current;
    if (!current) return false;
    if (savingRef.current) {
      // Wait for the in-flight save, then save again if edits are still pending.
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    const snapshot = docRef.current;
    if (!snapshot) return false;
    const excludeId = editingRef.current?.id ?? null;
    savingRef.current = true;
    setSaving(true);
    const startRev = revisionRef.current;
    try {
      const canvas = flattenDoc(snapshot, { excludeTextId: excludeId });
      const bytes = await canvasToBytes(canvas, 'image/png');
      const updated = await api.library.saveEdited({
        id,
        bytes,
        width: canvas.width,
        height: canvas.height,
      });
      setItem(updated);
      if (revisionRef.current === startRev) {
        dirtyRef.current = false;
        setDirty(false);
        setSavedAt(Date.now());
      }
      if (!options.silent) toast('Changes saved.', 'success');
      return true;
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'error');
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
      setSaveTick((t) => t + 1);
    }
  }

  useEffect(() => {
    if (!dirty || !loaded) return;
    const timer = window.setTimeout(() => {
      if (!dirtyRef.current) return;
      if (interactionRef.current || editingRef.current || savingRef.current) {
        setSaveTick((t) => t + 1);
        return;
      }
      void saveCurrent({ silent: true });
    }, 1400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, doc, saveTick, loaded]);

  async function copyAndClose() {
    if (editingRef.current) finishEditing(false);
    if (copying) return;
    setCopying(true);
    try {
      const current = docRef.current;
      if (!current) return;
      const startRev = revisionRef.current;
      const canvas = flattenDoc(current);
      const bytes = await canvasToBytes(canvas, 'image/png');
      const copied = await api.library.copyImageBytes(bytes);
      const updated = await api.library.saveEdited({
        id,
        bytes,
        width: canvas.width,
        height: canvas.height,
      });
      setItem(updated);
      if (revisionRef.current === startRev) {
        dirtyRef.current = false;
        setDirty(false);
        setSavedAt(Date.now());
      }
      toast(
        copied ? 'Copied to clipboard and saved.' : 'Saved. Clipboard copy was not available.',
        copied ? 'success' : 'info',
      );
      navigateTo('/');
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setCopying(false);
    }
  }

  async function handleBack() {
    if (editingRef.current) finishEditing(false);
    if (dirtyRef.current) {
      const ok = await saveCurrent({ silent: true });
      if (!ok) return;
    }
    navigateTo('/');
  }

  // -------------------------------------------------------------------------
  // History
  // -------------------------------------------------------------------------
  function restoreDoc(snapshot: EditorDoc) {
    docRef.current = snapshot;
    revisionRef.current += 1;
    setDocState(snapshot);
    setSelectedId(null);
    setCrop(null);
  }

  function undo() {
    const previous = pastRef.current[pastRef.current.length - 1];
    const current = docRef.current;
    if (!previous || !current) return;
    futureRef.current = [current, ...futureRef.current].slice(0, 40);
    pastRef.current = pastRef.current.slice(0, -1);
    setHistoryTick((t) => t + 1);
    restoreDoc(previous);
    markDirty();
    if (previous.base.width !== current.base.width || previous.base.height !== current.base.height) {
      setFitMode(true);
    }
  }

  function redo() {
    const next = futureRef.current[0];
    const current = docRef.current;
    if (!next || !current) return;
    pastRef.current = [...pastRef.current.slice(-39), current];
    futureRef.current = futureRef.current.slice(1);
    setHistoryTick((t) => t + 1);
    restoreDoc(next);
    markDirty();
    if (next.base.width !== current.base.width || next.base.height !== current.base.height) {
      setFitMode(true);
    }
  }

  // -------------------------------------------------------------------------
  // Text editing
  // -------------------------------------------------------------------------
  function startText(point: Point) {
    const current = docRef.current;
    if (!current) return;
    const ann = createAnnotationForTool('text', point, styleRef.current, current.base.width, 0) as TextAnnotation | null;
    if (!ann) return;
    editingRef.current = { id: ann.id, startDoc: current };
    setEditingId(ann.id);
    setSelectedId(null);
    setDocBoth({ base: current.base, annotations: [...current.annotations, ann] });
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }

  function finishEditing(cancel = false) {
    const editing = editingRef.current;
    if (!editing) return;
    editingRef.current = null;
    setEditingId(null);
    const current = docRef.current;
    if (!current) return;
    const ann = current.annotations.find((a) => a.id === editing.id) as TextAnnotation | undefined;
    if (cancel || !ann || !ann.text.trim()) {
      docRef.current = editing.startDoc;
      revisionRef.current += 1;
      setDocState(editing.startDoc);
      return;
    }
    commitDoc(current, editing.startDoc);
    setSelectedId(editing.id);
  }

  function updateEditingText(value: string) {
    const editing = editingRef.current;
    const current = docRef.current;
    if (!editing || !current) return;
    setDocBoth({
      base: current.base,
      annotations: current.annotations.map((ann) =>
        ann.id === editing.id && ann.type === 'text' ? { ...ann, text: value } : ann,
      ),
    });
  }

  const editingText = editingAnn?.text ?? '';
  useEffect(() => {
    const el = textareaRef.current;
    if (!el || !editingAnn) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(42, el.scrollHeight)}px`;
    const lines = editingText.split('\n');
    let longest = 8;
    const mctx = getMeasureContext();
    mctx.font = `700 ${editingAnn.fontSize}px "Manrope Variable", "Segoe UI", system-ui, sans-serif`;
    for (const line of lines) longest = Math.max(longest, mctx.measureText(line || ' ').width);
    const width = Math.max(220, Math.min(760, longest * zoom + 48));
    el.style.width = `${width}px`;
  }, [editingId, editingText, editingAnn, zoom]);

  // -------------------------------------------------------------------------
  // Tool / style / annotation actions
  // -------------------------------------------------------------------------
  function chooseTool(next: ToolId) {
    if (editingRef.current) finishEditing(false);
    if (next !== 'crop') setCrop(null);
    toolRef.current = next;
    setToolState(next);
    if (next !== 'select') setSelectedId(null);
    setHoverCursor(next === 'select' ? 'default' : next === 'text' ? 'text' : 'crosshair');
    setStyleState((prev) => {
      if (next === 'redact' && prev.color === DEFAULT_CORAL) return { ...prev, color: DEFAULT_DARK };
      if (next !== 'redact' && prev.color === DEFAULT_DARK) return { ...prev, color: DEFAULT_CORAL };
      if (next === 'highlight' && prev.color === DEFAULT_CORAL) return { ...prev, color: DEFAULT_HIGHLIGHT };
      if (next !== 'highlight' && prev.color === DEFAULT_HIGHLIGHT) return { ...prev, color: DEFAULT_CORAL };
      return prev;
    });
  }

  function updateSelected(updater: (ann: Annotation) => Annotation) {
    const current = docRef.current;
    if (!current || !selectedId) return;
    let changed = false;
    const annotations = current.annotations.map((ann) => {
      if (ann.id !== selectedId) return ann;
      const next = updater(ann);
      if (next !== ann) changed = true;
      return next;
    });
    if (!changed) return;
    commitDoc({ base: current.base, annotations }, current);
  }

  function deleteAnnotation(annId: string) {
    const current = docRef.current;
    if (!current) return;
    if (!current.annotations.some((a) => a.id === annId)) return;
    commitDoc(
      { base: current.base, annotations: current.annotations.filter((a) => a.id !== annId) },
      current,
    );
    if (selectedId === annId) setSelectedId(null);
  }

  function selectAnnotation(annId: string) {
    if (editingRef.current) finishEditing(false);
    if (toolRef.current !== 'select') chooseTool('select');
    setSelectedId(annId);
  }

  function pickColor(color: string) {
    if (toolRef.current === 'select' && selectedId) {
      updateSelected((ann) => (ann.color === color ? ann : { ...ann, color }));
    } else {
      setStyleState((prev) => ({ ...prev, color }));
    }
  }

  function pickSize(size: SizeChoice) {
    if (toolRef.current === 'select' && selectedId) {
      const current = docRef.current;
      if (!current) return;
      updateSelected((ann) => annotationWithSize(ann, size, current.base.width));
    }
    setStyleState((prev) => ({ ...prev, size }));
  }

  function pickBlurStrength(value: number) {
    setStyleState((prev) => ({ ...prev, blurStrength: value }));
    if (toolRef.current === 'select' && selectedId) {
      updateSelected((ann) => (ann.type === 'blur' && ann.blurStrength !== value ? { ...ann, blurStrength: value } : ann));
    }
  }

  async function applyCrop() {
    if (editingRef.current) finishEditing(false);
    const current = docRef.current;
    const rect = cropRef.current;
    if (!current || !rect) return;
    const clamped = clampCropRect(rect, current.base.width, current.base.height);
    if (clamped.w < 8 || clamped.h < 8) {
      toast('Drag a larger area to crop.', 'info');
      return;
    }
    try {
      const nextBase = await cropDocToBase(current, clamped);
      if (docRef.current !== current) return;
      commitDoc({ base: nextBase, annotations: [] }, current);
      setSelectedId(null);
      setCrop(null);
      fitModeRef.current = true;
      setFitModeState(true);
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'error');
    }
  }

  async function rotateCanvas(clockwise: boolean) {
    if (editingRef.current) finishEditing(false);
    const current = docRef.current;
    if (!current) return;
    try {
      const nextBase = await rotateDocToBase(current, clockwise);
      if (docRef.current !== current) return;
      commitDoc({ base: nextBase, annotations: [] }, current);
      setSelectedId(null);
      setCrop(null);
      fitModeRef.current = true;
      setFitModeState(true);
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'error');
    }
  }

  // -------------------------------------------------------------------------
  // Canvas rendering
  // -------------------------------------------------------------------------
  const displayW = doc ? Math.max(1, Math.round(doc.base.width * zoom)) : 0;
  const displayH = doc ? Math.max(1, Math.round(doc.base.height * zoom)) : 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    const current = doc;
    if (!canvas || !current) return;
    const cssW = Math.max(1, Math.round(current.base.width * zoom));
    const cssH = Math.max(1, Math.round(current.base.height * zoom));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.max(1, Math.round(cssW * dpr));
    const bh = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== bw) canvas.width = bw;
    if (canvas.height !== bh) canvas.height = bh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, bw, bh);
    ctx.setTransform(bw / current.base.width, 0, 0, bh / current.base.height, 0, 0);
    drawBaseAndAnnotations(ctx, current, { excludeTextId: editingId });
    if (toolRef.current === 'crop' && cropRef.current) {
      drawCropOverlay(ctx, cropRef.current, current.base.width, current.base.height, zoom);
    }
    if (tool === 'select' && selectedAnn && !editingId) {
      ctx.setTransform(bw / current.base.width, 0, 0, bh / current.base.height, 0, 0);
      drawSelectionOverlay(ctx, selectedAnn, zoom);
    }
  }, [doc, zoom, tool, selectedId, selectedAnn, crop, editingId, loaded]);

  // -------------------------------------------------------------------------
  // Pointer interaction
  // -------------------------------------------------------------------------
  function toImagePoint(event: ReactPointerEvent<HTMLCanvasElement>): Point {
    const canvas = canvasRef.current;
    const current = docRef.current;
    if (!canvas || !current) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * current.base.width;
    const y = ((event.clientY - rect.top) / Math.max(1, rect.height)) * current.base.height;
    return clampPointToImage({ x, y }, current.base.width, current.base.height);
  }

  function selectCursorAt(point: Point): string {
    const current = docRef.current;
    if (!current) return 'default';
    const z = zoomRef.current;
    const pad = 6 / z;
    if (selectedId) {
      const ann = current.annotations.find((a) => a.id === selectedId);
      if (ann) {
        for (const handle of getHandles(ann)) {
          if (Math.hypot((handle.x - point.x) * z, (handle.y - point.y) * z) <= 10) return handle.cursor;
        }
      }
    }
    for (let i = current.annotations.length - 1; i >= 0; i--) {
      if (hitTestAnnotation(current.annotations[i], point, pad)) return 'move';
    }
    return 'default';
  }

  function onPointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0) return;
    const canvas = canvasRef.current;
    const current = docRef.current;
    if (!canvas || !current) return;

    if (editingRef.current) {
      finishEditing(false);
      return;
    }

    const base = current.base;
    const point = toImagePoint(event);
    const toolNow = toolRef.current;
    canvas.setPointerCapture(event.pointerId);
    setInteractionActive(true);

    if (toolNow === 'crop') {
      const existing = cropRef.current;
      if (existing) {
        const z = zoom;
        for (const handle of cropHandles(existing)) {
          if (Math.hypot((handle.x - point.x) * z, (handle.y - point.y) * z) <= 12) {
            interactionRef.current = { kind: 'crop-resize', handle: handle.id, start: point, original: existing };
            setHoverCursor(handle.cursor);
            return;
          }
        }
        if (
          point.x >= existing.x &&
          point.x <= existing.x + existing.w &&
          point.y >= existing.y &&
          point.y <= existing.y + existing.h
        ) {
          interactionRef.current = { kind: 'crop-move', start: point, original: existing };
          setHoverCursor('grabbing');
          return;
        }
      }
      setCrop({ x: point.x, y: point.y, w: 0, h: 0 });
      interactionRef.current = { kind: 'crop-new', start: point };
      setHoverCursor('crosshair');
      return;
    }

    if (toolNow === 'select') {
      const z = zoom;
      if (selectedId) {
        const ann = current.annotations.find((a) => a.id === selectedId);
        if (ann) {
          for (const handle of getHandles(ann)) {
            if (Math.hypot((handle.x - point.x) * z, (handle.y - point.y) * z) <= 10) {
              interactionRef.current = {
                kind: 'resize',
                startDoc: current,
                annId: ann.id,
                handle: handle.id,
                start: point,
                original: ann,
              };
              setHoverCursor(handle.cursor);
              return;
            }
          }
        }
      }
      for (let i = current.annotations.length - 1; i >= 0; i--) {
        const ann = current.annotations[i];
        if (hitTestAnnotation(ann, point, 5 / z)) {
          setSelectedId(ann.id);
          interactionRef.current = {
            kind: 'move',
            startDoc: current,
            annId: ann.id,
            start: point,
            original: ann,
          };
          setHoverCursor('grabbing');
          return;
        }
      }
      setSelectedId(null);
      setHoverCursor('default');
      return;
    }

    if (toolNow === 'step') {
      const ann = createAnnotationForTool('step', point, styleRef.current, base.width, nextStepNumber(current.annotations));
      if (ann) commitDoc({ base: base, annotations: [...current.annotations, ann] });
      setInteractionActive(false);
      return;
    }

    if (toolNow === 'text') {
      setInteractionActive(false);
      startText(point);
      return;
    }

    const draft = createAnnotationForTool(toolNow, point, styleRef.current, base.width, 0);
    if (!draft) {
      setInteractionActive(false);
      return;
    }
    interactionRef.current = { kind: 'draw', tool: toolNow, startDoc: current, draftId: draft.id, start: point };
    setSelectedId(null);
    setDocBoth({ base, annotations: [...current.annotations, draft] });
  }

  function onPointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    const current = docRef.current;
    if (!current) return;
    const point = toImagePoint(event);
    const interaction = interactionRef.current;

    if (!interaction) {
      if (toolRef.current === 'select') {
        const next = selectCursorAt(point);
        setHoverCursor((prev) => (prev === next ? prev : next));
      }
      return;
    }

    if (interaction.kind === 'draw') {
      const baseDraft = current.annotations.find((a) => a.id === interaction.draftId);
      if (!baseDraft) return;
      let updated: Annotation;
      if (baseDraft.type === 'pen' || baseDraft.type === 'highlight') {
        const liveDraft = current.annotations.find((a) => a.id === interaction.draftId) as InkAnnotation | undefined;
        if (!liveDraft) return;
        const len = liveDraft.points.length;
        const lx = liveDraft.points[len - 2];
        const ly = liveDraft.points[len - 1];
        const minDist = Math.max(1.2, 1 / zoom);
        if (Math.hypot(point.x - lx, point.y - ly) < minDist) return;
        updated = withPenPoint(liveDraft, point);
      } else {
        updated = updateDraft(baseDraft, interaction.start, point, event.shiftKey);
      }
      setDocBoth({
        base: interaction.startDoc.base,
        annotations: [...interaction.startDoc.annotations, updated],
      });
      return;
    }

    if (interaction.kind === 'move') {
      const dx = point.x - interaction.start.x;
      const dy = point.y - interaction.start.y;
      const moved = translateAnnotation(interaction.original, dx, dy);
      setDocBoth({
        base: interaction.startDoc.base,
        annotations: interaction.startDoc.annotations.map((ann) =>
          ann.id === interaction.annId ? moved : ann,
        ),
      });
      return;
    }

    if (interaction.kind === 'resize') {
      const dx = point.x - interaction.start.x;
      const dy = point.y - interaction.start.y;
      const resized = resizeWithHandle(interaction.original, interaction.handle, dx, dy);
      setDocBoth({
        base: interaction.startDoc.base,
        annotations: interaction.startDoc.annotations.map((ann) =>
          ann.id === interaction.annId ? resized : ann,
        ),
      });
      return;
    }

    if (interaction.kind === 'crop-new') {
      let x2 = point.x;
      let y2 = point.y;
      if (event.shiftKey) {
        const dx = point.x - interaction.start.x;
        const dy = point.y - interaction.start.y;
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        x2 = interaction.start.x + (dx < 0 ? -side : side);
        y2 = interaction.start.y + (dy < 0 ? -side : side);
      }
      const rect = normalizeRect(interaction.start.x, interaction.start.y, x2, y2);
      setCrop(constrainCropRect(rect, current.base.width, current.base.height));
      return;
    }

    if (interaction.kind === 'crop-move') {
      const dx = point.x - interaction.start.x;
      const dy = point.y - interaction.start.y;
      const orig = interaction.original;
      const x = Math.max(0, Math.min(current.base.width - orig.w, orig.x + dx));
      const y = Math.max(0, Math.min(current.base.height - orig.h, orig.y + dy));
      setCrop({ x, y, w: orig.w, h: orig.h });
      return;
    }

    if (interaction.kind === 'crop-resize') {
      const dx = point.x - interaction.start.x;
      const dy = point.y - interaction.start.y;
      setCrop(resizeCropRect(interaction.original, interaction.handle, dx, dy, current.base.width, current.base.height));
    }
  }

  function endInteraction(event: ReactPointerEvent<HTMLCanvasElement>, cancelled = false) {
    const interaction = interactionRef.current;
    const canvas = canvasRef.current;
    if (!interaction) return;
    interactionRef.current = null;
    setInteractionActive(false);
    if (canvas) {
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch {
        // pointer capture may already be released
      }
    }

    if (
      interaction.kind === 'crop-new' ||
      interaction.kind === 'crop-move' ||
      interaction.kind === 'crop-resize'
    ) {
      if (cancelled) {
        if (interaction.kind === 'crop-new') setCrop(null);
        else setCrop(interaction.original);
      }
      setHoverCursor(toolRef.current === 'crop' ? 'crosshair' : 'default');
      return;
    }

    const finalDoc = docRef.current;
    if (!finalDoc) return;

    if (cancelled) {
      setDocBoth(interaction.startDoc);
    } else if (interaction.kind === 'draw') {
      const draft = finalDoc.annotations.find((a) => a.id === interaction.draftId);
      if (!draft || isDraftTooSmall(draft)) {
        setDocBoth(interaction.startDoc);
      } else {
        commitDoc(finalDoc, interaction.startDoc);
      }
    } else {
      const changed =
        interaction.kind === 'move' || interaction.kind === 'resize'
          ? finalDoc.annotations.find((a) => a.id === interaction.annId) !==
            interaction.startDoc.annotations.find((a) => a.id === interaction.annId)
          : false;
      if (changed) commitDoc(finalDoc, interaction.startDoc);
      else setDocBoth(interaction.startDoc);
    }

    if (toolRef.current === 'select') {
      setHoverCursor(selectCursorAt(toImagePoint(event)));
    }
  }

  // -------------------------------------------------------------------------
  // Keyboard shortcuts
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!loaded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (mod && key === 's') {
        event.preventDefault();
        void saveCurrent({ silent: false });
        return;
      }
      if (mod && (key === '=' || key === '+')) {
        event.preventDefault();
        zoomBy(1.15);
        return;
      }
      if (mod && key === '-') {
        event.preventDefault();
        zoomBy(1 / 1.15);
        return;
      }
      if (mod && key === '0') {
        event.preventDefault();
        fitToScreen();
        return;
      }
      if (mod && key === '1') {
        event.preventDefault();
        actualSize();
        return;
      }
      if (mod || event.altKey) return;

      if (key === 'delete' || key === 'backspace') {
        if (toolRef.current === 'select' && selectedId) {
          event.preventDefault();
          deleteAnnotation(selectedId);
        }
        return;
      }
      if (key === 'escape') {
        if (toolRef.current === 'crop') {
          if (cropRef.current) setCrop(null);
          else chooseTool('select');
        } else if (toolRef.current === 'select') {
          setSelectedId(null);
        } else {
          chooseTool('select');
        }
        return;
      }
      if (key === 'enter' && toolRef.current === 'crop') {
        if (cropRef.current) {
          event.preventDefault();
          void applyCrop();
        }
        return;
      }
      if (key === 'arrowup' || key === 'arrowdown' || key === 'arrowleft' || key === 'arrowright') {
        if (toolRef.current === 'select' && selectedId) {
          event.preventDefault();
          const amount = event.shiftKey ? 10 : 1;
          const dx = key === 'arrowleft' ? -amount : key === 'arrowright' ? amount : 0;
          const dy = key === 'arrowup' ? -amount : key === 'arrowdown' ? amount : 0;
          updateSelected((ann) => translateAnnotation(ann, dx, dy));
        }
        return;
      }
      const nextTool = TOOL_KEYS[key];
      if (nextTool && !event.shiftKey) {
        event.preventDefault();
        chooseTool(nextTool);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, selectedId, tool, zoom, dirty, historyTick, doc, crop]);

  // -------------------------------------------------------------------------
  // Derived inspector values
  // -------------------------------------------------------------------------
  const baseWidth = doc?.base.width ?? 1;
  const metrics = useMemo(() => styleMetrics(baseWidth), [baseWidth]);
  const activeTool = toolDef(tool);
  const ActiveToolIcon = activeTool.icon;

  const selectCanStyle = tool === 'select' && selectedAnn !== null;
  const showColor =
    (selectCanStyle && selectedAnn !== null) ||
    ['rect', 'ellipse', 'arrow', 'line', 'pen', 'highlight', 'text', 'step', 'redact'].includes(tool);
  const showSizes =
    (selectCanStyle && selectedAnn !== null && sizeOfAnnotation(selectedAnn, baseWidth) !== null) ||
    ['rect', 'ellipse', 'arrow', 'line', 'pen', 'highlight', 'text', 'step'].includes(tool);
  const showBlur = (selectCanStyle && selectedAnn?.type === 'blur') || tool === 'blur';
  const activeColor =
    selectCanStyle && selectedAnn && 'color' in selectedAnn ? selectedAnn.color : style.color;
  const activeSize =
    selectCanStyle && selectedAnn
      ? sizeOfAnnotation(selectedAnn, baseWidth) ?? style.size
      : style.size;
  const activeBlur =
    selectCanStyle && selectedAnn?.type === 'blur' ? selectedAnn.blurStrength : style.blurStrength;

  const canUndo = pastRef.current.length > 0;
  const canRedo = futureRef.current.length > 0;
  void historyTick;

  const hint = (() => {
    if (tool === 'select') {
      return selectedAnn
        ? 'Drag to move · pull a handle to resize · arrow keys nudge · Delete removes'
        : 'Click an annotation to select it · V switches back here anytime';
    }
    if (tool === 'crop') {
      return crop
        ? 'Drag inside to reposition · pull handles to resize · Enter applies crop · Esc clears'
        : 'Drag over the part you want to keep · Esc goes back to Select';
    }
    if (tool === 'text') return 'Click to place text · Enter finishes · Shift+Enter adds a new line · Esc cancels';
    if (tool === 'pen' || tool === 'highlight') return 'Drag to draw freely · Esc switches to Select';
    if (tool === 'blur' || tool === 'redact') return 'Drag over the details to hide · Hold Shift for a square';
    if (tool === 'step') return 'Click to drop the next numbered step · Esc switches to Select';
    return 'Drag to draw · Hold Shift to keep it square or snap the angle · Esc switches to Select';
  })();

  const canvasCursor =
    tool === 'select' ? hoverCursor : tool === 'text' ? 'text' : interactionActive ? hoverCursor : 'crosshair';

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  if (loadError) {
    return (
      <div className="editor-root">
        <div className="editor-error">
          <AlertCircle size={30} />
          <h2>We could not open this capture</h2>
          <p>{loadError}</p>
          <button type="button" className="btn btn-primary" onClick={() => navigateTo('/')}>
            <ArrowLeft size={16} /> Back to workspace
          </button>
        </div>
      </div>
    );
  }

  if (!loaded || !doc) {
    return (
      <div className="editor-root editor-loading">
        <Loader2 size={26} className="spin" />
        <span>Opening your capture…</span>
      </div>
    );
  }

  const saveStateLabel = saving
    ? 'Saving…'
    : dirty
      ? 'Autosaving…'
      : savedAt
        ? 'Saved'
        : 'All changes saved';

  return (
    <div className="editor-root">
      <header className="editor-topbar">
        <div className="editor-topbar-left">
          <button type="button" className="tb-icon-btn no-drag" onClick={() => void handleBack()} title="Back to workspace" aria-label="Back to workspace">
            <ArrowLeft size={18} />
          </button>
          <BrandMark size={28} />
          <div className="editor-file">
            <span className="editor-file-name" title={item?.name}>
              {item?.name ?? 'Untitled capture'}
            </span>
            <span className="editor-file-sub">
              {doc.base.width} × {doc.base.height} px · {item ? formatBytes(item.sizeBytes) : ''}
            </span>
          </div>
        </div>

        <div className="editor-topbar-center no-drag">
          <button type="button" className="tb-icon-btn" disabled={!canUndo} onClick={undo} title="Undo (Ctrl+Z)" aria-label="Undo">
            <Undo2 size={17} />
          </button>
          <button type="button" className="tb-icon-btn" disabled={!canRedo} onClick={redo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
            <Redo2 size={17} />
          </button>
          <span className="tb-divider" />
          <button type="button" className="tb-icon-btn" onClick={() => zoomBy(1 / 1.15)} title="Zoom out (Ctrl+-)" aria-label="Zoom out">
            <ZoomOut size={17} />
          </button>
          <button type="button" className="tb-zoom" onClick={fitToScreen} title="Fit to screen (Ctrl+0)">
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" className="tb-icon-btn" onClick={() => zoomBy(1.15)} title="Zoom in (Ctrl+=)" aria-label="Zoom in">
            <ZoomIn size={17} />
          </button>
          <button type="button" className={cx('tb-icon-btn', fitMode && 'is-active')} onClick={fitToScreen} title="Fit to screen (Ctrl+0)" aria-label="Fit to screen">
            <Maximize size={16} />
          </button>
        </div>

        <div className="editor-topbar-right no-drag">
          <span className={cx('editor-save-state', dirty && 'is-dirty', saving && 'is-saving')}>
            {saving ? (
              <Loader2 size={14} className="spin" />
            ) : dirty ? (
              <span className="unsaved-dot" />
            ) : (
              <CheckCheck size={15} />
            )}
            {saveStateLabel}
          </span>
          <button
            type="button"
            className="btn btn-editor-ghost"
            disabled={saving}
            onClick={() => void saveCurrent({ silent: false })}
            title="Save changes (Ctrl+S)"
          >
            <Save size={15} />
            Save
          </button>
          <button
            type="button"
            className="btn btn-editor-primary"
            disabled={copying}
            onClick={() => void copyAndClose()}
            title="Copy the finished image to the clipboard, save, and close the editor"
            data-testid="copy-close"
          >
            {copying ? <Loader2 size={15} className="spin" /> : <Copy size={15} />}
            {copying ? 'Copying…' : 'Copy & close'}
          </button>
        </div>
      </header>

      <div className="editor-body">
        <aside className="tool-rail" aria-label="Annotation tools">
          <div className="tool-rail-group">
            {TOOLS.filter((t) => t.group === 'select').map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={cx('tool-btn', tool === t.id && 'is-active')}
                  onClick={() => chooseTool(t.id)}
                  title={`${t.label} (${t.shortcut})`}
                  aria-label={t.label}
                  aria-pressed={tool === t.id}
                  data-testid={`tool-${t.id}`}
                >
                  <Icon size={19} />
                </button>
              );
            })}
          </div>
          <div className="tool-rail-divider" />
          <div className="tool-rail-group">
            {TOOLS.filter((t) => t.group === 'markup').map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={cx('tool-btn', tool === t.id && 'is-active')}
                  onClick={() => chooseTool(t.id)}
                  title={`${t.label} (${t.shortcut})`}
                  aria-label={t.label}
                  aria-pressed={tool === t.id}
                  data-testid={`tool-${t.id}`}
                >
                  <Icon size={19} />
                </button>
              );
            })}
          </div>
          <div className="tool-rail-divider" />
          <div className="tool-rail-group">
            {TOOLS.filter((t) => t.group === 'privacy').map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={cx('tool-btn', tool === t.id && 'is-active')}
                  onClick={() => chooseTool(t.id)}
                  title={`${t.label} (${t.shortcut})`}
                  aria-label={t.label}
                  aria-pressed={tool === t.id}
                  data-testid={`tool-${t.id}`}
                >
                  <Icon size={19} />
                </button>
              );
            })}
          </div>
        </aside>

        <div className="editor-stage-wrap">
          <div className="editor-stage" ref={stageRef} data-testid="editor-stage">
            <div className="canvas-holder" style={{ width: displayW, height: displayH }}>
              <canvas
                ref={canvasRef}
                className="editor-canvas"
                style={{ width: displayW, height: displayH, cursor: canvasCursor }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={(event) => endInteraction(event, false)}
                onPointerCancel={(event) => endInteraction(event, true)}
                data-testid="editor-canvas"
              />
              {editingAnn ? (
                <textarea
                  ref={textareaRef}
                  className="text-editor"
                  value={editingAnn.text}
                  onChange={(event) => updateEditingText(event.target.value)}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      finishEditing(true);
                    } else if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      finishEditing(false);
                    }
                  }}
                  onBlur={() => finishEditing(false)}
                  onPointerDown={(event) => event.stopPropagation()}
                  placeholder="Type here…"
                  spellCheck={false}
                  style={{
                    left: editingAnn.x * zoom,
                    top: editingAnn.y * zoom,
                    color: editingAnn.color,
                    fontSize: Math.max(12, editingAnn.fontSize * zoom),
                    lineHeight: 1.24,
                  }}
                  data-testid="text-editor"
                />
              ) : null}
            </div>
          </div>
          <div className="editor-hint" role="status">
            <Info size={14} />
            <span>{hint}</span>
          </div>
        </div>

        <aside className="editor-inspector">
          <div className="inspector-scroll">
            <div className="insp-tool-head">
              <span className="insp-tool-icon">
                <ActiveToolIcon size={19} />
              </span>
              <div>
                <h2>{activeTool.label}</h2>
                <p>{activeTool.description}</p>
              </div>
            </div>

            {tool === 'crop' ? (
              <div className="insp-section">
                <div className="crop-readout">
                  {crop ? (
                    <>
                      <span>
                        {Math.round(crop.w)} × {Math.round(crop.h)} px
                      </span>
                      <button type="button" className="text-link" onClick={() => setCrop(null)}>
                        Clear selection
                      </button>
                    </>
                  ) : (
                    <span className="crop-empty">No crop area selected yet</span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-dark btn-block"
                  disabled={!crop || crop.w < 8 || crop.h < 8}
                  onClick={() => void applyCrop()}
                  data-testid="apply-crop"
                >
                  <CropIcon size={15} />
                  Apply crop
                </button>
                <p className="insp-subhead">Rotate image</p>
                <div className="rotate-row">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => void rotateCanvas(false)}>
                    <RotateCcw size={15} />
                    Rotate left
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => void rotateCanvas(true)}>
                    <RotateCw size={15} />
                    Rotate right
                  </button>
                </div>
                <p className="insp-fineprint">
                  Applying a crop or rotation bakes annotations into the image. You can undo it
                  afterwards if needed.
                </p>
              </div>
            ) : null}

            {showColor ? (
              <div className="insp-section">
                <p className="insp-label">
                  {selectCanStyle ? 'Color' : 'Color'}
                  {selectCanStyle ? <span>· {annotationLabel(selectedAnn!)}</span> : null}
                </p>
                <div className="swatch-grid" role="group" aria-label="Annotation color">
                  {COLOR_PALETTE.map((color) => (
                    <button
                      key={color.value}
                      type="button"
                      className={cx('swatch', activeColor.toLowerCase() === color.value.toLowerCase() && 'is-active')}
                      style={{ background: color.value }}
                      title={color.name}
                      aria-label={color.name}
                      aria-pressed={activeColor.toLowerCase() === color.value.toLowerCase()}
                      onClick={() => pickColor(color.value)}
                    >
                      {activeColor.toLowerCase() === color.value.toLowerCase() ? <Check size={14} /> : null}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {showSizes ? (
              <div className="insp-section">
                <p className="insp-label">Stroke size</p>
                <div className="size-picker" role="group" aria-label="Stroke size">
                  {(['S', 'M', 'L'] as SizeChoice[]).map((size) => (
                    <button
                      key={size}
                      type="button"
                      className={cx('size-btn', activeSize === size && 'is-active')}
                      onClick={() => pickSize(size)}
                      title={size === 'S' ? 'Small' : size === 'M' ? 'Medium' : 'Large'}
                      aria-pressed={activeSize === size}
                    >
                      <span className={cx('size-dot', `size-dot-${size.toLowerCase()}`)} />
                      {size === 'S' ? 'Small' : size === 'M' ? 'Medium' : 'Large'}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {showBlur ? (
              <div className="insp-section">
                <div className="insp-label-row">
                  <p className="insp-label">Mosaic strength</p>
                  <span className="insp-value">{Math.round(activeBlur)} px</span>
                </div>
                <input
                  className="range"
                  type="range"
                  min={6}
                  max={80}
                  step={2}
                  value={Math.max(6, Math.min(80, Math.round(activeBlur)))}
                  onChange={(event) => pickBlurStrength(Number(event.target.value))}
                  aria-label="Mosaic strength"
                />
                <div className="range-hint">
                  <span>Subtle</span>
                  <span>Opaque</span>
                </div>
              </div>
            ) : null}

            {tool === 'select' ? (
              <div className="insp-section">
                {selectedAnn ? (
                  <>
                    <div className="selected-card">
                      <div>
                        <span className="selected-kicker">Selected</span>
                        <strong>{annotationLabel(selectedAnn)}</strong>
                      </div>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-sm"
                        onClick={() => deleteAnnotation(selectedAnn.id)}
                        title="Delete selected annotation (Delete)"
                      >
                        <Trash2 size={15} />
                        Remove
                      </button>
                    </div>
                    <p className="insp-fineprint">
                      {selectedAnn.type === 'text' || selectedAnn.type === 'step'
                        ? 'Drag it to move. Arrow keys nudge it by 1px (hold Shift for 10px).'
                        : 'Drag to move. Pull any blue handle to resize; lines and arrows have end handles.'}
                    </p>
                  </>
                ) : (
                  <div className="insp-empty">
                    <p>
                      Nothing selected. Click any annotation on the image to restyle, move, or
                      resize it.
                    </p>
                  </div>
                )}
              </div>
            ) : null}

            <div className="insp-section">
              <p className="insp-label">
                <Layers size={14} />
                On this image
                <span className="insp-count">{doc.annotations.length}</span>
              </p>
              {doc.annotations.length === 0 ? (
                <p className="insp-fineprint">
                  No annotations yet. Pick a tool on the left and mark up the capture — nothing is
                  baked in until you save, so experiment freely.
                </p>
              ) : (
                <div className="layer-list" data-testid="layer-list">
                  {[...doc.annotations].reverse().map((ann) => {
                    const color = 'color' in ann ? ann.color : '#8B8378';
                    return (
                      <div
                        key={ann.id}
                        className={cx('layer-row', selectedId === ann.id && 'is-active')}
                        role="button"
                        tabIndex={-1}
                        onClick={() => selectAnnotation(ann.id)}
                      >
                        <span className="layer-dot" style={{ background: color }} />
                        <span className="layer-name">{annotationLabel(ann)}</span>
                        <button
                          type="button"
                          className="layer-remove"
                          aria-label={`Delete ${annotationLabel(ann)}`}
                          title="Delete"
                          onClick={(event) => {
                            event.stopPropagation();
                            deleteAnnotation(ann.id);
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="insp-image-card">
              <div className="insp-image-head">
                <ImageIcon size={15} />
                Image
              </div>
              <dl>
                <div>
                  <dt>Dimensions</dt>
                  <dd>
                    {doc.base.width} × {doc.base.height}
                  </dd>
                </div>
                <div>
                  <dt>Format</dt>
                  <dd>{(item?.format ?? 'png').toUpperCase()}</dd>
                </div>
                <div>
                  <dt>File size</dt>
                  <dd>{item ? formatBytes(item.sizeBytes) : '—'}</dd>
                </div>
              </dl>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
