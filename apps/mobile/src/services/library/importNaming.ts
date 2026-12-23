// Pure file-name helpers for local imports. Kept free of Expo/React Native
// imports so they can be unit tested directly.

const MAX_FILE_NAME_LENGTH = 140;
const MULTIPART_SUFFIX = /\.part(\d+)\.rar$/i;
const OLD_STYLE_VOLUME_SUFFIX = /\.r(\d{2})$/i;
const RAR_SUFFIX = /\.rar$/i;

function preservedSuffix(name: string) {
  return (
    name.match(MULTIPART_SUFFIX)?.[0] ??
    name.match(OLD_STYLE_VOLUME_SUFFIX)?.[0] ??
    name.match(/\.[a-z0-9]{1,8}$/i)?.[0] ??
    ''
  );
}

/**
 * Sanitizes a picked file name for storage. Truncation only shortens the base
 * name so the extension and any RAR volume suffix (`.part2.rar`, `.r01`) are
 * kept; the native RAR reader relies on them to locate sibling volumes.
 */
export function safeFileName(value: string) {
  const sanitized = value
    .replace(/[^a-z0-9._-]+/gi, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '');
  if (sanitized.length <= MAX_FILE_NAME_LENGTH) return sanitized;
  const suffix = preservedSuffix(sanitized);
  const base = sanitized
    .slice(0, sanitized.length - suffix.length)
    .slice(0, Math.max(0, MAX_FILE_NAME_LENGTH - suffix.length))
    .replace(/[-.]+$/, '');
  return `${base}${suffix}`;
}

/** Sort key that puts the first RAR volume before its continuation volumes. */
export function multipartOrder(name: string) {
  const part = name.match(MULTIPART_SUFFIX);
  if (part) return Number(part[1]);
  if (RAR_SUFFIX.test(name)) return 0;
  const oldStyle = name.match(OLD_STYLE_VOLUME_SUFFIX);
  if (oldStyle) return Number(oldStyle[1]) + 1;
  return Number.MAX_SAFE_INTEGER;
}

/** Returns the shared base name of a RAR volume, or undefined for other files. */
function multipartSetKey(name: string) {
  const lower = name.toLowerCase();
  for (const suffix of [MULTIPART_SUFFIX, RAR_SUFFIX, OLD_STYLE_VOLUME_SUFFIX]) {
    if (suffix.test(lower)) return lower.replace(suffix, '');
  }
  return undefined;
}

function compareImportNames(left: string, right: string) {
  return (
    multipartOrder(left) - multipartOrder(right) ||
    left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' })
  );
}

/**
 * Splits picked files into import units: volumes of the same RAR set are kept
 * together (first volume first), every other file is imported on its own.
 */
export function groupImportAssets<T extends { name: string }>(assets: T[]) {
  const groups = new Map<string, T[]>();
  assets.forEach((asset, index) => {
    const setKey = multipartSetKey(asset.name ?? '');
    const key = setKey === undefined ? `file:${index}` : `rar:${setKey}`;
    groups.set(key, [...(groups.get(key) ?? []), asset]);
  });
  return [...groups.values()]
    .map((group) =>
      [...group].sort((left, right) => compareImportNames(left.name, right.name)),
    )
    .sort((left, right) =>
      left[0].name.localeCompare(right[0].name, undefined, {
        numeric: true,
        sensitivity: 'base',
      }),
    );
}

/** Derives a display title from a picked file name, dropping volume suffixes. */
export function importTitleFromFileName(name: string) {
  return name.replace(/(?:\.part\d+)?\.[^.]+$/i, '');
}
