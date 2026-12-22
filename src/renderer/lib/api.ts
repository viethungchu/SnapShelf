export const api = window.snapshelf;

export function snapUrl(filePath: string): string {
  return `snapfile://local/file?path=${encodeURIComponent(filePath)}`;
}

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}
