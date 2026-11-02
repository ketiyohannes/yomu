import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { shell, type DownloadItem, type Session } from 'electron';
import type {
  DesktopComic,
  DownloadInput,
  DownloadRecord,
} from '@shared/types';
import { sniffArchive, type Library } from './library';
import type { Store } from './store';

const NOTIFY_INTERVAL = 250;

export type DownloadHooks = {
  /** A finished download was added to the library. */
  imported?: (record: DownloadRecord, comic: DesktopComic) => void;
  /** A download was removed from the list. */
  removed?: (record: DownloadRecord) => void;
};

function safeFileName(name: string) {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim();
  return cleaned.slice(0, 160) || 'comic';
}

/**
 * Tracks in-app downloads through Electron's session download manager and
 * imports finished CBZ/ZIP archives into the library.
 */
export class Downloads {
  private items = new Map<string, DownloadItem>();
  private pending = new Map<string, string>();
  private lastNotify = 0;
  hooks: DownloadHooks = {};

  constructor(
    private readonly store: Store,
    private readonly library: Library,
    private readonly session: Session,
    private readonly notify: () => void,
  ) {
    // Transfers cannot survive a restart; surface them as retryable failures.
    for (const record of this.store.data.downloads)
      if (record.state === 'downloading') {
        record.state = 'failed';
        record.error = 'Interrupted when Yomu closed.';
      }
    session.on('will-download', (_event, item) => this.track(item));
  }

  list() {
    return this.store.data.downloads;
  }

  private get(id: string) {
    return this.list().find((record) => record.id === id);
  }

  private update(record: DownloadRecord, patch: Partial<DownloadRecord>) {
    Object.assign(record, patch, { updatedAt: new Date().toISOString() });
    this.store.save();
    this.notify();
  }

  async start(input: DownloadInput) {
    const url = new URL(input.url);
    if (url.protocol !== 'https:' && url.protocol !== 'http:')
      throw new Error('Only web downloads are supported.');
    const now = new Date().toISOString();
    const record: DownloadRecord = {
      id: randomUUID(),
      title: input.title,
      url: url.toString(),
      sourceUrl: input.sourceUrl,
      sourceSeriesKey: input.sourceSeriesKey,
      state: 'downloading',
      receivedBytes: 0,
      totalBytes: 0,
      createdAt: now,
      updatedAt: now,
    };
    await mkdir(this.library.libraryDir, { recursive: true });
    this.store.data.downloads.unshift(record);
    this.begin(record);
    return record;
  }

  private begin(record: DownloadRecord) {
    this.pending.set(record.url, record.id);
    this.update(record, {
      state: 'downloading',
      receivedBytes: 0,
      totalBytes: 0,
      error: undefined,
    });
    this.session.downloadURL(record.url);
  }

  private track(item: DownloadItem) {
    const origin = item.getURLChain()[0] ?? item.getURL();
    const id = this.pending.get(origin);
    const record = id ? this.get(id) : undefined;
    if (!record) {
      item.cancel();
      return;
    }
    this.pending.delete(origin);

    if (item.getMimeType().startsWith('text/html')) {
      // Landing and verification pages need a real browser session.
      item.cancel();
      this.update(record, {
        state: 'failed',
        error:
          'The host returned a web page, so it was opened in your browser.',
      });
      void shell.openExternal(record.url);
      return;
    }

    const fileName = safeFileName(item.getFilename());
    const savePath = join(this.library.libraryDir, `${record.id}-${fileName}`);
    item.setSavePath(savePath);
    this.items.set(record.id, item);
    this.update(record, {
      filePath: savePath,
      totalBytes: item.getTotalBytes(),
    });

    item.on('updated', () => {
      record.receivedBytes = item.getReceivedBytes();
      record.totalBytes = item.getTotalBytes();
      const now = Date.now();
      if (now - this.lastNotify < NOTIFY_INTERVAL) return;
      this.lastNotify = now;
      this.notify();
    });
    item.once('done', (_event, state) => {
      this.items.delete(record.id);
      if (state === 'completed') void this.finish(record, savePath, fileName);
      else
        this.update(record, {
          state: state === 'cancelled' ? 'cancelled' : 'failed',
          error:
            state === 'cancelled' ? undefined : 'The transfer was interrupted.',
        });
    });
  }

  private async finish(
    record: DownloadRecord,
    savePath: string,
    fileName: string,
  ) {
    try {
      const kind = await sniffArchive(savePath);
      if (kind !== 'zip') {
        this.update(record, {
          state: 'unsupported',
          receivedBytes: record.totalBytes || record.receivedBytes,
          error:
            kind === 'rar'
              ? 'Saved. CBR/RAR archives cannot be read on desktop yet.'
              : 'Saved, but this file is not a CBZ/ZIP comic.',
        });
        return;
      }
      let filePath = savePath;
      if (extname(savePath).toLowerCase() !== '.cbz') {
        filePath = `${savePath}.cbz`;
        await rename(savePath, filePath);
      }
      const comic = await this.library.add({
        filePath,
        fileName,
        title: record.title,
        sourceUrl: record.sourceUrl,
        sourceSeriesKey: record.sourceSeriesKey,
      });
      this.update(record, {
        state: 'completed',
        filePath,
        comicId: comic.id,
        receivedBytes: record.totalBytes || record.receivedBytes,
      });
      this.hooks.imported?.(record, comic);
    } catch (error) {
      this.update(record, { state: 'failed', error: (error as Error).message });
    }
  }

  cancel(id: string) {
    this.items.get(id)?.cancel();
  }

  async retry(id: string) {
    const record = this.get(id);
    if (!record || (record.state !== 'failed' && record.state !== 'cancelled'))
      return;
    await mkdir(this.library.libraryDir, { recursive: true });
    this.begin(record);
  }

  async remove(id: string) {
    const record = this.get(id);
    if (!record) return;
    this.cancel(id);
    // Library comics own their files; anything else is a leftover to delete.
    if (record.filePath && !record.comicId)
      await rm(record.filePath, { force: true });
    this.store.data.downloads = this.list().filter(
      (record) => record.id !== id,
    );
    this.store.save();
    this.notify();
    this.hooks.removed?.(record);
  }

  reveal(id: string) {
    const record = this.get(id);
    if (record?.filePath) shell.showItemInFolder(record.filePath);
  }
}
