import type { DesktopComic } from '@shared/types';

export function readFraction(comic: DesktopComic) {
  if (comic.finishedAt) return 1;
  return comic.pageCount > 1 ? comic.currentPage / (comic.pageCount - 1) : 0;
}

export function readingState(comic: DesktopComic) {
  if (comic.finishedAt) return 'finished';
  return comic.currentPage > 0 ? 'reading' : 'unread';
}

export function formatBytes(bytes: number) {
  if (!bytes) return '0 MB';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exponent = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  );
  const value = bytes / 1024 ** exponent;
  return `${value.toFixed(value >= 10 || exponent < 2 ? 0 : 1)} ${units[exponent]}`;
}

export function relativeDay(iso?: string) {
  if (!iso) return '';
  const days = Math.floor(
    (new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) /
      86_400_000,
  );
  if (days <= 0) return 'Opened today';
  if (days === 1) return 'Opened yesterday';
  if (days < 7) return `Opened ${days} days ago`;
  return `Opened ${new Date(iso).toLocaleDateString()}`;
}

export const pageUrl = (comic: DesktopComic, index: number) =>
  `yomu://page/${comic.id}/${index}`;
export const coverUrl = (comic: DesktopComic) => `yomu://cover/${comic.id}`;
export const streamPageUrl = (streamId: string, index: number) =>
  `yomu://stream/${streamId}/${index}`;

/** Strips Electron's IPC prefix so main-process errors read naturally. */
export function errorMessage(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(
    /^Error invoking remote method '[^']+': (?:\w*Error: )?/,
    '',
  );
}
