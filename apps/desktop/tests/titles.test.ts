import { describe, expect, it } from 'vitest';
import {
  comicIdentity,
  compareComics,
  titleFromFileName,
} from '@shared/titles';

describe('desktop titles', () => {
  it('cleans release file names but keeps the year', () => {
    expect(
      titleFromFileName('Saga_054_(2018)_(Digital)_(Zone-Empire).cbz'),
    ).toBe('Saga 054 (2018)');
    expect(titleFromFileName('[Scan] Batman #12 (2016).cbr')).toBe(
      'Batman #12 (2016)',
    );
  });

  it('reads issue numbers from hash and bare-number titles', () => {
    expect(comicIdentity('Batman #12 (2016)')).toMatchObject({
      seriesName: 'Batman',
      issueLabel: '#12',
      issueNumber: 12,
    });
    expect(comicIdentity('Saga 054 (2018)')).toMatchObject({
      seriesName: 'Saga',
      issueLabel: '#54',
      issueNumber: 54,
    });
    expect(comicIdentity('Spider-Man 2099')).toMatchObject({
      seriesName: 'Spider-Man 2099',
      issueLabel: undefined,
    });
  });

  it('orders by series then issue number', () => {
    const items = ['Saga #10', 'Batman #2', 'Saga #9'].map((title) => ({
      title,
      ...comicIdentity(title),
    }));
    expect(items.sort(compareComics).map((item) => item.title)).toEqual([
      'Batman #2',
      'Saga #9',
      'Saga #10',
    ]);
  });
});
