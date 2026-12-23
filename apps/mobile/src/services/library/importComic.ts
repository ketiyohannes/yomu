import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Alert } from 'react-native';
import type { ComicDetails, DownloadJob, LibraryItem } from '@yomu/core';
import { parseComicIdentity } from '@yomu/core';
import { makeId } from '@/data/id';
import { libraryRepository } from '@/data/SQLiteLibraryRepository';
import { archiveService } from '@/services/archives/NativeArchiveService';
import { ensureLocalCover } from './coverCache';
import {
  groupImportAssets,
  importTitleFromFileName,
  safeFileName,
} from './importNaming';

export class ArchivePasswordRequiredError extends Error {
  constructor(
    message: string,
    readonly retry: (password: string) => Promise<LibraryItem>,
    /** Deletes the copied import files when the user gives up on the password. */
    readonly discard: () => Promise<void> = async () => {},
  ) {
    super(message);
    this.name = 'ArchivePasswordRequiredError';
  }
}

export type ImportFailure = { name: string; error: unknown };

// Only the native "password protected" reason means a password can help. The
// generic RAR failure also mentions "password" but is raised for missing
// volumes and corrupt archives as well.
const PASSWORD_REQUIRED = /password protected/i;

async function addToLibrary(input: {
  title: string;
  archiveUri: string;
  sourceId?: string;
  sourceUrl?: string;
  coverUrl?: string;
  publishedYear?: number;
  currentPage?: number;
  lastReadAt?: string;
  password?: string;
}) {
  const identity = parseComicIdentity(input.title);
  const inspection = await archiveService.inspect(input.archiveUri, input.password);
  if (!inspection.valid)
    throw new Error(
      inspection.reason ??
        `The downloaded file is ${inspection.format}, but Yomu could not find readable comic pages in it.`,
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
    fileFormat: inspection.format,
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

async function importAssetGroup(
  assets: DocumentPicker.DocumentPickerAsset[],
  details?: ComicDetails,
) {
  const importDirectory = `${FileSystem.documentDirectory}comics/${makeId('import')}/`;
  const discard = () =>
    FileSystem.deleteAsync(importDirectory, { idempotent: true }).catch(
      () => undefined,
    );
  const input = {
    title: details?.title ?? importTitleFromFileName(assets[0].name),
    archiveUri: '',
    sourceId: details?.id,
    sourceUrl: details?.sourceUrl,
    coverUrl: details?.coverUrl,
    publishedYear: details?.year,
  };
  const usedNames = new Set<string>();
  try {
    await FileSystem.makeDirectoryAsync(importDirectory, { intermediates: true });
    for (const [index, asset] of assets.entries()) {
      const originalName =
        safeFileName(asset.name || `part-${index + 1}.archive`) ||
        `part-${index + 1}.archive`;
      let storedName = originalName;
      if (usedNames.has(storedName)) {
        storedName = `${index}-${storedName}`;
      }
      usedNames.add(storedName);
      const destination = `${importDirectory}${storedName}`;
      await FileSystem.copyAsync({ from: asset.uri, to: destination });
      if (!input.archiveUri) input.archiveUri = destination;
    }
    return await addToLibrary(input);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (input.archiveUri && PASSWORD_REQUIRED.test(message)) {
      throw new ArchivePasswordRequiredError(
        message || 'This archive is password protected.',
        (password) => addToLibrary({ ...input, password }),
        discard,
      );
    }
    await discard();
    throw error;
  }
}

/**
 * Imports every picked file. Volumes of one multipart RAR set become a single
 * comic and every other file is imported on its own. A failing file does not
 * stop the remaining imports. `details` describes one source issue, so it is
 * only applied when the pick resolves to a single comic.
 */
export async function pickAndImportComics(details?: ComicDetails) {
  const selection = await DocumentPicker.getDocumentAsync({
    type: [
      'application/zip',
      'application/vnd.comicbook+zip',
      'application/vnd.rar',
      'application/x-rar-compressed',
      'application/x-7z-compressed',
      'application/epub+zip',
      'application/pdf',
      'image/*',
      'application/octet-stream',
    ],
    copyToCacheDirectory: false,
    // Selecting every volume in Files lets the native RAR reader resolve a
    // multipart set from the shared directory (for example .part1.rar,
    // .part2.rar, and so on).
    multiple: true,
  });
  if (selection.canceled || !selection.assets.length) return null;
  const groups = groupImportAssets(selection.assets);
  const items: LibraryItem[] = [];
  const failures: ImportFailure[] = [];
  for (const group of groups) {
    try {
      items.push(
        await importAssetGroup(group, groups.length === 1 ? details : undefined),
      );
    } catch (error) {
      failures.push({ name: group[0].name, error });
    }
  }
  return { items, failures };
}

/**
 * Single-result wrapper kept for existing callers. Returns the first imported
 * comic, rethrows the failure when nothing was imported (preserving the
 * password-prompt flow), and reports any other failures in an alert.
 */
export async function pickAndImportComic(details?: ComicDetails) {
  const result = await pickAndImportComics(details);
  if (!result) return null;
  const [first] = result.items;
  const thrown = first ? undefined : result.failures[0];
  const reported = result.failures.filter((failure) => failure !== thrown);
  for (const failure of reported) {
    // Only one password prompt can be shown, so drop the other protected copies.
    if (failure.error instanceof ArchivePasswordRequiredError)
      await failure.error.discard();
  }
  if (reported.length) {
    Alert.alert(
      'Some files were not imported',
      reported
        .map(({ name, error }) =>
          error instanceof ArchivePasswordRequiredError
            ? `${name}: password protected. Import it on its own to enter the password.`
            : `${name}: ${error instanceof Error ? error.message : String(error)}`,
        )
        .join('\n'),
    );
  }
  if (thrown) throw thrown.error;
  return first;
}

export async function pickAndImportImageFolder(details?: ComicDetails) {
  const selection = await DocumentPicker.getDocumentAsync({
    type: 'image/*',
    copyToCacheDirectory: false,
    multiple: true,
  });
  if (selection.canceled || !selection.assets.length) return null;
  const directory = `${FileSystem.documentDirectory}comics/${makeId('folder')}/`;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  try {
    for (const [index, asset] of selection.assets.entries()) {
      const name = `${String(index).padStart(5, '0')}-${safeFileName(asset.name || `page-${index}.jpg`)}`;
      await FileSystem.copyAsync({
        from: asset.uri,
        to: `${directory}${name}`,
      });
    }
    return await addToLibrary({
      title: details?.title ?? 'Imported image folder',
      archiveUri: directory,
      sourceId: details?.id,
      sourceUrl: details?.sourceUrl,
      coverUrl: details?.coverUrl,
      publishedYear: details?.year,
    });
  } catch (error) {
    await FileSystem.deleteAsync(directory, { idempotent: true });
    throw error;
  }
}

export async function importCompletedDownload(job: DownloadJob, password?: string) {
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
    password,
  });
}
