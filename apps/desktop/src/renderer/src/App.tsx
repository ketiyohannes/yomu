import { useCallback, useEffect, useRef, useState } from 'react';
import type { ThemeMode } from '@yomu/core/theme';
import type {
  DesktopComic,
  DownloadInput,
  DownloadRecord,
  ImportResult,
  Settings,
  StreamSession,
} from '@shared/types';
import { Icon } from './components/Icon';
import { Sidebar, type View } from './components/Sidebar';
import { pageUrl, streamPageUrl } from './format';
import { useTheme } from './theme';
import { DownloadsView } from './views/DownloadsView';
import { LibraryView } from './views/LibraryView';
import { ReaderView, type Readable } from './views/ReaderView';
import { SearchView } from './views/SearchView';

const api = window.yomu;
const titles: Record<View, string> = {
  library: 'Library',
  search: 'Search GetComics',
  downloads: 'Downloads',
};

function importSummary({ imported, failed }: ImportResult) {
  const added = imported.length
    ? `Added ${imported.length} ${imported.length === 1 ? 'comic' : 'comics'}.`
    : '';
  if (!failed.length) return added;
  const first = `${failed[0].name}: ${failed[0].reason}`;
  return [
    added,
    failed.length === 1
      ? first
      : `${first} (+${failed.length - 1} more skipped)`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function App() {
  const [settings, setSettings] = useState<Settings>({
    themeMode: 'system',
    readerFit: 'screen',
    libraryLayout: 'series',
  });
  const [comics, setComics] = useState<DesktopComic[]>([]);
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const [streams, setStreams] = useState<StreamSession[]>([]);
  const [view, setView] = useState<View>('library');
  const [searchOpened, setSearchOpened] = useState(false);
  const [reading, setReading] = useState<{
    kind: 'comic' | 'stream';
    id: string;
  }>();
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [toast, setToast] = useState<string>();
  const [dropping, setDropping] = useState(false);
  const searchBox = useRef<HTMLInputElement>(null);
  useTheme(settings.themeMode);

  useEffect(() => {
    void api.settings.get().then(setSettings);
    void api.library.list().then(setComics);
    void api.downloads.list().then(setDownloads);
    void api.streams.list().then(setStreams);
    const unsubscribe = [
      api.library.onChanged(setComics),
      api.downloads.onChanged(setDownloads),
      api.streams.onChanged(setStreams),
    ];
    return () => unsubscribe.forEach((stop) => stop());
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(undefined), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    setSettings((current) => ({ ...current, ...patch }));
    setSettings(await api.settings.update(patch));
  }, []);

  const importComics = useCallback(async (paths?: string[]) => {
    const result = await api.library.import(paths);
    const summary = importSummary(result);
    if (summary) setToast(summary);
    if (result.imported.length) setView('library');
  }, []);

  const openComic = useCallback((id: string) => {
    void api.library.open(id);
    setReading({ kind: 'comic', id });
  }, []);

  const openStream = useCallback(
    (id: string) => setReading({ kind: 'stream', id }),
    [],
  );

  const download = useCallback((input: DownloadInput) => {
    void api.downloads
      .start(input)
      .then(() => setToast(`Downloading ${input.title}.`))
      .catch((error: Error) => setToast(error.message));
  }, []);

  // Errors reach the inspector, which shows them next to the button.
  const readNow = useCallback(
    async (input: DownloadInput) => {
      const result = await api.streams.open(input);
      if (result.kind === 'comic') openComic(result.id);
      else {
        openStream(result.id);
        setToast(`Reading while ${input.title} downloads.`);
      }
    },
    [openComic, openStream],
  );

  const navigate = useCallback((next: View) => {
    setReading(undefined);
    setView(next);
  }, []);

  useEffect(
    () =>
      api.onMenuCommand((command) => {
        if (command === 'import') void importComics();
        else if (command === 'toggle-sidebar')
          setSidebarVisible((visible) => !visible);
        else if (command === 'find') {
          setReading(undefined);
          if (view === 'downloads') setView('library');
          requestAnimationFrame(() => searchBox.current?.select());
        } else navigate(command);
      }),
    [importComics, navigate, view],
  );

  // Accept comic files dropped anywhere on the window.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (event: DragEvent) =>
      event.dataTransfer?.types.includes('Files');
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth += 1;
      setDropping(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDropping(false);
    };
    const over = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      event.preventDefault();
      depth = 0;
      setDropping(false);
      const paths = [...(event.dataTransfer?.files ?? [])].map((file) =>
        api.pathForFile(file),
      );
      if (paths.length) void importComics(paths);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [importComics]);

  useEffect(() => {
    if (view === 'search') setSearchOpened(true);
  }, [view]);

  const book = readable(reading, comics, streams);
  const showSidebar = sidebarVisible && !book;

  return (
    <div className={`workspace ${showSidebar ? '' : 'sidebar-hidden'}`}>
      {showSidebar ? (
        <Sidebar
          view={view}
          comics={comics}
          downloads={downloads}
          themeMode={settings.themeMode}
          onNavigate={navigate}
          onOpen={openComic}
          onHide={() => setSidebarVisible(false)}
          onThemeMode={(themeMode: ThemeMode) =>
            void updateSettings({ themeMode })
          }
        />
      ) : null}
      <div className="main-column">
        {book ? (
          <ReaderView
            key={book.id}
            book={book}
            fit={settings.readerFit}
            onFit={(readerFit) => void updateSettings({ readerFit })}
            onProgress={(page) =>
              void (book.streaming
                ? api.streams.setProgress(book.id, page)
                : api.library.setProgress(book.id, page))
            }
            onClose={() => setReading(undefined)}
          />
        ) : (
          <>
            <header className="toolbar drag">
              {!sidebarVisible ? (
                <button
                  className="icon-button"
                  onClick={() => setSidebarVisible(true)}
                  aria-label="Show sidebar"
                  title="Show sidebar (⌘B)"
                >
                  <Icon name="sidebar" />
                </button>
              ) : null}
              <strong className="toolbar-title">{titles[view]}</strong>
              {view !== 'downloads' ? (
                <form
                  className="search-box"
                  role="search"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (view === 'search') setSearchQuery(searchInput.trim());
                  }}
                >
                  <input
                    ref={searchBox}
                    type="search"
                    value={view === 'library' ? libraryQuery : searchInput}
                    onChange={(event) =>
                      view === 'library'
                        ? setLibraryQuery(event.target.value)
                        : setSearchInput(event.target.value)
                    }
                    placeholder={
                      view === 'library' ? 'Filter library' : 'Search GetComics'
                    }
                    aria-label={
                      view === 'library' ? 'Filter library' : 'Search GetComics'
                    }
                  />
                  <Icon name="search" size={14} />
                </form>
              ) : null}
            </header>
            <main className={`content view-${view}`}>
              {view === 'library' ? (
                <LibraryView
                  comics={comics}
                  streams={streams}
                  downloads={downloads}
                  query={libraryQuery}
                  layout={settings.libraryLayout}
                  onLayout={(libraryLayout) =>
                    void updateSettings({ libraryLayout })
                  }
                  onOpen={openComic}
                  onOpenStream={openStream}
                  onOpenComic={openComic}
                  onDownload={download}
                  onReadNow={readNow}
                  onImport={() => void importComics()}
                  onMenu={(id) =>
                    void api.library
                      .showMenu(id)
                      .then((action) => action === 'read' && openComic(id))
                  }
                />
              ) : null}
              {/* Search stays mounted once opened so results survive switching views. */}
              {searchOpened ? (
                <div className="view-host" hidden={view !== 'search'}>
                  <SearchView
                    query={searchQuery}
                    comics={comics}
                    downloads={downloads}
                    onDownload={download}
                    onReadNow={readNow}
                    onOpenComic={openComic}
                  />
                </div>
              ) : null}
              {view === 'downloads' ? (
                <DownloadsView
                  downloads={downloads}
                  streams={streams}
                  onRead={openComic}
                  onReadStream={openStream}
                />
              ) : null}
            </main>
            <footer className="statusbar">
              <span>
                {comics.length} {comics.length === 1 ? 'comic' : 'comics'}
              </span>
              <span>Saved on this device</span>
            </footer>
          </>
        )}
      </div>
      {dropping ? (
        <div className="drop-overlay">Drop CBZ files to import</div>
      ) : null}
      {toast ? (
        <div className="toast" role="status">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Resolves what the reader shows. A stream whose download has reached the
 * library switches to the local copy, which carries the stream's position.
 */
function readable(
  reading: { kind: 'comic' | 'stream'; id: string } | undefined,
  comics: DesktopComic[],
  streams: StreamSession[],
): Readable | undefined {
  if (!reading) return undefined;
  const stream =
    reading.kind === 'stream'
      ? streams.find((item) => item.id === reading.id)
      : undefined;
  const comicId = reading.kind === 'comic' ? reading.id : stream?.comicId;
  const comic = comicId
    ? comics.find((item) => item.id === comicId)
    : undefined;
  if (comic)
    return {
      id: comic.id,
      seriesName: comic.seriesName,
      issueLabel: comic.issueLabel,
      pageCount: comic.pageCount,
      currentPage: comic.currentPage,
      pageUrl: (index) => pageUrl(comic, index),
    };
  if (!stream) return undefined;
  return {
    id: stream.id,
    seriesName: stream.seriesName,
    issueLabel: stream.issueLabel,
    pageCount: stream.pageCount,
    currentPage: stream.currentPage,
    pageUrl: (index) => streamPageUrl(stream.id, index),
    streaming: true,
  };
}
