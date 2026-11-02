import { describe, expect, it } from 'vitest';
import {
  describeDownloadError,
  downloadErrorText,
  needsAnotherCopy,
} from '../src/services/downloads/errorMessages';

describe('download archive errors', () => {
  it('explains that RAR5 is supported after a full download', () => {
    const description = describeDownloadError(
      new Error('UnsupportedRarV5Exception'),
    );

    expect(description.kind).toBe('archive');
    expect(description.message).toContain('CBR/RAR4/RAR5');
    expect(description.message).toContain('file is incomplete');
  });

  it('distinguishes CBR reading from CBZ page streaming', () => {
    const description = describeDownloadError(
      new Error('This copy is a CBR archive. Read now supports CBZ copies'),
    );

    expect(description.title).toBe('Download this comic before reading');
    expect(description.message).toContain('page-by-page reading');
  });

  it('explains encrypted archive rejection', () => {
    const description = describeDownloadError(
      new Error('Encrypted RAR archives are not supported'),
    );

    expect(description.title).toBe('This archive is password-protected');
    expect(description.canChooseAnother).toBe(true);
  });

  it('identifies a host response that is not an archive', () => {
    const description = describeDownloadError(
      new Error('The downloaded file is an HTML web page'),
    );

    expect(description.kind).toBe('archive');
    expect(description.message).toContain('CBZ/ZIP');
  });

  it('classifies the Read now non-CBZ message as a download-first archive', () => {
    const description = describeDownloadError(
      new Error(
        'Read now supports CBZ/ZIP copies only. Download this copy first, then Yomu can prepare supported PDF, EPUB, 7z, CBR, or image files offline.',
      ),
    );

    expect(description.title).toBe('Download this comic before reading');
    expect(description.canRetry).toBe(true);
  });

  it('does not describe a host without range support as a CBR archive', () => {
    const description = describeDownloadError(
      new Error(
        'This host does not support page-by-page reading. Download the comic first.',
      ),
    );

    expect(description.kind).toBe('streaming');
    expect(description.message).not.toContain('CBR');
  });
});

describe('download HTTP errors', () => {
  it.each(['404', '410'])('treats a probe HTTP %s as an expired copy', (code) => {
    const description = describeDownloadError(
      new Error(`The file server returned HTTP ${code}. Try another copy.`),
    );

    expect(description.kind).toBe('expired');
    expect(description.canRetry).toBe(false);
  });

  it('keeps other HTTP errors retryable', () => {
    const description = describeDownloadError(
      new Error('The file server returned HTTP 503. Try another copy.'),
    );

    expect(description.kind).toBe('network');
    expect(description.canRetry).toBe(true);
  });
});

describe('stored download errors', () => {
  it.each([
    ['Android DownloadManager error 403', 'forbidden'],
    ['Android DownloadManager error 404', 'expired'],
    ['cf-mitigated challenge', 'verification'],
  ])('round-trips the stored message for %s', (raw, kind) => {
    const stored = downloadErrorText(raw);

    expect(describeDownloadError(stored).kind).toBe(kind);
    expect(needsAnotherCopy(stored)).toBe(true);
  });

  it.each([
    'Android DownloadManager error 1008',
    'Android DownloadManager error 1006',
    'Android DownloadManager error 1009',
  ])('still offers Retry for %s', (raw) => {
    expect(needsAnotherCopy(downloadErrorText(raw))).toBe(false);
  });
});
