import type { GitHubReleasePayload, UpdateStatus } from '../shared/types';

export const RELEASES_PAGE_URL = 'https://github.com/viethungchu/SnapShelf/releases';
export const LATEST_RELEASE_API_URL =
  'https://api.github.com/repos/viethungchu/SnapShelf/releases/latest';

const ALLOWED_RELEASE_PREFIX = `${RELEASES_PAGE_URL}/`;

interface ParsedVersion {
  numbers: [number, number, number];
  prerelease: string[];
}

function parseVersion(raw: unknown): ParsedVersion | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^v/i, '');
  const match = cleaned.match(
    /^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/,
  );
  if (!match) return null;
  return {
    numbers: [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)],
    prerelease: match[4] ? match[4].split('.') : [],
  };
}

function comparePrerelease(a: string[], b: string[]): number {
  // A release without a prerelease suffix sorts after any prerelease of the
  // same major.minor.patch version.
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1;
  if (b.length === 0) return -1;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const left = a[i];
    const right = b[i];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    const leftNum = /^\d+$/.test(left) ? Number(left) : null;
    const rightNum = /^\d+$/.test(right) ? Number(right) : null;
    if (leftNum !== null && rightNum !== null) {
      if (leftNum !== rightNum) return leftNum > rightNum ? 1 : -1;
    } else if (leftNum !== null) {
      return -1;
    } else if (rightNum !== null) {
      return 1;
    } else if (left !== right) {
      return left > right ? 1 : -1;
    }
  }
  return 0;
}

/** Returns 1 if `a` is newer than `b`, -1 if older, 0 if equal. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (left.numbers[i] !== right.numbers[i]) return left.numbers[i] > right.numbers[i] ? 1 : -1;
  }
  return comparePrerelease(left.prerelease, right.prerelease);
}

export function isNewerVersion(latest: string, current: string): boolean {
  return compareVersions(latest, current) > 0;
}

/** Only snapshots links to this repository's release pages are opened externally. */
export function isAllowedReleaseUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  return (
    url === RELEASES_PAGE_URL ||
    url.startsWith(ALLOWED_RELEASE_PREFIX) ||
    url.startsWith(`${RELEASES_PAGE_URL}?`) ||
    url.startsWith(`${RELEASES_PAGE_URL}#`)
  );
}

export function updateFailureStatus(currentVersion: string, error: string): UpdateStatus {
  return {
    currentVersion,
    latestVersion: null,
    updateAvailable: false,
    releaseUrl: null,
    releaseName: null,
    publishedAt: null,
    checkedAt: new Date().toISOString(),
    error,
  };
}

export function buildUpdateStatus(
  release: GitHubReleasePayload,
  currentVersion: string,
  now: Date = new Date(),
): UpdateStatus {
  const rawTag = typeof release?.tag_name === 'string' ? release.tag_name.trim() : '';
  const parsed = parseVersion(rawTag);
  if (!rawTag || !parsed) {
    return {
      ...updateFailureStatus(currentVersion, 'The latest release has an unrecognised version tag.'),
      checkedAt: now.toISOString(),
    };
  }
  const latestVersion = rawTag.replace(/^v/i, '');
  const releaseUrl =
    typeof release.html_url === 'string' && isAllowedReleaseUrl(release.html_url)
      ? release.html_url
      : RELEASES_PAGE_URL;
  const releaseName =
    typeof release.name === 'string' && release.name.trim()
      ? release.name.trim()
      : `SnapShelf ${latestVersion}`;
  const publishedAt =
    typeof release.published_at === 'string' && !Number.isNaN(Date.parse(release.published_at))
      ? release.published_at
      : null;
  return {
    currentVersion,
    latestVersion,
    updateAvailable: isNewerVersion(latestVersion, currentVersion),
    releaseUrl,
    releaseName,
    publishedAt,
    checkedAt: now.toISOString(),
  };
}

export interface FetchUpdateOptions {
  url?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Checks the latest published GitHub Release. Network or API failures are
 * returned as an error status so callers can keep the app quiet and offline.
 */
export async function fetchUpdateStatus(
  currentVersion: string,
  options: FetchUpdateOptions = {},
): Promise<UpdateStatus> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    return updateFailureStatus(currentVersion, 'Update checks are not available in this environment.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 7000);
  try {
    const response = await fetchImpl(options.url || LATEST_RELEASE_API_URL, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `SnapShelf/${currentVersion}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      const message =
        response.status === 404
          ? 'No published release was found.'
          : `GitHub returned HTTP ${response.status}.`;
      return updateFailureStatus(currentVersion, message);
    }
    const payload = (await response.json()) as GitHubReleasePayload;
    return buildUpdateStatus(payload, currentVersion);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return updateFailureStatus(currentVersion, 'The update check timed out.');
    }
    return updateFailureStatus(
      currentVersion,
      'Could not reach GitHub Releases. Check your connection and try again.',
    );
  } finally {
    clearTimeout(timer);
  }
}
