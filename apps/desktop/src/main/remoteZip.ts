import { crc32, inflateRawSync } from 'node:zlib';
import { comparePageNames } from '@shared/titles';
import { IMAGE_TYPES, isPageName, MAX_PAGE_BYTES, MAX_PAGES } from './pages';

/**
 * Reads CBZ pages straight from a download link with HTTP range requests:
 * the tail of the file locates the ZIP central directory, which lists every
 * page's offset, so each page costs two small requests.
 */

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const MAX_EOCD_SEARCH = 65_557;
const MAX_CENTRAL_DIRECTORY_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL_BYTES = 4 * 1024 * 1024 * 1024;

export class StreamError extends Error {}

export type RangeResponse = {
  /** URL after redirects; later requests skip the redirect chain. */
  url: string;
  totalSize: number;
  bytes: Buffer;
};

export type RangeFetcher = (
  url: string,
  start: number,
  end: number,
) => Promise<RangeResponse>;

export type RemoteZipEntry = {
  name: string;
  method: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
};

export type RemoteZipIndex = {
  url: string;
  totalSize: number;
  entries: RemoteZipEntry[];
};

export function createRangeFetcher(
  fetchImpl: (url: string, init: RequestInit) => Promise<Response>,
): RangeFetcher {
  return async (url, start, end) => {
    if (start < 0 || end < start)
      throw new StreamError('Invalid remote byte range.');
    const response = await fetchImpl(url, {
      headers: {
        Range: `bytes=${start}-${end}`,
        'Accept-Encoding': 'identity',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(30_000),
    });
    try {
      const finalUrl = new URL(response.url || url);
      if (finalUrl.protocol !== 'https:' && finalUrl.protocol !== 'http:')
        throw new StreamError(
          'The download redirect uses an unsupported protocol.',
        );
      if (response.status === 403)
        throw new StreamError(
          'This file server denied access (403). Try another copy.',
        );
      if (response.status === 404 || response.status === 410)
        throw new StreamError('This download link has expired or was removed.');
      if (response.headers.get('content-type')?.startsWith('text/html'))
        throw new StreamError(
          'This host shows a web page before the file. Use Download instead.',
        );
      if (response.status !== 206)
        throw new StreamError(
          'This host does not support reading before the file finishes downloading.',
        );
      const match = response.headers
        .get('content-range')
        ?.trim()
        .match(/^bytes\s+(\d+)-(\d+)\/(\d+)$/i);
      if (!match)
        throw new StreamError(
          'The download host did not report the archive size.',
        );
      const [responseStart, responseEnd, totalSize] = match
        .slice(1)
        .map(Number);
      if (responseStart !== start || responseEnd !== end || totalSize <= end)
        throw new StreamError(
          'The download host returned the wrong byte range.',
        );
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length !== end - start + 1)
        throw new StreamError(
          'The download host returned an incomplete byte range.',
        );
      return { url: finalUrl.toString(), totalSize, bytes };
    } finally {
      if (!response.bodyUsed) void response.body?.cancel().catch(() => {});
    }
  };
}

function validatePath(name: string) {
  if (
    name.startsWith('/') ||
    /^[A-Za-z]:/.test(name) ||
    name.split('/').includes('..')
  )
    throw new StreamError('The archive contains an unsafe path.');
}

export function parseCentralDirectory(
  bytes: Buffer,
  expectedEntries: number,
  archiveSize: number,
): RemoteZipEntry[] {
  const pages: RemoteZipEntry[] = [];
  let offset = 0;
  let total = 0;
  for (let read = 0; read < expectedEntries; read += 1) {
    if (
      offset + 46 > bytes.length ||
      bytes.readUInt32LE(offset) !== CENTRAL_SIGNATURE
    )
      throw new StreamError('The remote CBZ directory is corrupt.');
    const flags = bytes.readUInt16LE(offset + 8);
    const method = bytes.readUInt16LE(offset + 10);
    const crc = bytes.readUInt32LE(offset + 16);
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const uncompressedSize = bytes.readUInt32LE(offset + 24);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const commentLength = bytes.readUInt16LE(offset + 32);
    const diskStart = bytes.readUInt16LE(offset + 34);
    const localHeaderOffset = bytes.readUInt32LE(offset + 42);
    const next = offset + 46 + nameLength + extraLength + commentLength;
    if (next > bytes.length)
      throw new StreamError('The remote CBZ directory is truncated.');
    if (flags & 0x1)
      throw new StreamError('Encrypted CBZ archives cannot be streamed.');
    if (diskStart !== 0)
      throw new StreamError('Multipart CBZ archives cannot be streamed.');
    if (
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff
    )
      throw new StreamError(
        'ZIP64 archives must finish downloading before reading.',
      );
    const name = bytes
      .subarray(offset + 46, offset + 46 + nameLength)
      .toString(flags & 0x800 ? 'utf8' : 'latin1')
      .replace(/\\/g, '/');
    validatePath(name);
    if (isPageName(name)) {
      if (method !== 0 && method !== 8)
        throw new StreamError(
          'This CBZ uses an unsupported compression method.',
        );
      if (compressedSize > MAX_PAGE_BYTES || uncompressedSize > MAX_PAGE_BYTES)
        throw new StreamError('A page is too large to stream safely.');
      if (localHeaderOffset + 30 > archiveSize)
        throw new StreamError(
          'The remote CBZ contains an invalid page offset.',
        );
      total += uncompressedSize;
      if (total > MAX_TOTAL_BYTES)
        throw new StreamError('The CBZ is too large to stream safely.');
      pages.push({
        name,
        method,
        crc32: crc,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
      });
      if (pages.length > MAX_PAGES)
        throw new StreamError(`Archives are limited to ${MAX_PAGES} pages.`);
    }
    offset = next;
  }
  // Same order as the local archive reader, so page numbers carry over once
  // the full download is imported.
  return pages.sort((a, b) => comparePageNames(a.name, b.name));
}

export async function inspectRemoteZip(
  fetchRange: RangeFetcher,
  url: string,
): Promise<RemoteZipIndex> {
  const probe = await fetchRange(url, 0, 3);
  const magic = probe.bytes;
  if (magic.toString('latin1') === 'Rar!')
    throw new StreamError(
      'Read now supports CBZ/ZIP copies only. Download this CBR copy instead.',
    );
  if (magic.readUInt32LE(0) !== LOCAL_SIGNATURE)
    throw new StreamError('This copy is not a CBZ/ZIP archive.');
  const { totalSize } = probe;
  if (totalSize < 22)
    throw new StreamError('The remote file is not a readable CBZ.');

  const tailLength = Math.min(totalSize, MAX_EOCD_SEARCH);
  const tail = (
    await fetchRange(probe.url, totalSize - tailLength, totalSize - 1)
  ).bytes;
  let eocd = -1;
  for (let offset = tail.length - 22; offset >= 0; offset -= 1) {
    if (
      tail.readUInt32LE(offset) === EOCD_SIGNATURE &&
      offset + 22 + tail.readUInt16LE(offset + 20) <= tail.length
    ) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new StreamError('The remote file is not a standard CBZ.');

  const disk = tail.readUInt16LE(eocd + 4);
  const directoryDisk = tail.readUInt16LE(eocd + 6);
  const entriesOnDisk = tail.readUInt16LE(eocd + 8);
  const entryCount = tail.readUInt16LE(eocd + 10);
  const directorySize = tail.readUInt32LE(eocd + 12);
  const directoryOffset = tail.readUInt32LE(eocd + 16);
  if (disk !== 0 || directoryDisk !== 0 || entriesOnDisk !== entryCount)
    throw new StreamError('Multipart CBZ archives cannot be streamed.');
  if (
    entryCount === 0 ||
    entryCount === 0xffff ||
    directorySize === 0xffffffff ||
    directoryOffset === 0xffffffff
  )
    throw new StreamError(
      'ZIP64 or empty archives must finish downloading before reading.',
    );
  if (directorySize > MAX_CENTRAL_DIRECTORY_BYTES)
    throw new StreamError('The CBZ directory is too large to stream safely.');
  if (directorySize <= 0 || directoryOffset + directorySize > totalSize)
    throw new StreamError('The remote CBZ directory is corrupt.');

  const central = (
    await fetchRange(
      probe.url,
      directoryOffset,
      directoryOffset + directorySize - 1,
    )
  ).bytes;
  const entries = parseCentralDirectory(central, entryCount, totalSize);
  if (!entries.length)
    throw new StreamError('No comic pages were found in this archive.');
  return { url: probe.url, totalSize, entries };
}

export async function readRemotePage(
  fetchRange: RangeFetcher,
  index: RemoteZipIndex,
  pageIndex: number,
) {
  const entry = index.entries[pageIndex];
  if (!entry) throw new StreamError(`Page ${pageIndex + 1} does not exist.`);
  const header = (
    await fetchRange(
      index.url,
      entry.localHeaderOffset,
      entry.localHeaderOffset + 29,
    )
  ).bytes;
  if (header.readUInt32LE(0) !== LOCAL_SIGNATURE)
    throw new StreamError('The remote page header is corrupt.');
  const dataStart =
    entry.localHeaderOffset +
    30 +
    header.readUInt16LE(26) +
    header.readUInt16LE(28);
  if (dataStart + entry.compressedSize > index.totalSize)
    throw new StreamError('The remote page range is invalid.');
  const compressed = entry.compressedSize
    ? (
        await fetchRange(
          index.url,
          dataStart,
          dataStart + entry.compressedSize - 1,
        )
      ).bytes
    : Buffer.alloc(0);
  const data =
    entry.method === 0
      ? compressed
      : inflateRawSync(compressed, { maxOutputLength: MAX_PAGE_BYTES });
  if (data.length !== entry.uncompressedSize || crc32(data) !== entry.crc32)
    throw new StreamError('The streamed page failed archive validation.');
  return { data, mimeType: IMAGE_TYPES[extensionOf(entry.name)] };
}

function extensionOf(name: string) {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot).toLowerCase();
}
