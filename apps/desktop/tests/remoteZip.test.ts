import { crc32, deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  createRangeFetcher,
  inspectRemoteZip,
  readRemotePage,
  type RangeFetcher,
} from '../src/main/remoteZip';

type Entry = { name: string; data: Buffer; deflate?: boolean };

/** Builds a minimal ZIP archive (local headers, central directory, EOCD). */
function buildZip(entries: Entry[]) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const body = entry.deflate ? deflateRawSync(entry.data) : entry.data;
    const method = entry.deflate ? 8 : 0;
    const crc = crc32(entry.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, body);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += local.length + name.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(directory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, eocd]);
}

function rangeServer(file: Buffer) {
  const requests: string[] = [];
  const fetchRange: RangeFetcher = async (url, start, end) => {
    requests.push(`${start}-${end}`);
    return {
      url,
      totalSize: file.length,
      bytes: file.subarray(start, end + 1),
    };
  };
  return { fetchRange, requests };
}

const page = (label: string) => Buffer.from(`image ${label} `.repeat(200));

describe('remote CBZ streaming', () => {
  const zip = buildZip([
    { name: 'Comic/page10.jpg', data: page('10'), deflate: true },
    { name: 'Comic/page2.jpg', data: page('2') },
    { name: '__MACOSX/Comic/._page2.jpg', data: page('junk') },
    { name: 'Comic/ComicInfo.xml', data: Buffer.from('<x/>') },
    { name: 'Comic/page1.png', data: page('1'), deflate: true },
  ]);

  it('indexes pages in the same natural order as local archives', async () => {
    const { fetchRange } = rangeServer(zip);
    const index = await inspectRemoteZip(fetchRange, 'https://host/c.cbz');
    expect(index.entries.map((entry) => entry.name)).toEqual([
      'Comic/page1.png',
      'Comic/page2.jpg',
      'Comic/page10.jpg',
    ]);
  });

  it('reads stored and deflated pages and checks their CRC', async () => {
    const { fetchRange, requests } = rangeServer(zip);
    const index = await inspectRemoteZip(fetchRange, 'https://host/c.cbz');
    requests.length = 0;
    const first = await readRemotePage(fetchRange, index, 0);
    expect(first.data.equals(page('1'))).toBe(true);
    expect(first.mimeType).toBe('image/png');
    expect(requests).toHaveLength(2);
    const second = await readRemotePage(fetchRange, index, 1);
    expect(second.data.equals(page('2'))).toBe(true);
    await expect(readRemotePage(fetchRange, index, 3)).rejects.toThrow(
      'does not exist',
    );
  });

  it('rejects corrupted page data', async () => {
    const corrupt = Buffer.from(zip);
    const { fetchRange } = rangeServer(corrupt);
    const index = await inspectRemoteZip(fetchRange, 'https://host/c.cbz');
    const stored = index.entries[1];
    // Flip a byte inside the stored page body.
    corrupt[stored.localHeaderOffset + 30 + stored.name.length + 5] ^= 0xff;
    await expect(readRemotePage(fetchRange, index, 1)).rejects.toThrow(
      'failed archive validation',
    );
  });

  it('explains RAR and non-archive files', async () => {
    await expect(
      inspectRemoteZip(
        rangeServer(Buffer.from('Rar!\x1a\x07\x00padding-padding-padding'))
          .fetchRange,
        'https://host/c.cbr',
      ),
    ).rejects.toThrow('CBZ/ZIP copies only');
    await expect(
      inspectRemoteZip(
        rangeServer(Buffer.from('<html>not a comic at all</html>')).fetchRange,
        'https://host/page',
      ),
    ).rejects.toThrow('not a CBZ/ZIP');
  });

  it('rejects unsafe paths', async () => {
    const evil = buildZip([{ name: '../evil.jpg', data: page('x') }]);
    await expect(
      inspectRemoteZip(rangeServer(evil).fetchRange, 'https://host/c.cbz'),
    ).rejects.toThrow('unsafe path');
  });
});

describe('range fetcher', () => {
  const respond =
    (status: number, headers: Record<string, string>, body = '') =>
    async () =>
      Object.defineProperty(new Response(body, { status, headers }), 'url', {
        value: 'https://cdn.host/final.cbz',
      });

  it('accepts a matching partial response and reports the final URL', async () => {
    const fetchRange = createRangeFetcher(
      respond(206, { 'Content-Range': 'bytes 0-3/100' }, 'PK\x03\x04'),
    );
    await expect(fetchRange('https://host/c', 0, 3)).resolves.toMatchObject({
      url: 'https://cdn.host/final.cbz',
      totalSize: 100,
    });
  });

  it('explains hosts that cannot stream', async () => {
    await expect(
      createRangeFetcher(respond(200, {}, 'whole file'))('https://h/c', 0, 3),
    ).rejects.toThrow('does not support reading before');
    await expect(
      createRangeFetcher(respond(403, {}))('https://h/c', 0, 3),
    ).rejects.toThrow('denied access');
    await expect(
      createRangeFetcher(
        respond(206, { 'Content-Range': 'bytes 4-7/100' }, 'abcd'),
      )('https://h/c', 0, 3),
    ).rejects.toThrow('wrong byte range');
    await expect(
      createRangeFetcher(
        respond(200, { 'Content-Type': 'text/html' }, '<html>'),
      )('https://h/c', 0, 3),
    ).rejects.toThrow('web page');
  });
});
