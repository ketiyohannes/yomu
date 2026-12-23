import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Session } from 'electron';
import { comicIdentity } from '@shared/titles';
import type {
  DesktopComic,
  DownloadInput,
  ReadNowResult,
  StreamSession,
} from '@shared/types';
import type { Downloads } from './downloads';
import type { Library } from './library';
import { IMAGE_TYPES } from './pages';
import {
  createRangeFetcher,
  inspectRemoteZip,
  readRemotePage,
  StreamError,
  type RemoteZipIndex,
} from './remoteZip';
import type { Store } from './store';

type Page = { data: Buffer; mimeType: string };

/**
 * "Read now": pages are fetched from the download link on demand while the
 * full download runs alongside. Fetched pages are cached on disk per session
 * and removed once the download is in the library.
 */
export class Streams {
  private readonly fetchRange;
  private indexes = new Map<string, Promise<RemoteZipIndex>>();
  private pending = new Map<string, Promise<Page>>();

  constructor(
    private readonly store: Store,
    private readonly cacheDir: string,
    session: Session,
    private readonly library: Library,
    private readonly downloads: Downloads,
    private readonly notify: () => void,
  ) {
    this.fetchRange = createRangeFetcher((url, init) =>
      session.fetch(url, init),
    );
  }

  list() {
    return this.store.data.streams;
  }

  get(id: string) {
    return this.list().find((stream) => stream.id === id);
  }

  /**
   * Drops sessions that can no longer be read: transfers do not survive a
   * restart, and finished ones are read from the library instead.
   */
  async prune() {
    const keep = this.list().filter((stream) => {
      if (stream.comicId) return false;
      const download = this.store.data.downloads.find(
        (record) => record.id === stream.downloadId,
      );
      return download?.state === 'downloading';
    });
    const dropped = this.list().filter((stream) => !keep.includes(stream));
    if (!dropped.length) return;
    this.store.data.streams = keep;
    this.store.save();
    await Promise.all(dropped.map((stream) => this.clearCache(stream.id)));
  }

  async open(input: DownloadInput): Promise<ReadNowResult> {
    const sourceUrl = input.sourceUrl ?? input.url;
    const owned = this.library
      .list()
      .find((comic) => comic.sourceUrl === sourceUrl);
    if (owned) return { kind: 'comic', id: owned.id };

    const active = this.list().find(
      (stream) =>
        stream.sourceUrl === sourceUrl &&
        !stream.comicId &&
        this.downloadState(stream) === 'downloading',
    );
    if (active) return { kind: 'stream', id: active.id };

    const url = new URL(input.url);
    if (url.protocol !== 'https:' && url.protocol !== 'http:')
      throw new StreamError('Only web links can be read.');
    const index = await inspectRemoteZip(this.fetchRange, url.toString());

    const download =
      this.store.data.downloads.find(
        (record) =>
          record.sourceUrl === sourceUrl && record.state === 'downloading',
      ) ?? (await this.downloads.start({ ...input, sourceUrl }));

    // A previous session for the same comic keeps its reading position.
    const previous = this.list().find(
      (stream) => stream.sourceUrl === sourceUrl,
    );
    const now = new Date().toISOString();
    const identity = comicIdentity(input.title);
    const stream: StreamSession = {
      id: randomUUID(),
      title: input.title,
      seriesName: identity.seriesName,
      issueLabel: identity.issueLabel,
      sourceUrl,
      url: index.url,
      coverUrl: input.coverUrl,
      downloadId: download.id,
      pageCount: index.entries.length,
      currentPage: Math.min(
        previous?.currentPage ?? 0,
        index.entries.length - 1,
      ),
      createdAt: now,
      updatedAt: now,
    };
    this.indexes.set(stream.id, Promise.resolve(index));
    if (previous) await this.remove(previous.id);
    this.store.data.streams.unshift(stream);
    this.store.save();
    this.notify();
    return { kind: 'stream', id: stream.id };
  }

  setProgress(id: string, page: number) {
    const stream = this.get(id);
    if (!stream || !Number.isInteger(page)) return;
    stream.currentPage = Math.max(0, Math.min(stream.pageCount - 1, page));
    stream.updatedAt = new Date().toISOString();
    this.store.save();
    this.notify();
  }

  /** Carries the reading position over to the downloaded copy. */
  attachComic(downloadId: string, comic: DesktopComic) {
    const stream = this.list().find((item) => item.downloadId === downloadId);
    if (!stream) return;
    stream.comicId = comic.id;
    stream.updatedAt = new Date().toISOString();
    if (stream.currentPage > 0 && stream.pageCount === comic.pageCount) {
      this.library.setProgress(comic.id, stream.currentPage);
    }
    this.store.save();
    this.notify();
  }

  async page(id: string, pageIndex: number): Promise<Page> {
    const stream = this.get(id);
    if (!stream) throw new StreamError('This reading session has ended.');
    if (!Number.isInteger(pageIndex) || pageIndex < 0)
      throw new StreamError('Invalid page.');
    const key = `${id}/${pageIndex}`;
    let pending = this.pending.get(key);
    if (!pending) {
      pending = this.loadPage(stream, pageIndex).finally(() =>
        this.pending.delete(key),
      );
      this.pending.set(key, pending);
    }
    return pending;
  }

  private async loadPage(stream: StreamSession, pageIndex: number) {
    const file = join(this.cacheDir, stream.id, String(pageIndex));
    const index = await this.index(stream);
    const entry = index.entries[pageIndex];
    if (!entry) throw new StreamError(`Page ${pageIndex + 1} does not exist.`);
    try {
      const data = await readFile(file);
      if (data.length === entry.uncompressedSize)
        return { data, mimeType: mimeTypeOf(entry.name) };
    } catch {
      // Not cached yet.
    }
    const page = await readRemotePage(this.fetchRange, index, pageIndex);
    await mkdir(join(this.cacheDir, stream.id), { recursive: true });
    const temporary = `${file}.part`;
    await writeFile(temporary, page.data);
    await rename(temporary, file);
    return page;
  }

  private index(stream: StreamSession) {
    let pending = this.indexes.get(stream.id);
    if (!pending) {
      pending = inspectRemoteZip(this.fetchRange, stream.url);
      this.indexes.set(stream.id, pending);
      pending.catch(() => this.indexes.delete(stream.id));
    }
    return pending;
  }

  /** Ends sessions that belonged to a removed download. */
  async forgetDownload(downloadId: string) {
    await Promise.all(
      this.list()
        .filter((stream) => stream.downloadId === downloadId)
        .map((stream) => this.remove(stream.id)),
    );
  }

  private async remove(id: string) {
    this.store.data.streams = this.list().filter((stream) => stream.id !== id);
    this.indexes.delete(id);
    this.store.save();
    this.notify();
    await this.clearCache(id);
  }

  private clearCache(id: string) {
    return rm(join(this.cacheDir, id), { recursive: true, force: true });
  }

  private downloadState(stream: StreamSession) {
    return this.store.data.downloads.find(
      (record) => record.id === stream.downloadId,
    )?.state;
  }
}

function mimeTypeOf(name: string) {
  const extension = name.slice(name.lastIndexOf('.')).toLowerCase();
  return IMAGE_TYPES[extension] ?? 'application/octet-stream';
}
