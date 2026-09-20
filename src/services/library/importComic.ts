import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import type { ComicDetails, DownloadJob, LibraryItem } from '@/domain/models';
import { parseComicIdentity } from '@/domain/grouping';
import { makeId } from '@/data/id';
import { libraryRepository } from '@/data/SQLiteLibraryRepository';
import { archiveService } from '@/services/archives/NativeArchiveService';
import { ensureLocalCover } from './coverCache';

function safeFileName(value: string) {
  return value
    .replace(/[^a-z0-9._-]+/gi, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 140);
}

async function addToLibrary(input: {
  title: string;
  archiveUri: string;
  sourceId?: string;
  sourceUrl?: string;
  coverUrl?: string;
  publishedYear?: number;
  currentPage?: number;
  lastReadAt?: string;
}) {
  const identity = parseComicIdentity(input.title);
  const inspection = await archiveService.inspect(input.archiveUri);
  if (!inspection.valid)
    throw new Error(
      'This file is not a readable CBZ or CBR archive. Use a Yomu development build to inspect archives.',
    );
  const id = makeId('comic');
  const item: LibraryItem = {
    id,
    sourceId: input.sourceId,
    sourceUrl: input.sourceUrl,
    originalTitle: input.title,
    displayTitle: input.title,
    coverUrl: input.coverUrl,
    archiveUri: input.archiveUri,
    issueLabel: identity.issueLabel,
    issueNumber: identity.issueNumber,
    editionType: identity.editionType,
    publishedYear: input.publishedYear ?? identity.publishedYear,
    pageCount: inspection.pageCount,
    currentPage: Math.max(
      0,
      Math.min(input.currentPage ?? 0, Math.max(0, inspection.pageCount - 1)),
    ),
    status:
      input.currentPage && input.currentPage > 0
        ? input.currentPage >= inspection.pageCount - 1
          ? 'completed'
          : 'reading'
        : 'unread',
    addedAt: new Date().toISOString(),
    lastReadAt: input.lastReadAt,
  };
  await libraryRepository.importItem(item);
  void ensureLocalCover(item);
  return item;
}

export async function pickAndImportComic(details?: ComicDetails) {
  const selection = await DocumentPicker.getDocumentAsync({
    type: [
      'application/zip',
      'application/vnd.comicbook+zip',
      'application/vnd.rar',
      'application/x-rar-compressed',
      'application/octet-stream',
    ],
    copyToCacheDirectory: false,
    multiple: false,
  });
  if (selection.canceled) return null;
  const asset = selection.assets[0];
  const directory = `${FileSystem.documentDirectory}comics/`;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  const extension = asset.name.includes('.')
    ? asset.name.slice(asset.name.lastIndexOf('.'))
    : '.cbz';
  const destination = `${directory}${makeId('import')}-${safeFileName(details?.title ?? asset.name.replace(/\.[^.]+$/, ''))}${extension}`;
  await FileSystem.copyAsync({ from: asset.uri, to: destination });
  try {
    return await addToLibrary({
      title: details?.title ?? asset.name.replace(/\.[^.]+$/, ''),
      archiveUri: destination,
      sourceId: details?.id,
      sourceUrl: details?.sourceUrl,
      coverUrl: details?.coverUrl,
      publishedYear: details?.year,
    });
  } catch (error) {
    await FileSystem.deleteAsync(destination, { idempotent: true });
    throw error;
  }
}

export async function importCompletedDownload(job: DownloadJob) {
  const existing = (await libraryRepository.listItems()).find(
    (item) =>
      item.sourceId === job.comicId && item.archiveUri === job.destinationUri,
  );
  if (existing) return existing;
  const recentSession = await libraryRepository.getStreamingSessionForComic(
    job.comicId,
  );
  const streaming =
    recentSession?.downloadJobId === job.id ? recentSession : undefined;
  return addToLibrary({
    title: job.title,
    archiveUri: job.destinationUri,
    sourceId: job.comicId,
    sourceUrl: job.sourcePageUrl,
    coverUrl: job.coverUrl,
    currentPage: streaming?.currentPage,
    lastReadAt: streaming?.updatedAt,
  });
}
