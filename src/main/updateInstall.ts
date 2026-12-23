import fs from 'node:fs';
import path from 'node:path';

export interface DownloadProgress {
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number;
}

export interface DownloadUpdateFileOptions {
  url: string;
  destinationPartPath: string;
  expectedSize?: number | null;
  userAgent: string;
  fetchImpl?: typeof fetch;
  onProgress?: (progress: DownloadProgress) => void;
}

/** Only a plain file name from a release asset is accepted. */
export function safeUpdateFilename(name: unknown): string {
  if (typeof name !== 'string') throw new Error('The release asset has no file name.');
  const trimmed = name.trim();
  if (
    !trimmed ||
    trimmed === '.' ||
    trimmed === '..' ||
    path.basename(trimmed) !== trimmed ||
    /[\\/:*?"<>|\0]/.test(trimmed)
  ) {
    throw new Error('The release asset has an unsafe file name.');
  }
  return trimmed;
}

/** Downloads a release asset to a .part file and verifies its byte count. */
export async function downloadUpdateFile(options: DownloadUpdateFileOptions): Promise<{ bytes: number }> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new Error('Downloads are not available in this environment.');
  const response = await fetchImpl(options.url, {
    headers: {
      Accept: 'application/octet-stream',
      'User-Agent': options.userAgent,
    },
    redirect: 'follow',
  });
  if (!response.ok) throw new Error(`The update download failed (HTTP ${response.status}).`);
  const headerLength = Number(response.headers.get('content-length'));
  const totalBytes =
    Number.isFinite(headerLength) && headerLength > 0
      ? headerLength
      : Number.isFinite(options.expectedSize) && (options.expectedSize ?? 0) > 0
        ? options.expectedSize!
        : null;
  const reader = response.body?.getReader();
  if (!reader) throw new Error('The update server returned an empty response.');

  let handle: fs.promises.FileHandle | null = await fs.promises.open(options.destinationPartPath, 'w');
  let downloadedBytes = 0;
  let lastReported = 0;
  const report = (force = false) => {
    const now = Date.now();
    if (!force && now - lastReported < 120) return;
    lastReported = now;
    const percent = totalBytes
      ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100))
      : 0;
    options.onProgress?.({ downloadedBytes, totalBytes, percent });
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      let offset = 0;
      while (offset < chunk.length) {
        const { bytesWritten } = await handle.write(chunk, offset, chunk.length - offset);
        if (!bytesWritten) throw new Error('Could not write the update file to disk.');
        offset += bytesWritten;
      }
      downloadedBytes += chunk.length;
      report();
    }
    await handle.close();
    handle = null;
    if (downloadedBytes === 0) throw new Error('The downloaded update file was empty.');
    if (totalBytes !== null && downloadedBytes !== totalBytes) {
      throw new Error(
        `The update download was incomplete (${downloadedBytes} of ${totalBytes} bytes).`,
      );
    }
    options.onProgress?.({
      downloadedBytes,
      totalBytes,
      percent: 100,
    });
    return { bytes: downloadedBytes };
  } catch (error) {
    if (handle) await handle.close().catch(() => {});
    fs.rmSync(options.destinationPartPath, { force: true });
    throw error;
  }
}
