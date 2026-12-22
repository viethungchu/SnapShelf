import { nativeImage, type NativeImage } from 'electron';

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function cropImage(image: NativeImage, rect: PixelRect): NativeImage {
  const size = image.getSize();
  const x = Math.max(0, Math.min(size.width - 1, Math.round(rect.x)));
  const y = Math.max(0, Math.min(size.height - 1, Math.round(rect.y)));
  const width = Math.max(1, Math.min(size.width - x, Math.round(rect.width)));
  const height = Math.max(1, Math.min(size.height - y, Math.round(rect.height)));
  return image.crop({ x, y, width, height });
}

/**
 * Compares the bottom `k` rows of the previous bitmap with the top `k` rows of
 * the next bitmap. Returns the overlap height in pixels, or 0 when the frames do
 * not visibly overlap. Both buffers are raw 4-byte-per-pixel bitmaps from
 * nativeImage.toBitmap().
 */
export function findVerticalOverlap(
  previous: Buffer,
  prevHeight: number,
  next: Buffer,
  nextHeight: number,
  width: number,
): { overlap: number; confidence: number } {
  const stride = width * 4;
  const maxOverlap = Math.min(prevHeight, nextHeight);
  const minOverlap = Math.max(24, Math.round(Math.min(prevHeight, nextHeight) * 0.06));

  const stepX = Math.max(1, Math.floor(width / 96));
  const sampleCols: number[] = [];
  for (let x = 0; x < width; x += stepX) sampleCols.push(x * 4);
  // Always include the far right edge; sticky scrollbars or borders live there.
  if (sampleCols[sampleCols.length - 1] !== (width - 1) * 4) sampleCols.push((width - 1) * 4);

  const rowCost = (prevStart: number, nextStart: number, row: number): number => {
    const pBase = prevStart + row * stride;
    const nBase = nextStart + row * stride;
    let total = 0;
    for (let c = 0; c < sampleCols.length; c++) {
      const offset = sampleCols[c];
      total +=
        Math.abs(previous[pBase + offset] - next[nBase + offset]) +
        Math.abs(previous[pBase + offset + 1] - next[nBase + offset + 1]) +
        Math.abs(previous[pBase + offset + 2] - next[nBase + offset + 2]);
    }
    return total / (sampleCols.length * 3);
  };

  let bestK = 0;
  let bestCost = Number.POSITIVE_INFINITY;
  const maxSampleRows = 56;

  for (let k = maxOverlap; k >= minOverlap; k -= 1) {
    const prevStart = (prevHeight - k) * stride;
    const rowCount = Math.min(maxSampleRows, k);
    const costs: number[] = [];
    for (let i = 0; i < rowCount; i++) {
      const row = rowCount === 1 ? 0 : Math.floor((i * (k - 1)) / (rowCount - 1));
      costs.push(rowCost(prevStart, 0, row));
    }
    costs.sort((a, b) => a - b);
    // Ignore the worst 20% of rows so sticky headers/footers do not block a match.
    const keep = Math.max(1, Math.floor(costs.length * 0.8));
    let sum = 0;
    for (let i = 0; i < keep; i++) sum += costs[i];
    const cost = sum / keep;

    if (cost < bestCost) {
      bestCost = cost;
      bestK = k;
    }
    // We scan from largest to smallest overlap, so the first near-perfect match
    // is the natural seam.
    if (cost <= 1.6) break;
  }

  if (bestCost > 10) return { overlap: 0, confidence: bestCost };
  return { overlap: bestK, confidence: bestCost };
}

export interface StitchOutput {
  bitmap: Buffer;
  width: number;
  height: number;
  overlap: number;
  duplicate: boolean;
}

export function stitchVertical(
  previous: Buffer,
  prevHeight: number,
  next: Buffer,
  nextHeight: number,
  width: number,
  maxHeight: number,
): StitchOutput {
  const { overlap, confidence } = findVerticalOverlap(previous, prevHeight, next, nextHeight, width);
  const stride = width * 4;
  const newRows = nextHeight - overlap;

  if (overlap > 0 && newRows < 10) {
    return {
      bitmap: previous,
      width,
      height: prevHeight,
      overlap,
      duplicate: true,
    };
  }
  if (confidence > 10) {
    // No convincing match: append the whole frame.
    const height = prevHeight + nextHeight;
    if (height > maxHeight) throw new Error('Scrolling capture is too tall. Finish and save what you have.');
    const bitmap = Buffer.allocUnsafe(height * stride);
    previous.copy(bitmap, 0, 0, prevHeight * stride);
    next.copy(bitmap, prevHeight * stride, 0, nextHeight * stride);
    return { bitmap, width, height, overlap: 0, duplicate: false };
  }

  const height = prevHeight + newRows;
  if (height > maxHeight) throw new Error('Scrolling capture is too tall. Finish and save what you have.');
  const bitmap = Buffer.allocUnsafe(height * stride);
  previous.copy(bitmap, 0, 0, prevHeight * stride);
  next.copy(bitmap, prevHeight * stride, overlap * stride, nextHeight * stride);
  return { bitmap, width, height, overlap, duplicate: false };
}

export function bitmapToImage(bitmap: Buffer, width: number, height: number): NativeImage {
  return nativeImage.createFromBitmap(bitmap, { width, height, scaleFactor: 1 });
}
