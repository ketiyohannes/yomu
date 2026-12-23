/**
 * Which archive entries count as pages. Local and streamed archives share
 * these rules so a streamed page number matches the downloaded copy.
 */

export const IMAGE_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
};
export const MAX_PAGES = 5000;
export const MAX_PAGE_BYTES = 96 * 1024 * 1024;

export function isPageName(path: string) {
  if (path.endsWith('/') || path.startsWith('__MACOSX/')) return false;
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return (
    !name.startsWith('.') &&
    dot > 0 &&
    name.slice(dot).toLowerCase() in IMAGE_TYPES
  );
}
