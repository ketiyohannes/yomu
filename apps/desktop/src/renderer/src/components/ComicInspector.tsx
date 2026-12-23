import { useEffect, useState } from 'react';
import type {
  ComicDetails,
  ComicSummary,
  SourceSeriesCandidate,
} from '@yomu/core';
import { sourceSeriesCandidateFromDetails } from '@yomu/core/sourceSeries';
import type {
  DesktopComic,
  DownloadInput,
  DownloadRecord,
} from '@shared/types';
import { errorMessage } from '../format';
import { ComicCover } from './ComicCover';
import { Icon } from './Icon';

const api = window.yomu;

export type InspectorActions = {
  onDownload: (input: DownloadInput) => void;
  onReadNow: (input: DownloadInput) => Promise<void>;
  onOpenComic: (id: string) => void;
};

export function ComicInspector({
  summary,
  comics,
  downloads,
  onShowRun,
  onClose,
  ...actions
}: InspectorActions & {
  summary: ComicSummary;
  comics: DesktopComic[];
  downloads: DownloadRecord[];
  /** Opens the publication run this issue belongs to. */
  onShowRun?: (run: SourceSeriesCandidate) => void;
  onClose: () => void;
}) {
  const [details, setDetails] = useState<ComicDetails>();
  const [error, setError] = useState<string>();
  const [opening, setOpening] = useState<string>();

  useEffect(() => {
    let live = true;
    api.source
      .details(summary.sourceUrl)
      .then((value) => live && setDetails(value))
      .catch((caught) => live && setError(errorMessage(caught)));
    return () => {
      live = false;
    };
  }, [summary.sourceUrl]);

  const owned = comics.find((comic) => comic.sourceUrl === summary.sourceUrl);
  const existing = downloads.find(
    (download) => download.sourceUrl === summary.sourceUrl,
  );
  const run = details ? sourceSeriesCandidateFromDetails(details) : null;
  const direct =
    details?.downloadOptions.filter((option) => option.kind === 'direct') ?? [];
  const external =
    details?.downloadOptions.filter((option) => option.kind === 'external') ??
    [];
  const input = (url: string): DownloadInput => ({
    title: summary.title,
    url,
    sourceUrl: summary.sourceUrl,
    sourceSeriesKey: run?.sourceKey,
    coverUrl: summary.coverUrl,
  });

  const readNow = async (optionId: string, url: string) => {
    if (opening) return;
    setOpening(optionId);
    setError(undefined);
    try {
      await actions.onReadNow(input(url));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setOpening(undefined);
    }
  };

  return (
    <aside className="inspector" aria-label="Comic details">
      <div className="inspector-top">
        <strong>Details</strong>
        <button
          className="icon-button"
          onClick={onClose}
          aria-label="Close details"
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="inspector-cover">
        <ComicCover src={summary.coverUrl} title={summary.title} />
      </div>
      <h2>{summary.title}</h2>
      <p className="inspector-meta">
        {[summary.publisher, summary.year, details?.imageFormat]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {run && onShowRun ? (
        <button className="run-link" onClick={() => onShowRun(run)}>
          <Icon name="stack" size={14} />
          <span>
            More in {run.name}
            <small>
              {run.startYear ? `Run started ${run.startYear}` : 'Every issue'}
            </small>
          </span>
          <Icon name="next" size={13} />
        </button>
      ) : null}
      {owned ? (
        <p className="inspector-status">In your library.</p>
      ) : existing?.state === 'downloading' ? (
        <p className="inspector-status">Downloading…</p>
      ) : existing?.error ? (
        <p className="inspector-meta">{existing.error}</p>
      ) : null}
      {error ? <p className="inspector-error">{error}</p> : null}
      {!details && !error ? <p className="loading">Loading details…</p> : null}
      {details ? (
        <>
          <div className="inspector-actions">
            {owned ? (
              <button
                className="primary"
                onClick={() => actions.onOpenComic(owned.id)}
              >
                <Icon name="play" size={12} /> Read
              </button>
            ) : (
              direct.map((option) => (
                <div key={option.id} className="option-row">
                  <button
                    className="primary"
                    disabled={Boolean(opening)}
                    onClick={() => void readNow(option.id, option.url)}
                    title="Read while it downloads (CBZ only)"
                  >
                    <Icon name="play" size={12} />
                    {opening === option.id ? 'Opening…' : 'Read now'}
                    <small>
                      {[option.label, option.sizeLabel]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </button>
                  <button
                    className="secondary square"
                    disabled={existing?.state === 'downloading'}
                    onClick={() => actions.onDownload(input(option.url))}
                    aria-label={`Download from ${option.label}`}
                    title="Download only"
                  >
                    <Icon name="download" size={14} />
                  </button>
                </div>
              ))
            )}
            {external.map((option) => (
              <button
                key={option.id}
                className="secondary"
                onClick={() => void api.openExternal(option.url)}
              >
                <Icon name="external" size={13} />
                {option.label}
              </button>
            ))}
            {!details.downloadOptions.length ? (
              <p className="inspector-meta">
                No download links were found on this page.
              </p>
            ) : null}
          </div>
          {details.description ? (
            <p className="inspector-description">{details.description}</p>
          ) : null}
          <button
            className="link-button"
            onClick={() => void api.openExternal(summary.sourceUrl)}
          >
            Open on GetComics <Icon name="external" size={12} />
          </button>
        </>
      ) : null}
    </aside>
  );
}
