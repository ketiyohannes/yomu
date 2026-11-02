import { randomUUID } from 'node:crypto';
import {
  copyFile,
  mkdir,
  open,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { nativeImage } from 'electron';
import { comicIdentity, titleFromFileName } from '@shared/titles';
import type { DesktopComic, ImportResult } from '@shared/types';
import { closeArchive, inspectArchive, readPage } from './archive';
import type { Store } from './store';

const READABLE = new Set(['.cbz', '.zip']);
const RAR = new Set(['.cbr', '.rar']);
const COVER_WIDTH = 420;

export type ArchiveKind = 'zip' | 'rar' | 'unknown';

export async function sniffArchive(filePath: string): Promise<ArchiveKind> {
  const handle = await open(filePath, 'r');
  try {
    const { buffer } = await handle.read(Buffer.alloc(8), 0, 8, 0);
    if (buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])))
      return 'zip';
    if (buffer.subarray(0, 4).toString('latin1') === 'Rar!') return 'rar';
    return 'unknown';
  } finally {
    await handle.close();
  }
}

export class Library {
  constructor(
    private readonly store: Store,
    readonly libraryDir: string,
    private readonly coverDir: string,
    private readonly notify: () => void,
  ) {}

  list() {
    return this.store.data.comics;
  }

  get(id: string) {
    return this.store.data.comics.find((comic) => comic.id === id);
  }

  async importFiles(paths: string[]): Promise<ImportResult> {
    const result: ImportResult = { imported: [], failed: [] };
    await mkdir(this.libraryDir, { recursive: true });
    for (const source of paths) {
      const name = basename(source);
      const extension = extname(name).toLowerCase();
      if (RAR.has(extension)) {
        result.failed.push({
          name,
          reason: 'CBR/RAR archives are not supported on desktop yet.',
        });
        continue;
      }
      if (!READABLE.has(extension)) {
        result.failed.push({
          name,
          reason: 'Only CBZ and ZIP files can be imported.',
        });
        continue;
      }
      try {
        const { size } = await stat(source);
        if (
          this.list().some(
            (comic) => comic.fileName === name && comic.fileSize === size,
          )
        ) {
          result.failed.push({ name, reason: 'Already in your library.' });
          continue;
        }
        const id = randomUUID();
        const destination = join(this.libraryDir, `${id}${extension}`);
        await copyFile(source, destination);
        try {
          result.imported.push(
            await this.add({
              id,
              filePath: destination,
              fileName: name,
              title: titleFromFileName(name),
            }),
          );
        } catch (error) {
          await rm(destination, { force: true });
          throw error;
        }
      } catch (error) {
        result.failed.push({ name, reason: (error as Error).message });
      }
    }
    return result;
  }

  /** Registers an archive that already lives in the library folder. */
  async add(input: {
    id?: string;
    filePath: string;
    fileName: string;
    title: string;
    sourceUrl?: string;
    sourceSeriesKey?: string;
  }) {
    const [{ pageCount }, { size }] = await Promise.all([
      inspectArchive(input.filePath),
      stat(input.filePath),
    ]);
    const comic: DesktopComic = {
      id: input.id ?? randomUUID(),
      title: input.title,
      ...comicIdentity(input.title),
      fileName: input.fileName,
      filePath: input.filePath,
      fileSize: size,
      pageCount,
      currentPage: 0,
      addedAt: new Date().toISOString(),
      sourceUrl: input.sourceUrl,
      sourceSeriesKey: input.sourceSeriesKey,
    };
    this.store.data.comics.push(comic);
    this.store.save();
    this.notify();
    return comic;
  }

  markOpened(id: string) {
    const comic = this.get(id);
    if (!comic) return;
    comic.lastOpenedAt = new Date().toISOString();
    this.store.save();
    this.notify();
  }

  setProgress(id: string, page: number) {
    const comic = this.get(id);
    if (!comic || !Number.isInteger(page)) return;
    comic.currentPage = Math.max(0, Math.min(comic.pageCount - 1, page));
    comic.lastOpenedAt = new Date().toISOString();
    if (comic.currentPage === comic.pageCount - 1)
      comic.finishedAt ??= comic.lastOpenedAt;
    this.store.save();
    this.notify();
  }

  setFinished(id: string, finished: boolean) {
    const comic = this.get(id);
    if (!comic) return;
    comic.finishedAt = finished ? new Date().toISOString() : undefined;
    comic.currentPage = finished ? comic.pageCount - 1 : 0;
    this.store.save();
    this.notify();
  }

  async remove(id: string) {
    const comic = this.get(id);
    if (!comic) return;
    this.store.data.comics = this.list().filter((item) => item.id !== id);
    for (const download of this.store.data.downloads)
      if (download.comicId === id) {
        download.comicId = undefined;
        download.filePath = undefined;
      }
    this.store.save();
    closeArchive(comic.filePath);
    await Promise.all([
      rm(comic.filePath, { force: true }),
      rm(this.coverPath(id), { force: true }),
    ]);
    this.notify();
  }

  private coverPath(id: string) {
    return join(this.coverDir, `${id}.jpg`);
  }

  /** Returns a small JPEG thumbnail of the first page, cached on disk. */
  async cover(comic: DesktopComic) {
    const cached = this.coverPath(comic.id);
    try {
      return { data: await readFile(cached), mimeType: 'image/jpeg' };
    } catch {
      // Generate below.
    }
    const page = await readPage(comic.filePath, 0);
    const image = nativeImage.createFromBuffer(page.data);
    if (image.isEmpty()) return page;
    const data = image
      .resize({ width: COVER_WIDTH, quality: 'good' })
      .toJPEG(84);
    await mkdir(this.coverDir, { recursive: true });
    await writeFile(cached, data);
    return { data, mimeType: 'image/jpeg' };
  }
}
