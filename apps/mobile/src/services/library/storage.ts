import * as FileSystem from 'expo-file-system/legacy';
import type { LibraryItem } from '@yomu/core';
import { libraryRepository } from '@/data/SQLiteLibraryRepository';
import { archiveService } from '@/services/archives/NativeArchiveService';
import { deleteLocalCover } from './coverCache';

async function directorySize(uri: string): Promise<number> {
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) return 0;
  if (!info.isDirectory)
    return 'size' in info && typeof info.size === 'number' ? info.size : 0;
  const names = await FileSystem.readDirectoryAsync(uri);
  const sizes = await Promise.all(
    names.map((name) => directorySize(`${uri.replace(/\/$/, '')}/${name}`)),
  );
  return sizes.reduce((sum, size) => sum + size, 0);
}

export async function getStorageUsage() {
  const items = await libraryRepository.listItems();
  const archiveUris = [...new Set(items.map((item) => item.archiveUri))];
  const archiveSizes = await Promise.all(
    archiveUris.map(async (uri) => {
      const info = await FileSystem.getInfoAsync(uri);
      return info.exists && 'size' in info && typeof info.size === 'number'
        ? info.size
        : 0;
    }),
  );
  return {
    archiveBytes: archiveSizes.reduce((sum, size) => sum + size, 0),
    cacheBytes:
      (await directorySize(`${FileSystem.cacheDirectory}yomu-pages`)) +
      (await directorySize(`${FileSystem.cacheDirectory}yomu-streams`)),
  };
}

// Picked archives are copied into their own `comics/import_*/` folder, which
// also holds any extra multipart volumes, so the whole folder is removed.
function importDirectoryFor(archiveUri: string) {
  const root = `${FileSystem.documentDirectory}comics/`;
  if (!archiveUri.startsWith(root)) return undefined;
  const match = archiveUri.slice(root.length).match(/^(import_[^/]+\/)[^/]+$/);
  return match ? `${root}${match[1]}` : undefined;
}

export async function deleteLibraryItem(item: LibraryItem) {
  await archiveService.clear(item.id);
  await FileSystem.deleteAsync(
    importDirectoryFor(item.archiveUri) ?? item.archiveUri,
    { idempotent: true },
  );
  await deleteLocalCover(item);
  await libraryRepository.deleteItem(item.id);
}
