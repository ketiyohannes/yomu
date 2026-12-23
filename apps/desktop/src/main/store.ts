import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type {
  DesktopComic,
  DownloadRecord,
  Settings,
  SourceRun,
  StreamSession,
} from '@shared/types';

export type StoreData = {
  version: 1;
  comics: DesktopComic[];
  downloads: DownloadRecord[];
  streams: StreamSession[];
  /** Discovered GetComics runs keyed by source series key. */
  runs: Record<string, SourceRun>;
  settings: Settings;
};

const defaults = (): StoreData => ({
  version: 1,
  comics: [],
  downloads: [],
  streams: [],
  runs: {},
  settings: {
    themeMode: 'system',
    readerFit: 'screen',
    libraryLayout: 'series',
  },
});

/**
 * Small JSON document store. Writes are debounced and atomic (temp file then
 * rename) so a crash mid-write never leaves a truncated library file.
 */
export class Store {
  data: StoreData;
  private timer?: NodeJS.Timeout;

  constructor(private readonly filePath: string) {
    this.data = this.read();
  }

  private read(): StoreData {
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8'));
      const base = defaults();
      return {
        version: 1,
        comics: Array.isArray(parsed.comics) ? parsed.comics : [],
        downloads: Array.isArray(parsed.downloads) ? parsed.downloads : [],
        streams: Array.isArray(parsed.streams) ? parsed.streams : [],
        runs:
          parsed.runs &&
          typeof parsed.runs === 'object' &&
          !Array.isArray(parsed.runs)
            ? parsed.runs
            : {},
        settings: { ...base.settings, ...parsed.settings },
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        // Keep the unreadable file so the next save cannot destroy it.
        const backup = `${this.filePath}.corrupt-${Date.now()}`;
        console.error(
          `Could not read the Yomu library; moved to ${backup}.`,
          error,
        );
        try {
          renameSync(this.filePath, backup);
        } catch {
          // Nothing to preserve.
        }
      }
      return defaults();
    }
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 250);
  }

  flush() {
    clearTimeout(this.timer);
    this.timer = undefined;
    mkdirSync(dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.tmp`;
    writeFileSync(temporary, JSON.stringify(this.data, null, 2));
    renameSync(temporary, this.filePath);
  }
}
