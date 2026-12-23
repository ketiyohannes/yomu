import type { DownloadRecord, StreamSession } from '@shared/types';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { SegmentedProgress } from '../components/SegmentedProgress';
import { formatBytes } from '../format';

const api = window.yomu;

function status(download: DownloadRecord) {
  switch (download.state) {
    case 'downloading':
      return download.totalBytes
        ? `${formatBytes(download.receivedBytes)} of ${formatBytes(download.totalBytes)}`
        : `${formatBytes(download.receivedBytes)} · Starting…`;
    case 'completed':
      return 'Saved to your library';
    case 'cancelled':
      return 'Cancelled';
    default:
      return download.error ?? 'Failed';
  }
}

export function DownloadsView({
  downloads,
  streams,
  onRead,
  onReadStream,
}: {
  downloads: DownloadRecord[];
  streams: StreamSession[];
  onRead: (comicId: string) => void;
  onReadStream: (streamId: string) => void;
}) {
  if (!downloads.length)
    return (
      <EmptyState title="No downloads yet">
        Find a comic in Search and choose a direct download. Finished CBZ files
        are added to your library.
      </EmptyState>
    );

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Downloads</h1>
          <p className="subheading">Transfers are saved on this device.</p>
        </div>
      </div>
      <ul className="transfers">
        {downloads.map((download) => {
          const stream = streams.find(
            (item) => item.downloadId === download.id && !item.comicId,
          );
          return (
            <li
              key={download.id}
              className={`transfer state-${download.state}`}
            >
              <div className="transfer-text">
                <strong>{download.title}</strong>
                <small>{status(download)}</small>
              </div>
              <SegmentedProgress
                label={`${download.title} download`}
                progress={
                  download.state === 'completed' ||
                  download.state === 'unsupported'
                    ? 1
                    : download.totalBytes
                      ? download.receivedBytes / download.totalBytes
                      : 0
                }
              />
              <div className="transfer-actions">
                {download.state === 'downloading' && stream ? (
                  <button
                    className="primary"
                    onClick={() => onReadStream(stream.id)}
                    title="Keep reading while it downloads"
                  >
                    <Icon name="play" size={12} /> Read
                  </button>
                ) : null}
                {download.state === 'downloading' ? (
                  <button
                    className="secondary"
                    onClick={() => void api.downloads.cancel(download.id)}
                  >
                    Cancel
                  </button>
                ) : null}
                {download.state === 'completed' && download.comicId ? (
                  <button
                    className="primary"
                    onClick={() => onRead(download.comicId!)}
                  >
                    <Icon name="play" size={12} /> Read
                  </button>
                ) : null}
                {download.state === 'failed' ||
                download.state === 'cancelled' ? (
                  <button
                    className="secondary"
                    onClick={() => void api.downloads.retry(download.id)}
                  >
                    <Icon name="retry" size={13} /> Retry
                  </button>
                ) : null}
                {download.state === 'unsupported' ? (
                  <button
                    className="secondary"
                    onClick={() => void api.downloads.reveal(download.id)}
                  >
                    <Icon name="folder" size={13} /> Show file
                  </button>
                ) : null}
                {download.state !== 'downloading' ? (
                  <button
                    className="icon-button"
                    onClick={() => void api.downloads.remove(download.id)}
                    aria-label={`Remove ${download.title} from downloads`}
                    title="Remove from list"
                  >
                    <Icon name="close" size={14} />
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
