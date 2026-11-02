import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SourceSeriesIssue } from '@yomu/core';
import { compareIssues, ownedCopy } from '@shared/series';
import type { DesktopComic, SourceRun } from '@shared/types';
import { coverUrl, errorMessage } from '../format';
import { ComicCover } from './ComicCover';
import { Icon } from './Icon';

const api = window.yomu;
const STALE_AFTER = 12 * 60 * 60 * 1000;

/** Loads a saved run, then refreshes it from GetComics when it is stale. */
export function useRun(sourceKey: string, name: string) {
  const [run, setRun] = useState<SourceRun | null>();
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string>();
  const request = useRef(0);

  const discover = useCallback(
    async (fresh = false) => {
      const id = ++request.current;
      setSearching(true);
      setError(undefined);
      try {
        const found = await api.source.discoverRun(sourceKey, name, fresh);
        if (id === request.current) setRun(found);
      } catch (caught) {
        if (id === request.current) setError(errorMessage(caught));
      } finally {
        if (id === request.current) setSearching(false);
      }
    },
    [sourceKey, name],
  );

  useEffect(() => {
    let live = true;
    setRun(undefined);
    void api.source.run(sourceKey).then((saved) => {
      if (!live) return;
      setRun(saved);
      if (
        !saved ||
        Date.now() - new Date(saved.refreshedAt).getTime() > STALE_AFTER
      )
        void discover();
    });
    return () => {
      live = false;
    };
  }, [sourceKey, discover]);

  return { run, searching, error, discover };
}

/** Issue grid for a run; owned issues open the reader, others the inspector. */
export function RunIssueGrid({
  issues,
  comics,
  selectedUrl,
  onSelect,
  onOpenComic,
}: {
  issues: SourceSeriesIssue[];
  comics: DesktopComic[];
  selectedUrl?: string;
  onSelect: (issue: SourceSeriesIssue) => void;
  onOpenComic: (id: string) => void;
}) {
  const sorted = useMemo(() => [...issues].sort(compareIssues), [issues]);
  return (
    <div className="catalog">
      {sorted.map((issue) => {
        const owned = ownedCopy(issue, comics);
        return (
          <button
            key={issue.id}
            className="book"
            aria-pressed={selectedUrl === issue.sourceUrl}
            onClick={() => (owned ? onOpenComic(owned.id) : onSelect(issue))}
            title={issue.title}
          >
            <span className="book-cover">
              <ComicCover
                src={owned ? coverUrl(owned) : issue.coverUrl}
                title={issue.title}
              />
              {owned ? (
                <span className="cover-check" aria-label="In your library">
                  <Icon name="check" size={11} />
                </span>
              ) : null}
            </span>
            <strong>{issue.issueLabel ?? issue.title}</strong>
            <small>
              {owned
                ? 'In your library'
                : [
                    issue.year,
                    issue.editionType !== 'issue' && issue.editionType,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'On GetComics'}
            </small>
          </button>
        );
      })}
    </div>
  );
}

/** Full-page view of a GetComics run, used from Search. */
export function RunView({
  sourceKey,
  name,
  comics,
  selectedUrl,
  onBack,
  onSelect,
  onOpenComic,
}: {
  sourceKey: string;
  name: string;
  comics: DesktopComic[];
  selectedUrl?: string;
  onBack: () => void;
  onSelect: (issue: SourceSeriesIssue) => void;
  onOpenComic: (id: string) => void;
}) {
  const { run, searching, error, discover } = useRun(sourceKey, name);
  const issues = run?.issues ?? [];
  const owned = issues.filter((issue) => ownedCopy(issue, comics)).length;
  return (
    <>
      <button className="back-link" onClick={onBack}>
        <Icon name="back" size={13} /> Results
      </button>
      <div className="page-heading">
        <div>
          <p className="eyebrow">
            {[run?.publisher, run?.startYear && `Run started ${run.startYear}`]
              .filter(Boolean)
              .join(' · ') || 'Publication run'}
          </p>
          <h1>{run?.name ?? name}</h1>
          <p className="subheading">
            {issues.length
              ? `${issues.length} ${issues.length === 1 ? 'issue' : 'issues'} found · ${owned} in your library`
              : searching
                ? 'Finding every issue on GetComics…'
                : 'No issues found yet.'}
          </p>
        </div>
        <button
          className="secondary"
          disabled={searching}
          onClick={() => void discover(true)}
        >
          <Icon name="retry" size={13} />
          {searching ? 'Searching…' : 'Refresh'}
        </button>
      </div>
      {error ? <p className="inline-error">{error}</p> : null}
      {issues.length ? (
        <RunIssueGrid
          issues={issues}
          comics={comics}
          selectedUrl={selectedUrl}
          onSelect={onSelect}
          onOpenComic={onOpenComic}
        />
      ) : searching ? (
        <p className="loading">Searching GetComics…</p>
      ) : null}
    </>
  );
}
