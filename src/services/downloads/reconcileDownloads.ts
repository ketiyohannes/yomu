import type { DownloadJob } from '@/domain/models';
import { libraryRepository } from '@/data/SQLiteLibraryRepository';
import { importCompletedDownload } from '@/services/library/importComic';
import { downloadService } from './AndroidDownloadService';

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
        updated = {
          ...job,
          state: 'failed',
          error:
            error instanceof Error
              ? error.message
              : 'Could not read download status.',
          updatedAt: new Date().toISOString(),
        };
      }
      await libraryRepository.saveDownload(updated);
    }

    if (updated.state === 'completed') {
      try {
        const before = await libraryRepository.listItems();
        await importCompletedDownload(updated);
        libraryChanged ||= !before.some(
          (item) =>
            item.sourceId === updated.comicId &&
            item.archiveUri === updated.destinationUri,
        );
      } catch (error) {
        updated = {
          ...updated,
          state: 'failed',
          error:
            error instanceof Error
              ? error.message
              : 'Downloaded file is not a valid archive.',
          updatedAt: new Date().toISOString(),
        };
        await libraryRepository.saveDownload(updated);
      }
    }
    jobs.push(updated);
  }

  return { jobs, libraryChanged };
}

export function reconcileDownloads() {
  if (!reconciliation) {
    reconciliation = runReconciliation().finally(() => {
      reconciliation = undefined;
    });
  }
  return reconciliation;
}
