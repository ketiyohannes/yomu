import Storage from 'expo-sqlite/kv-store';
import { create } from 'zustand';

export type ThemeMode = 'system' | 'light' | 'dark';

type AppState = {
  hydrated: boolean;
  themeMode: ThemeMode;
  wifiOnly: boolean;
  libraryRevision: number;
  hydrate: () => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setWifiOnly: (value: boolean) => Promise<void>;
  refreshLibrary: () => void;
};

export const useAppStore = create<AppState>((set, get) => ({
  hydrated: false,
  themeMode: 'system',
  wifiOnly: false,
  libraryRevision: 0,
  hydrate: async () => {
    if (get().hydrated) return;
    const [themeMode, wifiOnly] = await Promise.all([
      Storage.getItemAsync('themeMode'),
      Storage.getItemAsync('wifiOnly'),
    ]);
    set({
      hydrated: true,
      themeMode:
        themeMode === 'light' || themeMode === 'dark' ? themeMode : 'system',
      wifiOnly: wifiOnly === 'true',
    });
  },
  setThemeMode: async (themeMode) => {
    set({ themeMode });
    await Storage.setItemAsync('themeMode', themeMode);
  },
  setWifiOnly: async (wifiOnly) => {
    set({ wifiOnly });
    await Storage.setItemAsync('wifiOnly', String(wifiOnly));
  },
  refreshLibrary: () => set({ libraryRevision: get().libraryRevision + 1 }),
}));
