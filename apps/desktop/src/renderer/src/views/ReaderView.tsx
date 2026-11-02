import { useCallback, useEffect, useRef, useState } from 'react';
import { pageAtProgress } from '@yomu/core/progress';
import type { ReaderFit } from '@shared/types';
import { Icon } from '../components/Icon';
import { SegmentedProgress } from '../components/SegmentedProgress';

/** Anything the reader can page through: a library comic or a stream. */
export type Readable = {
  id: string;
  seriesName: string;
  issueLabel?: string;
  pageCount: number;
  currentPage: number;
  pageUrl: (index: number) => string;
  /** Streamed pages arrive over the network, so read further ahead. */
  streaming?: boolean;
};

export function ReaderView({
  book,
  fit,
  onFit,
  onProgress,
  onClose,
}: {
  book: Readable;
  fit: ReaderFit;
  onFit: (fit: ReaderFit) => void;
  onProgress: (page: number) => void;
  onClose: () => void;
}) {
  const last = book.pageCount - 1;
  const [page, setPage] = useState(() =>
    Math.max(0, Math.min(book.currentPage, last)),
  );
  const [retry, setRetry] = useState({ page: -1, attempt: 0 });
  const [result, setResult] = useState<{ key: string; ok: boolean }>();
  const stage = useRef<HTMLDivElement>(null);
  // The book object is rebuilt on every library update; only page turns
  // should save progress and preload.
  const latest = useRef({ book, onProgress });
  latest.current = { book, onProgress };

  const go = useCallback(
    (target: number) => setPage(Math.max(0, Math.min(last, target))),
    [last],
  );

  useEffect(() => {
    const { book, onProgress } = latest.current;
    onProgress(page);
    stage.current?.scrollTo({ top: 0 });
    const ahead = book.streaming ? 4 : 2;
    for (let offset = 1; offset <= ahead; offset += 1)
      if (page + offset <= last) new Image().src = book.pageUrl(page + offset);
  }, [book.id, page, last]);

  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (target instanceof Element && target.closest('input, [role="slider"]'))
        return;
      const actions: Record<string, () => void> = {
        ArrowRight: () => go(page + 1),
        ArrowLeft: () => go(page - 1),
        PageDown: () => go(page + 1),
        PageUp: () => go(page - 1),
        ' ': () => go(event.shiftKey ? page - 1 : page + 1),
        Home: () => go(0),
        End: () => go(last),
        Escape: onClose,
        f: () => onFit(fit === 'screen' ? 'width' : 'screen'),
      };
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener('keydown', keyDown);
    return () => window.removeEventListener('keydown', keyDown);
  }, [page, last, fit, go, onClose, onFit]);

  const counter = `${String(page + 1).padStart(2, '0')} / ${String(book.pageCount).padStart(2, '0')}`;
  const attempt = retry.page === page ? retry.attempt : 0;
  const imageKey = `${page}-${attempt}`;
  const status =
    result?.key !== imageKey ? 'loading' : result.ok ? 'ready' : 'failed';
  const source = book.pageUrl(page) + (attempt ? `?retry=${attempt}` : '');

  return (
    <div className="reader">
      <header className="reader-bar drag">
        <button
          className="icon-button"
          onClick={onClose}
          aria-label="Back to library"
          title="Back (Esc)"
        >
          <Icon name="back" />
        </button>
        <strong className="reader-title">
          {book.seriesName}{' '}
          {book.issueLabel ? <span>{book.issueLabel}</span> : null}
        </strong>
        {book.streaming ? (
          <span
            className="reader-badge"
            title="Pages load from the download link while the full copy downloads."
          >
            Streaming
          </span>
        ) : null}
        <button
          className="icon-button"
          onClick={() => onFit(fit === 'screen' ? 'width' : 'screen')}
          aria-label={
            fit === 'screen' ? 'Fit page to width' : 'Fit page to screen'
          }
          title={`${fit === 'screen' ? 'Fit to width' : 'Fit to screen'} (F)`}
        >
          <Icon name={fit === 'screen' ? 'fitWidth' : 'fitScreen'} />
        </button>
      </header>
      <div ref={stage} className={`reader-stage fit-${fit}`}>
        {status !== 'ready' ? (
          <div className="reader-status" role="status">
            {status === 'loading' ? (
              book.streaming ? (
                'Loading page…'
              ) : null
            ) : (
              <>
                <span>Page {page + 1} could not be loaded.</span>
                <button
                  className="secondary"
                  onClick={() => setRetry({ page, attempt: attempt + 1 })}
                >
                  <Icon name="retry" size={13} /> Try again
                </button>
              </>
            )}
          </div>
        ) : null}
        <img
          key={imageKey}
          src={source}
          alt={`Page ${page + 1} of ${book.pageCount}`}
          draggable={false}
          hidden={status === 'failed'}
          onLoad={() => setResult({ key: imageKey, ok: true })}
          onError={() => setResult({ key: imageKey, ok: false })}
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            go(event.clientX - box.left < box.width / 3 ? page - 1 : page + 1);
          }}
        />
      </div>
      <footer className="reader-controls">
        <div className="reader-meta">
          <button
            className="icon-button"
            onClick={() => go(page - 1)}
            disabled={page === 0}
            aria-label="Previous page"
          >
            <Icon name="back" />
          </button>
          <span className="tiny">Page {counter}</span>
          <span className="tiny">
            Single page · {fit === 'screen' ? 'Fit to screen' : 'Fit to width'}
          </span>
          <button
            className="icon-button"
            onClick={() => go(page + 1)}
            disabled={page === last}
            aria-label="Next page"
          >
            <Icon name="next" />
          </button>
        </div>
        <SegmentedProgress
          label="Page"
          valueText={`Page ${page + 1} of ${book.pageCount}`}
          progress={last > 0 ? page / last : 1}
          step={last > 0 ? 1 / last : 1}
          onSeek={(value) => go(pageAtProgress(value, book.pageCount))}
        />
      </footer>
    </div>
  );
}
