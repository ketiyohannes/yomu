import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { YomuApi } from '@shared/types';

function subscribe<T>(channel: string, listener: (payload: T) => void) {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) =>
    listener(payload);
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

const api: YomuApi = {
  platform: process.platform,
  library: {
    list: () => ipcRenderer.invoke('library:list'),
    import: (paths) => ipcRenderer.invoke('library:import', paths),
    open: (id) => ipcRenderer.invoke('library:open', id),
    setProgress: (id, page) => ipcRenderer.invoke('library:progress', id, page),
    showMenu: (id) => ipcRenderer.invoke('library:menu', id),
    onChanged: (listener) => subscribe('library:changed', listener),
  },
  source: {
    browse: (page) => ipcRenderer.invoke('source:browse', page),
    search: (query, page) => ipcRenderer.invoke('source:search', query, page),
    details: (url) => ipcRenderer.invoke('source:details', url),
    run: (sourceKey) => ipcRenderer.invoke('source:run', sourceKey),
    discoverRun: (sourceKey, name, fresh) =>
      ipcRenderer.invoke('source:discover-run', sourceKey, name, fresh),
  },
  streams: {
    list: () => ipcRenderer.invoke('streams:list'),
    open: (input) => ipcRenderer.invoke('streams:open', input),
    setProgress: (id, page) => ipcRenderer.invoke('streams:progress', id, page),
    onChanged: (listener) => subscribe('streams:changed', listener),
  },
  downloads: {
    list: () => ipcRenderer.invoke('downloads:list'),
    start: (input) => ipcRenderer.invoke('downloads:start', input),
    cancel: (id) => ipcRenderer.invoke('downloads:cancel', id),
    retry: (id) => ipcRenderer.invoke('downloads:retry', id),
    remove: (id) => ipcRenderer.invoke('downloads:remove', id),
    reveal: (id) => ipcRenderer.invoke('downloads:reveal', id),
    onChanged: (listener) => subscribe('downloads:changed', listener),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (patch) => ipcRenderer.invoke('settings:update', patch),
  },
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  pathForFile: (file) => webUtils.getPathForFile(file),
  onMenuCommand: (listener) => subscribe('menu:command', listener),
};

contextBridge.exposeInMainWorld('yomu', api);
