import type { EditionType, SourceSeriesIssue } from '@yomu/core';
import { normalizeSeriesName } from '@yomu/core/grouping';
import type { DesktopComic } from './types';

export type ComicSeries = {
  /** Run key when known, otherwise `name:<normalized series name>`. */
  key: string;
  name: string;
  sourceSeriesKey?: string;
  comics: DesktopComic[];
};

const EDITION_RANK: Record<EditionType, number> = {
  issue: 0,
  annual: 1,
  special: 2,
  collection: 3,
};

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

type Orderable = {
  editionType?: EditionType;
  issueNumber?: number;
  issueLabel?: string;
  title: string;
};

/** Reading order inside a run: issues, then annuals, specials, collections. */
export function compareIssues(a: Orderable, b: Orderable) {
  return (
    EDITION_RANK[a.editionType ?? 'issue'] -
      EDITION_RANK[b.editionType ?? 'issue'] ||
    (a.issueNumber ?? Number.MAX_SAFE_INTEGER) -
      (b.issueNumber ?? Number.MAX_SAFE_INTEGER) ||
    collator.compare(a.issueLabel ?? a.title, b.issueLabel ?? b.title)
  );
}

function nameKey(comic: DesktopComic) {
  const normalized = normalizeSeriesName(comic.seriesName);
  // An unparseable name must not pull unrelated comics into one shelf.
  return `name:${normalized || `comic:${comic.id}`}`;
}

/**
 * Groups comics into series. Downloads carry their GetComics run, which wins;
 * imported files join a run with the same name when exactly one run has it,
 * otherwise they group by their parsed series name.
 */
export function groupComics(comics: DesktopComic[]): ComicSeries[] {
  const groups = new Map<string, ComicSeries>();
  const runsByName = new Map<string, Set<string>>();
  for (const comic of comics) {
    if (!comic.sourceSeriesKey) continue;
    const name = nameKey(comic);
    const runs = runsByName.get(name) ?? new Set();
    runs.add(comic.sourceSeriesKey);
    runsByName.set(name, runs);
  }
  for (const comic of comics) {
    const runs = runsByName.get(nameKey(comic));
    const run =
      comic.sourceSeriesKey ?? (runs?.size === 1 ? [...runs][0] : undefined);
    const key = run ?? nameKey(comic);
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        name: comic.seriesName,
        sourceSeriesKey: run,
        comics: [],
      };
      groups.set(key, group);
    }
    group.comics.push(comic);
  }
  return [...groups.values()]
    .map((group) => ({ ...group, comics: group.comics.sort(compareIssues) }))
    .sort((a, b) => collator.compare(a.name, b.name));
}

/** The issue to open next: the latest one in progress, else the first unread. */
export function nextToRead(comics: DesktopComic[]) {
  const inProgress = comics
    .filter((comic) => !comic.finishedAt && comic.currentPage > 0)
    .sort((a, b) =>
      (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''),
    )[0];
  return inProgress ?? comics.find((comic) => !comic.finishedAt) ?? comics[0];
}

/** Matches a discovered run issue to the downloaded copy, if any. */
export function ownedCopy(issue: SourceSeriesIssue, comics: DesktopComic[]) {
  return comics.find((comic) => comic.sourceUrl === issue.sourceUrl);
}
