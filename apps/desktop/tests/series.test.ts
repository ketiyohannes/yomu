import { describe, expect, it } from 'vitest';
import { groupComics, nextToRead } from '@shared/series';
import { comicIdentity } from '@shared/titles';
import type { DesktopComic } from '@shared/types';

let next = 0;
function comic(title: string, patch: Partial<DesktopComic> = {}): DesktopComic {
  next += 1;
  return {
    id: `c${next}`,
    title,
    ...comicIdentity(title),
    fileName: `${title}.cbz`,
    filePath: `/library/${next}.cbz`,
    fileSize: 1,
    pageCount: 20,
    currentPage: 0,
    addedAt: '2026-01-01T00:00:00.000Z',
    ...patch,
  };
}

describe('series grouping', () => {
  it('groups issues by run and orders them by issue number', () => {
    const groups = groupComics([
      comic('Batman #10 (2016)', { sourceSeriesKey: 'rco:batman-2016' }),
      comic('Saga 054 (2018)'),
      comic('Batman #2 (2016)', { sourceSeriesKey: 'rco:batman-2016' }),
      comic('Batman Annual #1 (2017)', { sourceSeriesKey: 'rco:batman-2016' }),
      comic('Saga 053 (2018)'),
    ]);
    expect(groups.map((group) => group.name)).toEqual(['Batman', 'Saga']);
    expect(groups[0].comics.map((item) => item.title)).toEqual([
      'Batman #2 (2016)',
      'Batman #10 (2016)',
      'Batman Annual #1 (2017)',
    ]);
    expect(groups[1].comics.map((item) => item.issueNumber)).toEqual([53, 54]);
  });

  it('keeps different runs of the same title apart', () => {
    const groups = groupComics([
      comic('Batman #1 (2011)', { sourceSeriesKey: 'rco:batman-2011' }),
      comic('Batman #1 (2016)', { sourceSeriesKey: 'rco:batman-2016' }),
      comic('Batman #5'),
    ]);
    expect(groups.map((group) => group.sourceSeriesKey ?? null).sort()).toEqual(
      [null, 'rco:batman-2011', 'rco:batman-2016'],
    );
  });

  it('adds imported files to the only run with their name', () => {
    const groups = groupComics([
      comic('The Batman #3', { sourceSeriesKey: 'rco:batman-2016' }),
      comic('Batman #4'),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].comics).toHaveLength(2);
  });

  it('never merges comics whose names normalize to nothing', () => {
    const groups = groupComics([comic('!!!'), comic('???')]);
    expect(groups).toHaveLength(2);
  });

  it('continues the issue in progress, else the first unread', () => {
    const one = comic('Saga 001', { finishedAt: '2026-01-02T00:00:00.000Z' });
    const two = comic('Saga 002');
    const three = comic('Saga 003', {
      currentPage: 4,
      lastOpenedAt: '2026-01-03T00:00:00.000Z',
    });
    expect(nextToRead([one, two, three]).id).toBe(three.id);
    expect(nextToRead([one, two]).id).toBe(two.id);
  });
});
