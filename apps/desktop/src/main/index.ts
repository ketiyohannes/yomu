import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  session,
  shell,
  type MenuItemConstructorOptions,
} from 'electron';
import { darkColors, lightColors } from '@yomu/core/theme';
import { GetComicsSource } from '@yomu/core';
import type {
  ComicMenuAction,
  DownloadInput,
  MenuCommand,
  Settings,
  SourceRun,
} from '@shared/types';
import { closeAllArchives } from './archive';
import { Downloads } from './downloads';
import { Library } from './library';
import { handlePages, registerSchemePrivileges } from './protocol';
import { Store } from './store';
import { Streams } from './streams';

registerSchemePrivileges();

const isMac = process.platform === 'darwin';
let window: BrowserWindow | undefined;

function send(channel: string, payload: unknown) {
  window?.webContents.send(channel, payload);
}

function isWebUrl(value: string) {
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

function backgroundColor() {
  return (nativeTheme.shouldUseDarkColors ? darkColors : lightColors)
    .background;
}

function createWindow() {
  window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 760,
    minHeight: 540,
    show: false,
    title: 'Yomu',
    backgroundColor: backgroundColor(),
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 18, y: 20 } : undefined,
    autoHideMenuBar: !isMac,
    icon: isMac ? undefined : join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  window.once('ready-to-show', () => window?.show());
  window.on('closed', () => (window = undefined));
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window?.webContents.getURL()) {
      event.preventDefault();
      if (isWebUrl(url)) void shell.openExternal(url);
    }
  });

  if (process.env.ELECTRON_RENDERER_URL)
    void window.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void window.loadFile(join(__dirname, '../renderer/index.html'));
}

function buildMenu() {
  const command = (id: MenuCommand) => () => send('menu:command', id);
  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Import Comics…',
          accelerator: 'CmdOrCtrl+O',
          click: command('import'),
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        {
          label: 'Library',
          accelerator: 'CmdOrCtrl+1',
          click: command('library'),
        },
        {
          label: 'Search GetComics',
          accelerator: 'CmdOrCtrl+2',
          click: command('search'),
        },
        {
          label: 'Downloads',
          accelerator: 'CmdOrCtrl+3',
          click: command('downloads'),
        },
        { type: 'separator' },
        { label: 'Find', accelerator: 'CmdOrCtrl+F', click: command('find') },
        {
          label: 'Toggle Sidebar',
          accelerator: 'CmdOrCtrl+B',
          click: command('toggle-sidebar'),
        },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged
          ? []
          : [{ role: 'reload' as const }, { role: 'toggleDevTools' as const }]),
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

void app.whenReady().then(() => {
  // Packaged builds get the icon from the bundle; dev runs show Electron's.
  if (isMac && !app.isPackaged)
    app.dock?.setIcon(join(__dirname, '../../build/icon-mac.png'));
  const userData = app.getPath('userData');
  const store = new Store(join(userData, 'library.json'));
  nativeTheme.themeSource = store.data.settings.themeMode;

  const library = new Library(
    store,
    join(userData, 'Library'),
    join(userData, 'Covers'),
    () => send('library:changed', library.list()),
  );
  const downloads = new Downloads(store, library, session.defaultSession, () =>
    send('downloads:changed', downloads.list()),
  );
  const streams = new Streams(
    store,
    join(app.getPath('temp'), 'Yomu Streams'),
    session.defaultSession,
    library,
    downloads,
    () => send('streams:changed', streams.list()),
  );
  downloads.hooks = {
    imported: (record, comic) => streams.attachComic(record.id, comic),
    removed: (record) => void streams.forgetDownload(record.id),
  };
  void streams.prune();
  const source = new GetComicsSource();
  handlePages(library, streams);

  ipcMain.handle('library:list', () => library.list());
  ipcMain.handle('library:import', async (_event, paths?: string[]) => {
    let files = paths?.filter((path) => typeof path === 'string' && path) ?? [];
    if (!paths) {
      const picked = await dialog.showOpenDialog(window!, {
        title: 'Import comics',
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: 'Comic archives', extensions: ['cbz', 'zip', 'cbr', 'rar'] },
        ],
      });
      files = picked.canceled ? [] : picked.filePaths;
    }
    return library.importFiles(files);
  });
  ipcMain.handle('library:open', (_event, id: string) =>
    library.markOpened(id),
  );
  ipcMain.handle('library:progress', (_event, id: string, page: number) =>
    library.setProgress(id, page),
  );
  ipcMain.handle('library:menu', (event, id: string) => {
    const comic = library.get(id);
    if (!comic) return 'none';
    return new Promise<ComicMenuAction>((resolve) => {
      let action: ComicMenuAction = 'none';
      const finished = Boolean(comic.finishedAt);
      Menu.buildFromTemplate([
        { label: 'Read', click: () => (action = 'read') },
        {
          label: finished ? 'Mark as Unread' : 'Mark as Read',
          click: () => library.setFinished(id, !finished),
        },
        {
          label: isMac ? 'Show in Finder' : 'Show in Folder',
          click: () => shell.showItemInFolder(comic.filePath),
        },
        ...(comic.sourceUrl
          ? [
              {
                label: 'Open on GetComics',
                click: () => void shell.openExternal(comic.sourceUrl!),
              },
            ]
          : []),
        { type: 'separator' },
        {
          label: 'Remove from Library…',
          click: async () => {
            const { response } = await dialog.showMessageBox(window!, {
              type: 'warning',
              buttons: ['Remove', 'Cancel'],
              defaultId: 1,
              cancelId: 1,
              message: `Remove “${comic.title}”?`,
              detail:
                'The comic file and reading progress are deleted from this device.',
            });
            if (response === 0) await library.remove(id);
          },
        },
      ]).popup({
        window: BrowserWindow.fromWebContents(event.sender) ?? undefined,
        callback: () => resolve(action),
      });
    });
  });

  ipcMain.handle('source:browse', (_event, page: number) =>
    source.browse(page),
  );
  ipcMain.handle('source:search', (_event, query: string, page: number) =>
    source.search(query, page),
  );
  ipcMain.handle('source:details', (_event, url: string) => {
    if (!isWebUrl(url)) throw new Error('Invalid comic link.');
    return source.getDetails(url);
  });
  ipcMain.handle(
    'source:run',
    (_event, sourceKey: string) => store.data.runs[sourceKey] ?? null,
  );
  ipcMain.handle(
    'source:discover-run',
    async (_event, sourceKey: string, name: string, fresh?: boolean) => {
      if (typeof sourceKey !== 'string' || typeof name !== 'string')
        throw new Error('Invalid run.');
      const found = await source.discoverSeries(sourceKey, name, {
        fresh: Boolean(fresh),
      });
      if (!found) return store.data.runs[sourceKey] ?? null;
      const run: SourceRun = {
        ...found,
        refreshedAt: new Date().toISOString(),
      };
      store.data.runs[sourceKey] = run;
      store.save();
      return run;
    },
  );

  ipcMain.handle('streams:list', () => streams.list());
  ipcMain.handle('streams:open', (_event, input: DownloadInput) =>
    streams.open(input),
  );
  ipcMain.handle('streams:progress', (_event, id: string, page: number) =>
    streams.setProgress(id, page),
  );

  ipcMain.handle('downloads:list', () => downloads.list());
  ipcMain.handle('downloads:start', async (_event, input: DownloadInput) => {
    await downloads.start(input);
  });
  ipcMain.handle('downloads:cancel', (_event, id: string) =>
    downloads.cancel(id),
  );
  ipcMain.handle('downloads:retry', (_event, id: string) =>
    downloads.retry(id),
  );
  ipcMain.handle('downloads:remove', (_event, id: string) =>
    downloads.remove(id),
  );
  ipcMain.handle('downloads:reveal', (_event, id: string) =>
    downloads.reveal(id),
  );

  ipcMain.handle('settings:get', () => store.data.settings);
  ipcMain.handle('settings:update', (_event, patch: Partial<Settings>) => {
    const next = { ...store.data.settings };
    if (
      patch.themeMode &&
      ['system', 'light', 'dark'].includes(patch.themeMode)
    )
      next.themeMode = patch.themeMode;
    if (patch.readerFit && ['screen', 'width'].includes(patch.readerFit))
      next.readerFit = patch.readerFit;
    if (
      patch.libraryLayout &&
      ['series', 'issues'].includes(patch.libraryLayout)
    )
      next.libraryLayout = patch.libraryLayout;
    store.data.settings = next;
    store.save();
    nativeTheme.themeSource = next.themeMode;
    return next;
  });
  ipcMain.handle('shell:open-external', (_event, url: string) => {
    if (isWebUrl(url)) return shell.openExternal(url);
  });

  nativeTheme.on('updated', () =>
    window?.setBackgroundColor(backgroundColor()),
  );
  app.on('before-quit', () => {
    store.flush();
    closeAllArchives();
  });

  buildMenu();
  createWindow();
  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (!isMac) app.quit();
});
