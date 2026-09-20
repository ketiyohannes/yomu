import * as FileSystem from 'expo-file-system/legacy';
import type { ArchiveService } from '@/services/contracts';
import { YomuNative } from '@/services/native';

export class NativeArchiveService implements ArchiveService {
  async inspect(archiveUri: string) {
    if (!YomuNative) {
      const extension = archiveUri
        .split('?')[0]
        .split('.')
        .pop()
        ?.toLowerCase();
      return {
        pageCount: 0,
        format: extension === 'cbr' ? ('cbr' as const) : ('cbz' as const),
        valid: false,
      };
    }
    return YomuNative.inspectArchive(archiveUri);
  }

  async prepare(archiveUri: string, itemId: string) {
    if (!YomuNative)
      throw new Error('Archive reading requires the Yomu development build.');
    return YomuNative.prepareArchive(archiveUri, itemId);
  }

  async clear(itemId: string) {
    if (YomuNative) {
      await YomuNative.clearArchiveCache(itemId);
      return;
    }
    const directory = `${FileSystem.cacheDirectory}yomu-pages/${itemId}`;
    const info = await FileSystem.getInfoAsync(directory);
    if (info.exists)
      await FileSystem.deleteAsync(directory, { idempotent: true });
  }
}

export const archiveService = new NativeArchiveService();
