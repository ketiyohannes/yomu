import { describe, expect, it } from 'vitest';
import {
  groupImportAssets,
  importTitleFromFileName,
  multipartOrder,
  safeFileName,
} from '../src/services/library/importNaming';

const names = (groups: Array<Array<{ name: string }>>) =>
  groups.map((group) => group.map((asset) => asset.name));

describe('import file names', () => {
  it('sanitizes special characters without touching short names', () => {
    expect(safeFileName('Batman #1 (2016) [Digital].cbz')).toBe(
      'Batman-1-2016-Digital-.cbz',
    );
  });

  it('keeps the extension and RAR volume suffix when truncating', () => {
    const long = `${'A'.repeat(200)}.part2.rar`;
    const result = safeFileName(long);
    expect(result.length).toBeLessThanOrEqual(140);
    expect(result.endsWith('.part2.rar')).toBe(true);
    expect(safeFileName(`${'B'.repeat(200)}.r01`).endsWith('.r01')).toBe(true);
    expect(safeFileName(`${'C'.repeat(200)}.cbz`)).toMatch(/^C+\.cbz$/);
  });

  it('keeps truncated volumes of the same set distinct', () => {
    const base = 'D'.repeat(200);
    expect(safeFileName(`${base}.part1.rar`)).not.toBe(
      safeFileName(`${base}.part2.rar`),
    );
  });

  it('derives titles without the multipart volume marker', () => {
    expect(importTitleFromFileName('Batman #1 (2016).part1.rar')).toBe(
      'Batman #1 (2016)',
    );
    expect(importTitleFromFileName('Saga #3 (2012).cbz')).toBe('Saga #3 (2012)');
    expect(importTitleFromFileName('Old Style (2001).rar')).toBe(
      'Old Style (2001)',
    );
  });

  it('orders RAR volumes first volume first', () => {
    expect(multipartOrder('x.part1.rar')).toBeLessThan(multipartOrder('x.part2.rar'));
    expect(multipartOrder('x.rar')).toBeLessThan(multipartOrder('x.r00'));
    expect(multipartOrder('x.r00')).toBeLessThan(multipartOrder('x.r01'));
  });
});

describe('import grouping', () => {
  it('imports separate files individually', () => {
    expect(
      names(
        groupImportAssets([{ name: 'b.cbz' }, { name: 'a.cbz' }, { name: 'c.pdf' }]),
      ),
    ).toEqual([['a.cbz'], ['b.cbz'], ['c.pdf']]);
  });

  it('keeps each multipart set together and mixes in standalone files', () => {
    expect(
      names(
        groupImportAssets([
          { name: 'Saga.part2.rar' },
          { name: 'Extra.cbz' },
          { name: 'Saga.part10.rar' },
          { name: 'Saga.part1.rar' },
          { name: 'Old.r00' },
          { name: 'Old.rar' },
          { name: 'Old.r01' },
        ]),
      ),
    ).toEqual([
      ['Extra.cbz'],
      ['Old.rar', 'Old.r00', 'Old.r01'],
      ['Saga.part1.rar', 'Saga.part2.rar', 'Saga.part10.rar'],
    ]);
  });

  it('treats differently named RAR files as separate comics', () => {
    expect(
      names(groupImportAssets([{ name: 'One.rar' }, { name: 'Two.rar' }])),
    ).toEqual([['One.rar'], ['Two.rar']]);
  });
});
