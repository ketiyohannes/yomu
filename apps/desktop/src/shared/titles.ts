import { parseComicIdentity } from '@yomu/core/grouping';

const ARCHIVE_EXTENSION = /\.(cbz|zip|cbr|rar)$/i;

/**
 * Turns a release file name such as `Saga_054_(2018)_(Digital)_(Zone-Empire).cbz`
 * into a readable title (`Saga 054 (2018)`), keeping only the year tag.
 */
export function titleFromFileName(fileName: string) {
  const title = fileName
    .replace(ARCHIVE_EXTENSION, '')
    .replace(/_/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\((?!(?:19|20)\d{2}\))[^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return title || fileName;
}

export function comicIdentity(title: string) {
  const identity = parseComicIdentity(title);
  const bareNumber = !identity.issueLabel
    ? identity.seriesName.match(/^(.*\S)\s+(\d{1,3}(?:\.\d+)?)$/)
    : null;
  if (bareNumber)
    return {
      seriesName: bareNumber[1],
      issueLabel: `#${bareNumber[2].replace(/^0+(?=\d)/, '')}`,
      issueNumber: Number.parseFloat(bareNumber[2]),
      editionType: identity.editionType,
    };
  return {
    seriesName: identity.seriesName || title,
    issueLabel: identity.issueLabel,
    issueNumber: identity.issueNumber,
    editionType: identity.editionType,
  };
}

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

export function compareComics(
  a: { seriesName: string; issueNumber?: number; title: string },
  b: { seriesName: string; issueNumber?: number; title: string },
) {
  return (
    collator.compare(a.seriesName, b.seriesName) ||
    (a.issueNumber ?? Number.MAX_SAFE_INTEGER) -
      (b.issueNumber ?? Number.MAX_SAFE_INTEGER) ||
    collator.compare(a.title, b.title)
  );
}

export function comparePageNames(a: string, b: string) {
  return collator.compare(a, b);
}
