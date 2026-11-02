import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComicSummary } from '@yomu/core';
import type { DesktopComic, DownloadRecord } from '@shared/types';
import { ComicCover } from '../components/ComicCover';
import {
  ComicInspector,
  type InspectorActions,
} from '../components/ComicInspector';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { RunView } from '../components/RunIssues';
import { errorMessage as message } from '../format';

const api = window.yomu;

type Results = {
  items: ComicSummary[];
  page: number;
  hasNextPage: boolean;
};

type Run = { sourceKey: string; name: string };

export function SearchView({
  query,
  comics,
  downloads,
  ...actions
}: InspectorActions & {
  query: string;
  comics: DesktopComic[];
  downloads: DownloadRecord[];
}) {
  const [results, setResults] = useState<Results>();
  const [run, setRun] = useState<Run>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [selected, setSelected] = useState<ComicSummary>();
  const request = useRef(0);

  const load = useCallback(async (text: string, page: number) => {
    const id = ++request.current;
    setLoading(true);
    setError(undefined);
    try {
      const next = text
        ? await api.source.search(text, page)
        : await api.source.browse(page);
      if (id !== request.current) return;
      setResults((current) =>
        page > 1 && current
          ? { ...next, items: [...current.items, ...next.items] }
          : next,
      );
    } catch (caught) {
      if (id === request.current) setError(message(caught));
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setResults(undefined);
    setRun(undefined);
    void load(query, 1);
  }, [query, load]);

  return (
    <div className="split">
      <div className="split-main">
        {run ? (
          <RunView
            key={run.sourceKey}
            sourceKey={run.sourceKey}
            name={run.name}
            comics={comics}
            selectedUrl={selected?.sourceUrl}
            onBack={() => setRun(undefined)}
            onSelect={setSelected}
            onOpenComic={actions.onOpenComic}
          />
        ) : (
          <>
            <div className="page-heading">
              <div>
                <h1>{query ? `“${query}”` : 'Latest releases'}</h1>
                <p className="subheading">
                  {query
                    ? 'Search results from GetComics.'
                    : 'New on GetComics. Press Enter in the search box to search.'}
                </p>
              </div>
            </div>
            {error ? (
              <EmptyState
                title="GetComics is unavailable"
                action={
                  <button
                    className="secondary"
                    onClick={() => void load(query, 1)}
                  >
                    <Icon name="retry" size={14} /> Try again
                  </button>
                }
              >
                {error}
              </EmptyState>
            ) : results && !results.items.length ? (
              <EmptyState title="No results">
                Try a series name, such as “Saga” or “Batman”.
              </EmptyState>
            ) : (
              <>
                <div className="catalog">
                  {results?.items.map((item) => (
                    <button
                      key={item.id}
                      className="book"
                      aria-pressed={selected?.id === item.id}
                      onClick={() => setSelected(item)}
                      title={item.title}
                    >
                      <span className="book-cover">
                        <ComicCover src={item.coverUrl} title={item.title} />
                      </span>
                      <strong>{item.title}</strong>
                      <small>
                        {[
                          item.publisher !== 'Other'
                            ? item.publisher
                            : undefined,
                          item.year,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'GetComics'}
                      </small>
                    </button>
                  ))}
                </div>
                {loading ? <p className="loading">Loading…</p> : null}
                {results?.hasNextPage && !loading ? (
                  <div className="load-more">
                    <button
                      className="secondary"
                      onClick={() => void load(query, results.page + 1)}
                    >
                      Load more
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </>
        )}
      </div>
      {selected ? (
        <ComicInspector
          key={selected.id}
          summary={selected}
          comics={comics}
          downloads={downloads}
          {...actions}
          onShowRun={(candidate) =>
            setRun({ sourceKey: candidate.sourceKey, name: candidate.name })
          }
          onClose={() => setSelected(undefined)}
        />
      ) : null}
    </div>
  );
}
