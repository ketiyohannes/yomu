import { extname } from 'node:path';
import yauzl, { type Entry, type ZipFile } from 'yauzl';
import { comparePageNames } from '@shared/titles';
import { IMAGE_TYPES, isPageName, MAX_PAGE_BYTES, MAX_PAGES } from './pages';

const MAX_OPEN_ARCHIVES = 6;

export class ArchiveError extends Error {}

type OpenArchive = { zip: ZipFile; pages: Entry[]; users: number };

// Open archives are kept briefly so page turns reuse the parsed central
// directory. Archives in use are never evicted.
const cache = new Map<string, Promise<OpenArchive>>();

function isPage(entry: Entry) {
  return isPageName(entry.fileName);
}

async function load(filePath: string): Promise<OpenArchive> {
  let zip: ZipFile;
  try {
    zip = await yauzl.openPromise(filePath, {
      lazyEntries: true,
      autoClose: false,
    });
  } catch (error) {
    throw new ArchiveError(
      `This file is not a readable CBZ/ZIP archive (${(error as Error).message}).`,
    );
  }
  const pages: Entry[] = [];
  try {
    for await (const entry of zip.eachEntry()) {
      if (!isPage(entry)) continue;
      pages.push(entry);
      if (pages.length > MAX_PAGES)
        throw new ArchiveError(`Archives are limited to ${MAX_PAGES} pages.`);
    }
  } catch (error) {
    zip.close();
    throw error;
  }
  if (!pages.length) {
    zip.close();
    throw new ArchiveError('No comic pages were found in this archive.');
  }
  pages.sort((a, b) => comparePageNames(a.fileName, b.fileName));
  return { zip, pages, users: 0 };
}

async function evictIdle() {
  if (cache.size <= MAX_OPEN_ARCHIVES) return;
  for (const [path, pending] of cache) {
    if (cache.size <= MAX_OPEN_ARCHIVES) return;
    const archive = await pending.catch(() => undefined);
    if (archive?.users) continue;
    cache.delete(path);
    archive?.zip.close();
  }
}

async function withArchive<T>(
  filePath: string,
  task: (archive: OpenArchive) => Promise<T>,
) {
  let pending = cache.get(filePath);
  if (!pending) {
    pending = load(filePath);
    cache.set(filePath, pending);
    pending.catch(() => cache.delete(filePath));
  } else {
    // Refresh recency so the most recently read archive is evicted last.
    cache.delete(filePath);
    cache.set(filePath, pending);
  }
  const archive = await pending;
  archive.users += 1;
  try {
    return await task(archive);
  } finally {
    archive.users -= 1;
    void evictIdle();
  }
}

export function inspectArchive(filePath: string) {
  return withArchive(filePath, async ({ pages }) => ({
    pageCount: pages.length,
  }));
}

export function readPage(filePath: string, index: number) {
  return withArchive(filePath, async ({ zip, pages }) => {
    const entry = pages[index];
    if (!entry) throw new ArchiveError(`Page ${index + 1} does not exist.`);
    if (entry.uncompressedSize > MAX_PAGE_BYTES)
      throw new ArchiveError('This page is too large to display.');
    const stream = await zip.openReadStreamPromise(entry);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    return {
      data: Buffer.concat(chunks),
      mimeType: IMAGE_TYPES[extname(entry.fileName).toLowerCase()],
    };
  });
}

export function closeArchive(filePath: string) {
  const pending = cache.get(filePath);
  cache.delete(filePath);
  void pending?.then((archive) => archive.zip.close()).catch(() => undefined);
}

export function closeAllArchives() {
  for (const path of [...cache.keys()]) closeArchive(path);
}
