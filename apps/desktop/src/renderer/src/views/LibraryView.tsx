import { useMemo, useState } from 'react';
import type { SourceSeriesIssue } from '@yomu/core';
import {
  compareIssues,
  groupComics,
  nextToRead,
  ownedCopy,
  type ComicSeries,
} from '@shared/series';
import { compareComics } from '@shared/titles';
import type {
  DesktopComic,
  DownloadRecord,
  LibraryLayout,
  StreamSession,
} from '@shared/types';
import { ComicCover } from '../components/ComicCover';
import {
  ComicInspector,
  type InspectorActions,
} from '../components/ComicInspector';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { RunIssueGrid, useRun } from '../components/RunIssues';
import { SegmentedProgress } from '../components/SegmentedProgress';
import {
  coverUrl,
  readFraction,
  readingState,
  relativeDay,
  streamPageUrl,
} from '../format';

type Filter = 'all' | 'reading' | 'unread' | 'finished';
const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'reading', label: 'Reading' },
  { id: 'unread', label: 'Unread' },
  { id: 'finished', label: 'Finished' },
];
const layouts: { id: LibraryLayout; label: string }[] = [
  { id: 'series', label: 'Series' },
  { id: 'issues', label: 'Issues' },
];

type Resume =
  | { kind: 'comic'; comic: DesktopComic; at: string }
  | { kind: 'stream'; stream: StreamSession; at: string };

export function LibraryView({
  comics,
  streams,
  downloads,
  query,
  layout,
  onLayout,
  onOpen,
  onOpenStream,
  onImport,
  onMenu,
  ...actions
}: InspectorActions & {
  comics: DesktopComic[];
  streams: StreamSession[];
  downloads: DownloadRecord[];
  query: string;
  layout: LibraryLayout;
  onLayout: (layout: LibraryLayout) => void;
  onOpen: (id: string) => void;
  onOpenStream: (id: string) => void;
  onImport: () => void;
  onMenu: (id: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [openSeries, setOpenSeries] = useState<string>();
  const [selected, setSelected] = useState<SourceSeriesIssue>();
  const series = useMemo(() => groupComics(comics), [comics]);
  const sorted = useMemo(() => [...comics].sort(compareComics), [comics]);

  const resume = useMemo<Resume | undefined>(() => {
    const entries: Resume[] = comics
      .filter(
        (comic) => readingState(comic) === 'reading' && comic.lastOpenedAt,
      )
      .map((comic) => ({ kind: 'comic', comic, at: comic.lastOpenedAt! }));
    for (const stream of streams) {
      const download = downloads.find(
        (record) => record.id === stream.downloadId,
      );
      if (!stream.comicId && download?.state === 'downloading')
        entries.push({ kind: 'stream', stream, at: stream.updatedAt });
    }
    return entries.sort((a, b) => b.at.localeCompare(a.at))[0];
  }, [comics, streams, downloads]);

  const counts = useMemo(() => {
    const result: Record<Filter, number> = {
      all: comics.length,
      reading: 0,
      unread: 0,
      finished: 0,
    };
    for (const comic of comics) result[readingState(comic)] += 1;
    return result;
  }, [comics]);

  const needle = query.trim().toLocaleLowerCase();
  const matches = (comic: DesktopComic) =>
    (filter === 'all' || readingState(comic) === filter) &&
    (!needle || comic.title.toLocaleLowerCase().includes(needle));
  const visibleComics = sorted.filter(matches);
  const visibleSeries = series.filter(
    (group) =>
      group.comics.some(
        (comic) => filter === 'all' || readingState(comic) === filter,
      ) &&
      (!needle ||
        group.name.toLocaleLowerCase().includes(needle) ||
        group.comics.some(matches)),
  );
  const current = openSeries
    ? series.find((group) => group.key === openSeries)
    : undefined;

  const inspector = selected ? (
    <ComicInspector
      key={selected.id}
      summary={selected}
      comics={comics}
      downloads={downloads}
      {...actions}
      onClose={() => setSelected(undefined)}
    />
  ) : null;

  if (current)
    return (
      <div className="split">
        <div className="split-main">
          <SeriesDetail
            series={current}
            comics={comics}
            selectedUrl={selected?.sourceUrl}
            onBack={() => {
              setOpenSeries(undefined);
              setSelected(undefined);
            }}
            onOpen={onOpen}
            onMenu={onMenu}
            onSelect={setSelected}
          />
        </div>
        {inspector}
      </div>
    );

  if (!comics.length && !resume)
    return (
      <div className="split">
        <div className="split-main">
          <EmptyState
            title="Your library is empty"
            action={
              <button className="primary" onClick={onImport}>
                <Icon name="plus" size={14} /> Import comics
              </button>
            }
          >
            Import CBZ files or drop them onto this window. Downloads from
            Search land here too.
          </EmptyState>
        </div>
      </div>
    );

  return (
    <div className="split">
      <div className="split-main">
        <div className="page-heading">
          <div>
            <h1>Library</h1>
            <p className="subheading">
              {comics.length} {comics.length === 1 ? 'comic' : 'comics'} in{' '}
              {series.length} series.
            </p>
          </div>
          <button className="secondary" onClick={onImport}>
            <Icon name="plus" size={14} /> Import comics
          </button>
        </div>

        {resume ? (
          <ResumeCard
            resume={resume}
            onOpen={onOpen}
            onOpenStream={onOpenStream}
          />
        ) : null}

        <div className="tabs-row">
          <div className="tabs" role="tablist">
            {filters.map((item) => (
              <button
                key={item.id}
                role="tab"
                aria-selected={filter === item.id}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
                <span>{counts[item.id]}</span>
              </button>
            ))}
          </div>
          <div
            className="segmented-control"
            role="radiogroup"
            aria-label="Group by"
          >
            {layouts.map((item) => (
              <button
                key={item.id}
                role="radio"
                aria-checked={layout === item.id}
                onClick={() => onLayout(item.id)}
              >
                <Icon
                  name={item.id === 'series' ? 'stack' : 'grid'}
                  size={13}
                />
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {layout === 'series' && visibleSeries.length ? (
          <div className="catalog">
            {visibleSeries.map((group) => (
              <SeriesCard
                key={group.key}
                series={group}
                onOpen={() => setOpenSeries(group.key)}
              />
            ))}
          </div>
        ) : layout === 'issues' && visibleComics.length ? (
          <div className="catalog">
            {visibleComics.map((comic) => (
              <ComicBook
                key={comic.id}
                comic={comic}
                label={`${comic.seriesName} ${comic.issueLabel ?? ''}`}
                onOpen={onOpen}
                onMenu={onMenu}
              />
            ))}
          </div>
        ) : (
          <EmptyState title="Nothing here">
            {needle
              ? `No comics match “${query.trim()}”.`
              : 'No comics in this shelf yet.'}
          </EmptyState>
        )}
      </div>
    </div>
  );
}

function ResumeCard({
  resume,
  onOpen,
  onOpenStream,
}: {
  resume: Resume;
  onOpen: (id: string) => void;
  onOpenStream: (id: string) => void;
}) {
  const item = resume.kind === 'comic' ? resume.comic : resume.stream;
  const fraction =
    resume.kind === 'comic'
      ? readFraction(resume.comic)
      : item.pageCount > 1
        ? item.currentPage / (item.pageCount - 1)
        : 0;
  const image =
    resume.kind === 'comic'
      ? coverUrl(resume.comic)
      : (resume.stream.coverUrl ?? streamPageUrl(resume.stream.id, 0));
  return (
    <section className="resume" aria-label="Continue reading">
      <img src={image} alt="" />
      <div className="resume-text">
        <span className="resume-label">
          {resume.kind === 'stream'
            ? 'Continue reading · Still downloading'
            : 'Continue reading'}
        </span>
        <h2>
          {item.seriesName}{' '}
          {item.issueLabel ? <span>{item.issueLabel}</span> : null}
        </h2>
        <p>
          Page {item.currentPage + 1} of {item.pageCount} ·{' '}
          {relativeDay(resume.at)}
        </p>
      </div>
      <div className="resume-progress">
        <SegmentedProgress progress={fraction} label="Reading progress" />
        <span>{Math.round(fraction * 100)}% read</span>
      </div>
      <button
        className="primary"
        onClick={() =>
          resume.kind === 'comic'
            ? onOpen(resume.comic.id)
            : onOpenStream(resume.stream.id)
        }
      >
        <Icon name="play" size={13} /> Resume
      </button>
    </section>
  );
}

function SeriesCard({
  series,
  onOpen,
}: {
  series: ComicSeries;
  onOpen: () => void;
}) {
  const cover = nextToRead(series.comics);
  const finished = series.comics.filter((comic) => comic.finishedAt).length;
  const reading = series.comics.some(
    (comic) => readingState(comic) === 'reading',
  );
  const count = series.comics.length;
  return (
    <button className="book" onClick={onOpen} title={series.name}>
      <span className={`book-cover ${count > 1 ? 'stacked' : ''}`}>
        <ComicCover src={coverUrl(cover)} title={series.name} />
        {finished === count ? (
          <span className="cover-check" aria-label="All read">
            <Icon name="check" size={11} />
          </span>
        ) : reading ? (
          <span className="cover-badge">Reading</span>
        ) : null}
      </span>
      <strong>{series.name}</strong>
      <small>
        {count} {count === 1 ? 'issue' : 'issues'}
        {finished ? ` · ${finished} read` : ''}
      </small>
    </button>
  );
}

function ComicBook({
  comic,
  label,
  onOpen,
  onMenu,
}: {
  comic: DesktopComic;
  label: string;
  onOpen: (id: string) => void;
  onMenu: (id: string) => void;
}) {
  const state = readingState(comic);
  return (
    <button
      className="book"
      onClick={() => onOpen(comic.id)}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu(comic.id);
      }}
      title={comic.title}
    >
      <span className="book-cover">
        <ComicCover src={coverUrl(comic)} title={comic.title} />
        {state === 'reading' ? (
          <span className="cover-badge">
            {Math.round(readFraction(comic) * 100)}% read
          </span>
        ) : state === 'finished' ? (
          <span className="cover-check" aria-label="Finished">
            <Icon name="check" size={11} />
          </span>
        ) : null}
      </span>
      <strong>{label.trim()}</strong>
      <small>
        {comic.pageCount} pages ·{' '}
        {state === 'unread'
          ? 'Unread'
          : state === 'reading'
            ? 'Reading'
            : 'Finished'}
      </small>
    </button>
  );
}

function SeriesDetail({
  series,
  comics,
  selectedUrl,
  onBack,
  onOpen,
  onMenu,
  onSelect,
}: {
  series: ComicSeries;
  comics: DesktopComic[];
  selectedUrl?: string;
  onBack: () => void;
  onOpen: (id: string) => void;
  onMenu: (id: string) => void;
  onSelect: (issue: SourceSeriesIssue) => void;
}) {
  const next = nextToRead(series.comics);
  const finished = series.comics.filter((comic) => comic.finishedAt).length;
  const count = series.comics.length;
  return (
    <>
      <button className="back-link" onClick={onBack}>
        <Icon name="back" size={13} /> Library
      </button>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Series</p>
          <h1>{series.name}</h1>
          <p className="subheading">
            {count} {count === 1 ? 'issue' : 'issues'} in your library ·{' '}
            {finished} read
          </p>
        </div>
        <button className="primary" onClick={() => onOpen(next.id)}>
          <Icon name="play" size={13} />
          {readingState(next) === 'reading' ? 'Continue' : 'Read'}{' '}
          {next.issueLabel ?? ''}
        </button>
      </div>
      <SegmentedProgress
        className="series-progress"
        progress={count ? finished / count : 0}
        label="Issues read"
      />
      <div className="catalog">
        {series.comics.map((comic) => (
          <ComicBook
            key={comic.id}
            comic={comic}
            label={comic.issueLabel ?? comic.title}
            onOpen={onOpen}
            onMenu={onMenu}
          />
        ))}
      </div>
      {series.sourceSeriesKey ? (
        <MissingFromRun
          sourceKey={series.sourceSeriesKey}
          name={series.name}
          comics={comics}
          selectedUrl={selectedUrl}
          onSelect={onSelect}
          onOpen={onOpen}
        />
      ) : null}
    </>
  );
}

function MissingFromRun({
  sourceKey,
  name,
  comics,
  selectedUrl,
  onSelect,
  onOpen,
}: {
  sourceKey: string;
  name: string;
  comics: DesktopComic[];
  selectedUrl?: string;
  onSelect: (issue: SourceSeriesIssue) => void;
  onOpen: (id: string) => void;
}) {
  const { run, searching, error, discover } = useRun(sourceKey, name);
  const missing = (run?.issues ?? [])
    .filter((issue) => !ownedCopy(issue, comics))
    .sort(compareIssues);
  return (
    <section className="run-section">
      <div className="section-heading">
        <div>
          <h2>More from this run</h2>
          <p className="subheading">
            {run
              ? `${run.issues.length} ${run.issues.length === 1 ? 'issue' : 'issues'} on GetComics${run.startYear ? ` · started ${run.startYear}` : ''} · ${missing.length} not downloaded`
              : searching
                ? 'Finding every issue on GetComics…'
                : 'Not searched yet.'}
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
      {missing.length ? (
        <RunIssueGrid
          issues={missing}
          comics={comics}
          selectedUrl={selectedUrl}
          onSelect={onSelect}
          onOpenComic={onOpen}
        />
      ) : run && !searching ? (
        <p className="loading">You have every issue found so far.</p>
      ) : null}
    </section>
  );
}
