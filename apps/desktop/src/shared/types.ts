import type {
  ComicDetails,
  ComicSummary,
  EditionType,
  PageResult,
  SourceSeriesCandidate,
  ThemeMode,
} from '@yomu/core';

export type DesktopComic = {
  id: string;
  title: string;
  seriesName: string;
  issueLabel?: string;
  issueNumber?: number;
  editionType?: EditionType;
  fileName: string;
  filePath: string;
  fileSize: number;
  pageCount: number;
  currentPage: number;
  addedAt: string;
  lastOpenedAt?: string;
  finishedAt?: string;
  /** GetComics post the comic was downloaded from. */
  sourceUrl?: string;
  /** GetComics publication run, e.g. `readcomicsonline:batman-2016`. */
  sourceSeriesKey?: string;
};

export type DownloadState =
  'downloading' | 'completed' | 'failed' | 'cancelled' | 'unsupported';

export type DownloadRecord = {
  id: string;
  title: string;
  url: string;
  sourceUrl?: string;
  sourceSeriesKey?: string;
  state: DownloadState;
  receivedBytes: number;
  totalBytes: number;
  filePath?: string;
  comicId?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
};

/** A comic read page by page from its download link before it is saved. */
export type StreamSession = {
  id: string;
  title: string;
  seriesName: string;
  issueLabel?: string;
  /** GetComics post; identifies the comic across sessions and downloads. */
  sourceUrl: string;
  /** Direct archive link the pages are requested from. */
  url: string;
  coverUrl?: string;
  downloadId?: string;
  /** Set once the full download is in the library. */
  comicId?: string;
  pageCount: number;
  currentPage: number;
  createdAt: string;
  updatedAt: string;
};

export type DownloadInput = {
  title: string;
  url: string;
  sourceUrl?: string;
  sourceSeriesKey?: string;
  coverUrl?: string;
};

export type ReadNowResult =
  { kind: 'comic'; id: string } | { kind: 'stream'; id: string };

/** A GetComics publication run with every issue discovered so far. */
export type SourceRun = SourceSeriesCandidate & { refreshedAt: string };

export type ReaderFit = 'screen' | 'width';
export type LibraryLayout = 'series' | 'issues';

export type Settings = {
  themeMode: ThemeMode;
  readerFit: ReaderFit;
  libraryLayout: LibraryLayout;
};

export type ImportResult = {
  imported: DesktopComic[];
  failed: { name: string; reason: string }[];
};

export type ComicMenuAction = 'read' | 'none';

export type MenuCommand =
  'import' | 'library' | 'search' | 'downloads' | 'toggle-sidebar' | 'find';

export type YomuApi = {
  platform: NodeJS.Platform;
  library: {
    list(): Promise<DesktopComic[]>;
    import(paths?: string[]): Promise<ImportResult>;
    open(id: string): Promise<void>;
    setProgress(id: string, page: number): Promise<void>;
    showMenu(id: string): Promise<ComicMenuAction>;
    onChanged(listener: (comics: DesktopComic[]) => void): () => void;
  };
  source: {
    browse(page: number): Promise<PageResult<ComicSummary>>;
    search(query: string, page: number): Promise<PageResult<ComicSummary>>;
    details(sourceUrl: string): Promise<ComicDetails>;
    /** Last saved copy of a run, without touching the network. */
    run(sourceKey: string): Promise<SourceRun | null>;
    /** Searches GetComics for every issue in a run and saves the result. */
    discoverRun(
      sourceKey: string,
      name: string,
      fresh?: boolean,
    ): Promise<SourceRun | null>;
  };
  streams: {
    list(): Promise<StreamSession[]>;
    open(input: DownloadInput): Promise<ReadNowResult>;
    setProgress(id: string, page: number): Promise<void>;
    onChanged(listener: (streams: StreamSession[]) => void): () => void;
  };
  downloads: {
    list(): Promise<DownloadRecord[]>;
    start(input: DownloadInput): Promise<void>;
    cancel(id: string): Promise<void>;
    retry(id: string): Promise<void>;
    remove(id: string): Promise<void>;
    reveal(id: string): Promise<void>;
    onChanged(listener: (downloads: DownloadRecord[]) => void): () => void;
  };
  settings: {
    get(): Promise<Settings>;
    update(patch: Partial<Settings>): Promise<Settings>;
  };
  openExternal(url: string): Promise<void>;
  pathForFile(file: File): string;
  onMenuCommand(listener: (command: MenuCommand) => void): () => void;
};
