import type { DownloadJob } from '@yomu/core';
import { libraryRepository } from '@/data/SQLiteLibraryRepository';
import { importCompletedDownload } from '@/services/library/importComic';
import { downloadService } from './AndroidDownloadService';
import { downloadErrorText } from './errorMessages';

export type ReconcileResult = {
  jobs: DownloadJob[];
  libraryChanged: boolean;
};

let reconciliation: Promise<ReconcileResult> | undefined;

async function runReconciliation(): Promise<ReconcileResult> {
  const saved = await libraryRepository.listDownloads();
  const jobs: DownloadJob[] = [];
  let libraryChanged = false;

  for (const job of saved) {
    let updated = job;
    if (job.state === 'queued' || job.state === 'running') {
      try {
        updated = await downloadService.status(job);
      } catch (error) {
        // A failed status query says nothing about the Android transfer, which
        // may still be running. Keep the job active so it is queried again.
        updated = {
          ...job,
          error: downloadErrorText(error, 'Could not read download status.'),
          updatedAt: new Date().toISOString(),
        };
      }
      // The user may have cancelled while the status query was in flight; do
      // not overwrite that newer state with a stale native status.
      const current = (await libraryRepository.listDownloads()).find(
        (saved) => saved.id === job.id,
      );
      if (current?.state === 'cancelled') updated = current;
      else await libraryRepository.saveDownload(updated);
    }

    if (updated.state === 'completed' && updated.readable == null) {
      const before = await libraryRepository.listItems();
      let imported;
      try {
        imported = await importCompletedDownload(updated);
      } catch (error) {
        updated = {
          ...updated,
          readable: false,
          error: error instanceof Error ? error.message : String(error),
          updatedAt: new Date().toISOString(),
        };
      }
      if (imported) {
        updated = {
          ...updated,
          readable: true,
          detectedFormat: imported?.fileFormat,
          error: undefined,
        };
        libraryChanged ||= !before.some(
          (item) =>
            item.sourceId === updated.comicId &&
            item.archiveUri === updated.destinationUri,
        );
      }
      await libraryRepository.saveDownload(updated);
    }
    jobs.push(updated);
  }

  return { jobs, libraryChanged };
}

/**
 * Concurrent callers share one run. Pass `fresh` after a local mutation so the
 * result reflects it instead of a run that read the database earlier.
 */
export function reconcileDownloads(
  options: { fresh?: boolean } = {},
): Promise<ReconcileResult> {
  if (reconciliation && options.fresh) {
    return reconciliation
      .catch(() => undefined)
      .then(() => reconcileDownloads());
  }
  if (!reconciliation) {
    reconciliation = runReconciliation().finally(() => {
      reconciliation = undefined;
    });
  }
  return reconciliation;
}
