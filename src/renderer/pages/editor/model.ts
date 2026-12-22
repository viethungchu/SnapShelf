import {
  ArrowUpRight,
  Blend,
  Circle,
  Crop,
  Eraser,
  Hash,
  Highlighter,
  Minus,
  MousePointer2,
  PenLine,
  Square,
  Type,
  type LucideIcon,
} from 'lucide-react';

export type ToolId =
  | 'select'
  | 'crop'
  | 'blur'
  | 'redact'
  | 'rect'
  | 'ellipse'
  | 'arrow'
  | 'line'
  | 'pen'
  | 'highlight'
  | 'text'
  | 'step';

export type BoxType = 'rect' | 'ellipse' | 'blur' | 'redact';
export type LineType = 'arrow' | 'line';
export type InkType = 'pen' | 'highlight';

export interface BoxAnnotation {
  id: string;
  type: BoxType;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  strokeWidth: number;
  blurStrength: number;
}

export interface LineAnnotation {
  id: string;
  type: LineType;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  strokeWidth: number;
}

export interface InkAnnotation {
  id: string;
  type: InkType;
  points: number[];
  color: string;
  strokeWidth: number;
}

export interface TextAnnotation {
  id: string;
  type: 'text';
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
}

export interface StepAnnotation {
  id: string;
  type: 'step';
  x: number;
  y: number;
  number: number;
  radius: number;
  color: string;
}

export type Annotation =
  | BoxAnnotation
  | LineAnnotation
  | InkAnnotation
  | TextAnnotation
  | StepAnnotation;

export interface BaseImage {
  dataUrl: string;
  src: HTMLImageElement;
  width: number;
  height: number;
}

export interface EditorDoc {
  base: BaseImage;
  annotations: Annotation[];
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type SizeChoice = 'S' | 'M' | 'L';
export type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'start' | 'end';

export interface EditorStyle {
  color: string;
  size: SizeChoice;
  blurStrength: number;
}

export const DEFAULT_CORAL = '#FF5A36';
export const DEFAULT_DARK = '#1E1B18';
export const DEFAULT_HIGHLIGHT = '#FDE047';

export const COLOR_PALETTE: Array<{ name: string; value: string }> = [
  { name: 'Coral', value: '#FF5A36' },
  { name: 'Sunbeam', value: '#FDE047' },
  { name: 'Leaf', value: '#34D399' },
  { name: 'Sky', value: '#38BDF8' },
  { name: 'Indigo', value: '#6366F1' },
  { name: 'Bubblegum', value: '#F472B6' },
  { name: 'White', value: '#FFFFFF' },
  { name: 'Ink', value: '#18181B' },
];

export interface ToolDef {
  id: ToolId;
  label: string;
  shortcut: string;
  icon: LucideIcon;
  description: string;
  group: 'select' | 'markup' | 'privacy';
}

export const TOOLS: ToolDef[] = [
  {
    id: 'select',
    label: 'Select & move',
    shortcut: 'V',
    icon: MousePointer2,
    description:
      'Click any annotation to select it. Drag to move, pull the handles to resize, nudge with the arrow keys, or press Delete to remove it.',
    group: 'select',
  },
  {
    id: 'crop',
    label: 'Crop & rotate',
    shortcut: 'C',
    icon: Crop,
    description:
      'Drag a box around the part you want to keep, then apply the crop. You can also rotate the whole canvas by 90°.',
    group: 'select',
  },
  {
    id: 'rect',
    label: 'Rectangle',
    shortcut: 'R',
    icon: Square,
    description: 'Drag to draw a rectangle around something important. Hold Shift for a perfect square.',
    group: 'markup',
  },
  {
    id: 'ellipse',
    label: 'Ellipse',
    shortcut: 'O',
    icon: Circle,
    description: 'Drag to circle a detail. Hold Shift for a perfect circle.',
    group: 'markup',
  },
  {
    id: 'arrow',
    label: 'Arrow',
    shortcut: 'A',
    icon: ArrowUpRight,
    description:
      'Drag from your note toward the detail you want to point out. Hold Shift to snap the angle.',
    group: 'markup',
  },
  {
    id: 'line',
    label: 'Line',
    shortcut: 'L',
    icon: Minus,
    description: 'Draw a straight line. Hold Shift to snap the angle to 45° steps.',
    group: 'markup',
  },
  {
    id: 'pen',
    label: 'Pen',
    shortcut: 'P',
    icon: PenLine,
    description: 'Draw freely to sketch notes, circle things by hand, or underline a detail.',
    group: 'markup',
  },
  {
    id: 'highlight',
    label: 'Highlighter',
    shortcut: 'H',
    icon: Highlighter,
    description: 'Drag across text like a marker. Semi-transparent strokes keep the words readable.',
    group: 'markup',
  },
  {
    id: 'text',
    label: 'Text',
    shortcut: 'T',
    icon: Type,
    description:
      'Click anywhere to start typing. Press Enter to finish, Shift+Enter for a new line, or Esc to cancel.',
    group: 'markup',
  },
  {
    id: 'step',
    label: 'Numbered step',
    shortcut: 'N',
    icon: Hash,
    description:
      'Click to drop the next step number. Perfect for tutorials, walkthroughs, and bug reports.',
    group: 'markup',
  },
  {
    id: 'blur',
    label: 'Blur',
    shortcut: 'B',
    icon: Blend,
    description: 'Drag over sensitive details to pixelate them. Adjust the mosaic size in the panel.',
    group: 'privacy',
  },
  {
    id: 'redact',
    label: 'Redact',
    shortcut: 'D',
    icon: Eraser,
    description: 'Drag over private information to cover it with a solid, opaque block.',
    group: 'privacy',
  },
];

export function toolDef(id: ToolId): ToolDef {
  return TOOLS.find((tool) => tool.id === id) ?? TOOLS[0];
}

export function makeId(): string {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // fall through
  }
  return `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface StyleMetrics {
  stroke: Record<SizeChoice, number>;
  highlight: Record<SizeChoice, number>;
  font: Record<SizeChoice, number>;
  radius: Record<SizeChoice, number>;
}

export function styleMetrics(baseWidth: number): StyleMetrics {
  const strokeBase = Math.max(2, baseWidth / 300);
  const fontBase = Math.max(16, baseWidth / 46);
  const radiusBase = Math.max(14, baseWidth / 42);
  return {
    stroke: { S: strokeBase * 0.55, M: strokeBase, L: strokeBase * 1.7 },
    highlight: { S: strokeBase * 2.6, M: strokeBase * 3.8, L: strokeBase * 5.2 },
    font: { S: fontBase * 0.72, M: fontBase, L: fontBase * 1.4 },
    radius: { S: radiusBase * 0.78, M: radiusBase, L: radiusBase * 1.3 },
  };
}

export function defaultBlurStrength(baseWidth: number): number {
  const raw = baseWidth / 90;
  return Math.max(8, Math.round(raw / 2) * 2);
}

export function nextStepNumber(annotations: Annotation[]): number {
  let max = 0;
  for (const ann of annotations) {
    if (ann.type === 'step' && ann.number > max) max = ann.number;
  }
  return max + 1;
}

export function normalizeRect(x1: number, y1: number, x2: number, y2: number): Rect {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
  };
}

export function createAnnotationForTool(
  tool: ToolId,
  point: Point,
  style: EditorStyle,
  baseWidth: number,
  stepNumber: number,
): Annotation | null {
  const metrics = styleMetrics(baseWidth);
  const id = makeId();
  switch (tool) {
    case 'rect':
    case 'ellipse':
    case 'redact':
    case 'blur':
      return {
        id,
        type: tool,
        x: point.x,
        y: point.y,
        w: 0,
        h: 0,
        color: style.color,
        strokeWidth: metrics.stroke[style.size],
        blurStrength: style.blurStrength,
      };
    case 'arrow':
    case 'line':
      return {
        id,
        type: tool,
        x1: point.x,
        y1: point.y,
        x2: point.x,
        y2: point.y,
        color: style.color,
        strokeWidth: metrics.stroke[style.size],
      };
    case 'pen':
      return {
        id,
        type: 'pen',
        points: [point.x, point.y],
        color: style.color,
        strokeWidth: metrics.stroke[style.size],
      };
    case 'highlight':
      return {
        id,
        type: 'highlight',
        points: [point.x, point.y],
        color: style.color,
        strokeWidth: metrics.highlight[style.size],
      };
    case 'text':
      return {
        id,
        type: 'text',
        x: point.x,
        y: point.y,
        text: '',
        color: style.color,
        fontSize: metrics.font[style.size],
      };
    case 'step':
      return {
        id,
        type: 'step',
        x: point.x,
        y: point.y,
        number: stepNumber,
        radius: metrics.radius[style.size],
        color: style.color,
      };
    default:
      return null;
  }
}

export function constrainEnd(start: Point, current: Point, shift: boolean): Point {
  if (!shift) return current;
  const dx = current.x - start.x;
  const dy = current.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.01) return current;
  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  return { x: start.x + Math.cos(angle) * length, y: start.y + Math.sin(angle) * length };
}

export function updateDraft(
  original: Annotation,
  start: Point,
  current: Point,
  shift: boolean,
): Annotation {
  if (
    original.type === 'rect' ||
    original.type === 'ellipse' ||
    original.type === 'blur' ||
    original.type === 'redact'
  ) {
    let x2 = current.x;
    let y2 = current.y;
    if (shift) {
      const dx = current.x - start.x;
      const dy = current.y - start.y;
      const size = Math.max(Math.abs(dx), Math.abs(dy));
      x2 = start.x + (dx < 0 ? -size : size);
      y2 = start.y + (dy < 0 ? -size : size);
    }
    const r = normalizeRect(start.x, start.y, x2, y2);
    return { ...original, x: r.x, y: r.y, w: r.w, h: r.h };
  }
  if (original.type === 'arrow' || original.type === 'line') {
    const end = constrainEnd(start, current, shift);
    return { ...original, x2: end.x, y2: end.y };
  }
  return original;
}

export function withPenPoint(original: InkAnnotation, point: Point): InkAnnotation {
  return { ...original, points: [...original.points, point.x, point.y] };
}

function pointsExtent(points: number[]): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < points.length; i += 2) {
    const x = points[i];
    const y = points[i + 1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function isDraftTooSmall(ann: Annotation): boolean {
  switch (ann.type) {
    case 'rect':
    case 'ellipse':
    case 'blur':
    case 'redact':
      return ann.w < 4 || ann.h < 4;
    case 'arrow':
    case 'line':
      return Math.hypot(ann.x2 - ann.x1, ann.y2 - ann.y1) < 4;
    case 'pen':
    case 'highlight': {
      if (ann.points.length < 4) return true;
      const extent = pointsExtent(ann.points);
      return Math.max(extent.w, extent.h) < 3;
    }
    default:
      return false;
  }
}

export function annotationLabel(ann: Annotation): string {
  switch (ann.type) {
    case 'rect':
      return 'Rectangle';
    case 'ellipse':
      return 'Ellipse';
    case 'blur':
      return 'Blur';
    case 'redact':
      return 'Redact';
    case 'arrow':
      return 'Arrow';
    case 'line':
      return 'Line';
    case 'pen':
      return 'Pen stroke';
    case 'highlight':
      return 'Highlight';
    case 'text': {
      const snippet = ann.text.replace(/\s+/g, ' ').trim();
      return snippet ? `Text · “${snippet.slice(0, 22)}${snippet.length > 22 ? '…' : ''}”` : 'Text';
    }
    case 'step':
      return `Step ${ann.number}`;
  }
}

// ---------------------------------------------------------------------------
// Measuring and geometry
// ---------------------------------------------------------------------------

let measureCanvas: HTMLCanvasElement | null = null;

export function getMeasureContext(): CanvasRenderingContext2D {
  if (!measureCanvas) measureCanvas = document.createElement('canvas');
  const ctx = measureCanvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  return ctx;
}

export const TEXT_FONT_STACK = '"Manrope Variable", "Segoe UI", system-ui, sans-serif';

export function textMetricsFor(ctx: CanvasRenderingContext2D, ann: TextAnnotation) {
  ctx.font = `700 ${ann.fontSize}px ${TEXT_FONT_STACK}`;
  const lines = ann.text.split('\n');
  let width = 0;
  for (const line of lines) {
    width = Math.max(width, ctx.measureText(line || ' ').width);
  }
  const lineHeight = ann.fontSize * 1.24;
  return { width, height: Math.max(lineHeight, lines.length * lineHeight), lineHeight, lines };
}

export function annotationBounds(ann: Annotation): Rect {
  switch (ann.type) {
    case 'rect':
    case 'ellipse':
    case 'blur':
    case 'redact':
      return { x: ann.x, y: ann.y, w: ann.w, h: ann.h };
    case 'arrow':
    case 'line': {
      const pad = ann.strokeWidth / 2 + 2;
      const r = normalizeRect(ann.x1, ann.y1, ann.x2, ann.y2);
      return { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 };
    }
    case 'pen':
    case 'highlight': {
      const pad = ann.strokeWidth / 2 + 2;
      const r = pointsExtent(ann.points);
      return { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 };
    }
    case 'text': {
      const ctx = getMeasureContext();
      const m = textMetricsFor(ctx, ann);
      return { x: ann.x, y: ann.y, w: Math.max(m.width, 12), h: m.height };
    }
    case 'step':
      return { x: ann.x - ann.radius, y: ann.y - ann.radius, w: ann.radius * 2, h: ann.radius * 2 };
  }
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function hitTestAnnotation(ann: Annotation, point: Point, tolerance: number): boolean {
  switch (ann.type) {
    case 'rect':
    case 'ellipse':
    case 'blur':
    case 'redact':
      return (
        point.x >= ann.x - tolerance &&
        point.x <= ann.x + ann.w + tolerance &&
        point.y >= ann.y - tolerance &&
        point.y <= ann.y + ann.h + tolerance
      );
    case 'arrow':
    case 'line':
      return (
        distanceToSegment(point, { x: ann.x1, y: ann.y1 }, { x: ann.x2, y: ann.y2 }) <=
        ann.strokeWidth / 2 + tolerance
      );
    case 'pen':
    case 'highlight': {
      const reach = ann.strokeWidth / 2 + tolerance;
      if (ann.points.length === 2) {
        return distanceToSegment(point, { x: ann.points[0], y: ann.points[1] }, { x: ann.points[0], y: ann.points[1] }) <= reach;
      }
      for (let i = 0; i + 3 < ann.points.length; i += 2) {
        const a = { x: ann.points[i], y: ann.points[i + 1] };
        const b = { x: ann.points[i + 2], y: ann.points[i + 3] };
        if (distanceToSegment(point, a, b) <= reach) return true;
      }
      return false;
    }
    case 'text': {
      const b = annotationBounds(ann);
      return (
        point.x >= b.x - tolerance &&
        point.x <= b.x + b.w + tolerance &&
        point.y >= b.y - tolerance &&
        point.y <= b.y + b.h + tolerance
      );
    }
    case 'step':
      return Math.hypot(point.x - ann.x, point.y - ann.y) <= ann.radius + tolerance;
  }
}

export function getHandles(ann: Annotation): Array<{ id: HandleId; x: number; y: number; cursor: string }> {
  if (ann.type === 'rect' || ann.type === 'ellipse' || ann.type === 'blur' || ann.type === 'redact') {
    const { x, y, w, h } = ann;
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
  if (ann.type === 'arrow' || ann.type === 'line') {
    return [
      { id: 'start', x: ann.x1, y: ann.y1, cursor: 'crosshair' },
      { id: 'end', x: ann.x2, y: ann.y2, cursor: 'crosshair' },
    ];
  }
  return [];
}

export function translateAnnotation<T extends Annotation>(ann: T, dx: number, dy: number): T {
  if (ann.type === 'rect' || ann.type === 'ellipse' || ann.type === 'blur' || ann.type === 'redact') {
    return { ...ann, x: ann.x + dx, y: ann.y + dy };
  }
  if (ann.type === 'arrow' || ann.type === 'line') {
    return { ...ann, x1: ann.x1 + dx, y1: ann.y1 + dy, x2: ann.x2 + dx, y2: ann.y2 + dy };
  }
  if (ann.type === 'pen' || ann.type === 'highlight') {
    return { ...ann, points: ann.points.map((v, i) => v + (i % 2 === 0 ? dx : dy)) };
  }
  if (ann.type === 'text' || ann.type === 'step') {
    return { ...ann, x: ann.x + dx, y: ann.y + dy };
  }
  return ann;
}

export function resizeWithHandle(ann: Annotation, handle: HandleId, dx: number, dy: number): Annotation {
  if (ann.type === 'rect' || ann.type === 'ellipse' || ann.type === 'blur' || ann.type === 'redact') {
    let left = ann.x;
    let top = ann.y;
    let right = ann.x + ann.w;
    let bottom = ann.y + ann.h;
    if (handle.includes('w')) left += dx;
    if (handle.includes('e')) right += dx;
    if (handle.includes('n')) top += dy;
    if (handle.includes('s')) bottom += dy;
    if (right - left < 4) {
      if (handle.includes('w')) left = right - 4;
      else right = left + 4;
    }
    if (bottom - top < 4) {
      if (handle.includes('n')) top = bottom - 4;
      else bottom = top + 4;
    }
    return { ...ann, x: left, y: top, w: right - left, h: bottom - top };
  }
  if (ann.type === 'arrow' || ann.type === 'line') {
    if (handle === 'start') return { ...ann, x1: ann.x1 + dx, y1: ann.y1 + dy };
    if (handle === 'end') return { ...ann, x2: ann.x2 + dx, y2: ann.y2 + dy };
  }
  return ann;
}

export function clampPointToImage(point: Point, width: number, height: number): Point {
  return {
    x: Math.max(0, Math.min(width, point.x)),
    y: Math.max(0, Math.min(height, point.y)),
  };
}

export function clampCropRect(rect: Rect, width: number, height: number): Rect {
  const x = Math.max(0, Math.min(width - 1, Math.round(rect.x)));
  const y = Math.max(0, Math.min(height - 1, Math.round(rect.y)));
  const w = Math.max(1, Math.min(width - x, Math.round(rect.w)));
  const h = Math.max(1, Math.min(height - y, Math.round(rect.h)));
  return { x, y, w, h };
}

export function constrainCropRect(rect: Rect, width: number, height: number): Rect {
  const r = { ...rect };
  if (r.x < 0) {
    r.w += r.x;
    r.x = 0;
  }
  if (r.y < 0) {
    r.h += r.y;
    r.y = 0;
  }
  if (r.x + r.w > width) r.w = width - r.x;
  if (r.y + r.h > height) r.h = height - r.y;
  return { x: r.x, y: r.y, w: Math.max(1, r.w), h: Math.max(1, r.h) };
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function isLightColor(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.66;
}

let mosaicCanvas: HTMLCanvasElement | null = null;

function applyShadow(ctx: CanvasRenderingContext2D, color = 'rgba(0,0,0,0.28)', blur = 4, offsetY = 1.5) {
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetY = offsetY;
}

function clearShadow(ctx: CanvasRenderingContext2D) {
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

function tracePath(ctx: CanvasRenderingContext2D, points: number[]) {
  ctx.beginPath();
  if (points.length < 2) return;
  ctx.moveTo(points[0], points[1]);
  if (points.length === 2) {
    ctx.lineTo(points[0] + 0.01, points[1] + 0.01);
    return;
  }
  for (let i = 2; i + 1 < points.length; i += 2) {
    ctx.lineTo(points[i], points[i + 1]);
  }
}

export function drawAnnotation(
  ctx: CanvasRenderingContext2D,
  ann: Annotation,
  baseSrc?: HTMLImageElement,
) {
  ctx.save();
  switch (ann.type) {
    case 'rect': {
      if (ann.w < 0.5 || ann.h < 0.5) break;
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = Math.max(1, ann.strokeWidth);
      ctx.lineJoin = 'round';
      applyShadow(ctx);
      ctx.strokeRect(ann.x, ann.y, ann.w, ann.h);
      break;
    }
    case 'ellipse': {
      if (ann.w < 0.5 || ann.h < 0.5) break;
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = Math.max(1, ann.strokeWidth);
      applyShadow(ctx);
      ctx.beginPath();
      ctx.ellipse(ann.x + ann.w / 2, ann.y + ann.h / 2, ann.w / 2, ann.h / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'arrow':
    case 'line': {
      const width = Math.max(1, ann.strokeWidth);
      ctx.strokeStyle = ann.color;
      ctx.fillStyle = ann.color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      applyShadow(ctx);
      ctx.beginPath();
      ctx.moveTo(ann.x1, ann.y1);
      ctx.lineTo(ann.x2, ann.y2);
      ctx.stroke();
      if (ann.type === 'arrow') {
        const angle = Math.atan2(ann.y2 - ann.y1, ann.x2 - ann.x1);
        const length = Math.hypot(ann.x2 - ann.x1, ann.y2 - ann.y1);
        const head = Math.min(length * 0.55, Math.max(width * 4.4, 14));
        const spread = Math.PI / 6.5;
        ctx.beginPath();
        ctx.moveTo(ann.x2 - Math.cos(angle - spread) * head, ann.y2 - Math.sin(angle - spread) * head);
        ctx.lineTo(ann.x2, ann.y2);
        ctx.lineTo(ann.x2 - Math.cos(angle + spread) * head, ann.y2 - Math.sin(angle + spread) * head);
        ctx.stroke();
      }
      break;
    }
    case 'pen': {
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = Math.max(1, ann.strokeWidth);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      applyShadow(ctx);
      tracePath(ctx, ann.points);
      ctx.stroke();
      break;
    }
    case 'highlight': {
      clearShadow(ctx);
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = Math.max(2, ann.strokeWidth);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      tracePath(ctx, ann.points);
      ctx.stroke();
      break;
    }
    case 'blur': {
      if (!baseSrc || ann.w < 1 || ann.h < 1) break;
      const sx = Math.max(0, Math.floor(ann.x));
      const sy = Math.max(0, Math.floor(ann.y));
      const sw = Math.max(1, Math.min(baseSrc.naturalWidth - sx, Math.ceil(ann.w)));
      const sh = Math.max(1, Math.min(baseSrc.naturalHeight - sy, Math.ceil(ann.h)));
      if (sw <= 0 || sh <= 0) break;
      const cell = Math.max(2, ann.blurStrength);
      const smallW = Math.max(1, Math.ceil(sw / cell));
      const smallH = Math.max(1, Math.ceil(sh / cell));
      if (!mosaicCanvas) mosaicCanvas = document.createElement('canvas');
      if (mosaicCanvas.width < smallW) mosaicCanvas.width = smallW;
      if (mosaicCanvas.height < smallH) mosaicCanvas.height = smallH;
      const mctx = mosaicCanvas.getContext('2d');
      if (!mctx) break;
      mctx.clearRect(0, 0, smallW, smallH);
      mctx.imageSmoothingEnabled = true;
      mctx.drawImage(baseSrc, sx, sy, sw, sh, 0, 0, smallW, smallH);
      ctx.save();
      ctx.beginPath();
      ctx.rect(sx, sy, sw, sh);
      ctx.clip();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(mosaicCanvas, 0, 0, smallW, smallH, sx, sy, smallW * cell, smallH * cell);
      ctx.restore();
      break;
    }
    case 'redact': {
      if (ann.w < 0.5 || ann.h < 0.5) break;
      clearShadow(ctx);
      ctx.fillStyle = ann.color;
      ctx.fillRect(ann.x, ann.y, ann.w, ann.h);
      break;
    }
    case 'text': {
      if (!ann.text) break;
      ctx.font = `700 ${ann.fontSize}px ${TEXT_FONT_STACK}`;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillStyle = ann.color;
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = Math.max(2, ann.fontSize * 0.2);
      ctx.shadowOffsetY = Math.max(1, ann.fontSize * 0.05);
      const m = textMetricsFor(ctx, ann);
      m.lines.forEach((line, index) => {
        ctx.fillText(line, ann.x, ann.y + index * m.lineHeight);
      });
      break;
    }
    case 'step': {
      ctx.shadowColor = 'rgba(0,0,0,0.3)';
      ctx.shadowBlur = Math.max(3, ann.radius * 0.16);
      ctx.shadowOffsetY = Math.max(1, ann.radius * 0.06);
      ctx.fillStyle = ann.color;
      ctx.beginPath();
      ctx.arc(ann.x, ann.y, ann.radius, 0, Math.PI * 2);
      ctx.fill();
      clearShadow(ctx);
      ctx.lineWidth = Math.max(1.5, ann.radius * 0.09);
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.stroke();
      ctx.fillStyle = isLightColor(ann.color) ? '#181614' : '#FFFFFF';
      ctx.font = `800 ${ann.radius * 1.12}px ${TEXT_FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(ann.number), ann.x, ann.y + ann.radius * 0.05);
      break;
    }
  }
  ctx.restore();
}

export function drawBaseAndAnnotations(
  ctx: CanvasRenderingContext2D,
  doc: EditorDoc,
  options: { excludeTextId?: string | null } = {},
) {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(doc.base.src, 0, 0, doc.base.width, doc.base.height);
  for (const ann of doc.annotations) {
    if (options.excludeTextId && ann.id === options.excludeTextId) continue;
    drawAnnotation(ctx, ann, doc.base.src);
  }
}

const SELECT_BLUE = '#2F7DF6';

export function drawSelectionOverlay(
  ctx: CanvasRenderingContext2D,
  ann: Annotation,
  zoom: number,
) {
  const bounds = annotationBounds(ann);
  const pad = 5 / zoom;
  const line = 1.5 / zoom;
  ctx.save();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = line;
  ctx.strokeStyle = SELECT_BLUE;
  ctx.setLineDash([6 / zoom, 4 / zoom]);
  ctx.strokeRect(bounds.x - pad, bounds.y - pad, bounds.w + pad * 2, bounds.h + pad * 2);
  ctx.setLineDash([]);

  const handles = getHandles(ann);
  const size = 9 / zoom;
  for (const handle of handles) {
    ctx.beginPath();
    ctx.rect(handle.x - size / 2, handle.y - size / 2, size, size);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = SELECT_BLUE;
    ctx.lineWidth = 1.6 / zoom;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawCropOverlay(
  ctx: CanvasRenderingContext2D,
  crop: Rect,
  width: number,
  height: number,
  zoom: number,
) {
  ctx.save();
  ctx.fillStyle = 'rgba(16,14,12,0.56)';
  ctx.fillRect(0, 0, width, crop.y);
  ctx.fillRect(0, crop.y + crop.h, width, height - (crop.y + crop.h));
  ctx.fillRect(0, crop.y, crop.x, crop.h);
  ctx.fillRect(crop.x + crop.w, crop.y, width - (crop.x + crop.w), crop.h);

  // Rule of thirds guides
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1 / zoom;
  for (let i = 1; i < 3; i++) {
    const gx = crop.x + (crop.w * i) / 3;
    const gy = crop.y + (crop.h * i) / 3;
    ctx.beginPath();
    ctx.moveTo(gx, crop.y);
    ctx.lineTo(gx, crop.y + crop.h);
    ctx.moveTo(crop.x, gy);
    ctx.lineTo(crop.x + crop.w, gy);
    ctx.stroke();
  }

  // Crisp white border + corner handles
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2 / zoom;
  ctx.strokeRect(crop.x, crop.y, crop.w, crop.h);
  const handles: Array<[number, number]> = [
    [crop.x, crop.y],
    [crop.x + crop.w / 2, crop.y],
    [crop.x + crop.w, crop.y],
    [crop.x + crop.w, crop.y + crop.h / 2],
    [crop.x + crop.w, crop.y + crop.h],
    [crop.x + crop.w / 2, crop.y + crop.h],
    [crop.x, crop.y + crop.h],
    [crop.x, crop.y + crop.h / 2],
  ];
  const hs = 11 / zoom;
  for (const [hx, hy] of handles) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
    ctx.strokeStyle = '#181614';
    ctx.lineWidth = 1.4 / zoom;
    ctx.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Flattening / exporting
// ---------------------------------------------------------------------------

export function flattenDoc(doc: EditorDoc, options: { excludeTextId?: string | null } = {}): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(doc.base.width));
  canvas.height = Math.max(1, Math.round(doc.base.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  drawBaseAndAnnotations(ctx, doc, options);
  return canvas;
}

export function canvasToBytes(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Could not encode the image.'));
          return;
        }
        try {
          resolve(new Uint8Array(await blob.arrayBuffer()));
        } catch (error) {
          reject(error);
        }
      },
      type,
      quality,
    );
  });
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The image could not be decoded.'));
    img.src = src;
  });
}

export async function baseFromCanvas(canvas: HTMLCanvasElement): Promise<BaseImage> {
  const dataUrl = canvas.toDataURL('image/png');
  const src = await loadImage(dataUrl);
  return { dataUrl, src, width: canvas.width, height: canvas.height };
}

export async function cropDocToBase(doc: EditorDoc, crop: Rect): Promise<BaseImage> {
  const flat = flattenDoc(doc);
  const clamped = clampCropRect(crop, flat.width, flat.height);
  const out = document.createElement('canvas');
  out.width = clamped.w;
  out.height = clamped.h;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  ctx.drawImage(flat, clamped.x, clamped.y, clamped.w, clamped.h, 0, 0, clamped.w, clamped.h);
  return baseFromCanvas(out);
}

export async function rotateDocToBase(doc: EditorDoc, clockwise: boolean): Promise<BaseImage> {
  const flat = flattenDoc(doc);
  const out = document.createElement('canvas');
  out.width = flat.height;
  out.height = flat.width;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  if (clockwise) {
    ctx.translate(out.width, 0);
    ctx.rotate(Math.PI / 2);
  } else {
    ctx.translate(0, out.height);
    ctx.rotate(-Math.PI / 2);
  }
  ctx.drawImage(flat, 0, 0);
  return baseFromCanvas(out);
}
