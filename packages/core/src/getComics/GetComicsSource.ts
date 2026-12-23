import type {
  ComicDetails,
  ComicSummary,
  DownloadOption,
  PageResult,
  SourceSeriesCandidate,
} from '../domain/models';
import type { ComicSource } from '../source';
import { normalizeSeriesName, parseComicIdentity } from '../domain/grouping';
import {
  groupSourceSeries,
  sourceSeriesSlug,
  sourceSeriesStartYear,
} from '../domain/sourceSeries';
import {
  hasNextPage,
  parseDetails,
  parseListing,
  parsePostIndex,
} from './parser';

const BASE_URL = 'https://getcomics.org';
const CACHE_TTL = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;

type CacheValue<T> = { value: T; sequence: number; expiresAt: number };
type PostIndexPage = { items: ComicSummary[]; totalPages: number };
/** `fresh` bypasses entries cached before the call, e.g. for pull-to-refresh. */
export type SourceRequestOptions = { fresh?: boolean };

export class SourceUnavailableError extends Error {}

export class GetComicsSource implements ComicSource {
  private cache = new Map<string, CacheValue<unknown>>();
  private writeSequence = 0;

  /** Drops every cached response so the next request hits the network. */
  clearCache() {
    this.cache.clear();
  }

  // A fresh operation records the current write sequence and only accepts
  // entries written after it, so it still reuses responses it fetched itself.
  private cacheSince(options: SourceRequestOptions) {
    return options.fresh ? this.writeSequence : -1;
  }

  private readCache<T>(key: string, since: number) {
    const cached = this.cache.get(key) as CacheValue<T> | undefined;
    if (!cached) return undefined;
    if (cached.expiresAt <= Date.now()) {
      this.cache.delete(key);
      return undefined;
    }
    return cached.sequence > since ? cached.value : undefined;
  }

  private writeCache(key: string, value: unknown) {
    const now = Date.now();
    this.writeSequence += 1;
    this.cache.delete(key);
    this.cache.set(key, {
      value,
      sequence: this.writeSequence,
      expiresAt: now + CACHE_TTL,
    });
    for (const [oldKey, entry] of this.cache) {
      if (this.cache.size <= CACHE_MAX_ENTRIES && entry.expiresAt > now) break;
      this.cache.delete(oldKey);
    }
  }

  private async fetchWithRetry(url: string, accept: string) {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetch(url, {
          headers: {
            Accept: accept,
            'User-Agent': 'Yomu/0.1 (personal comic reader)',
          },
        });
        if (!response.ok)
          throw new SourceUnavailableError(
            `GetComics returned ${response.status}.`,
          );
        return response;
      } catch (error) {
        lastError = error;
      }
    }
    if (lastError instanceof SourceUnavailableError) throw lastError;
    throw new SourceUnavailableError(
      lastError instanceof Error
        ? lastError.message
        : 'Could not reach GetComics.',
    );
  }

  private async request(url: string, since = -1) {
    const cached = this.readCache<string>(url, since);
    if (cached !== undefined) return cached;
    const response = await this.fetchWithRetry(
      url,
      'text/html,application/xhtml+xml',
    );
    const html = await response.text();
    this.writeCache(url, html);
    return html;
  }

  private async requestPostIndex(
    url: string,
    since = -1,
  ): Promise<PostIndexPage> {
    const key = `post-index:${url}`;
    const cached = this.readCache<PostIndexPage>(key, since);
    if (cached) return cached;
    const response = await this.fetchWithRetry(url, 'application/json');
    const value = {
      items: parsePostIndex(await response.json()),
      totalPages: Math.max(
        1,
        Number(response.headers.get('x-wp-totalpages')) || 1,
      ),
    };
    this.writeCache(key, value);
    return value;
  }

  private async indexedSeriesCandidates(
    name: string,
    startYear: number | undefined,
    since: number,
  ) {
    const pageUrl = (page: number) => {
      const params = new URLSearchParams({
        search: name,
        orderby: 'date',
        order: 'desc',
        per_page: '100',
        page: String(page),
        _fields: 'link,title,date,content,jetpack_featured_media_url',
      });
      params.append('search_columns[]', 'post_title');
      if (startYear) params.set('after', `${startYear}-01-01T00:00:00Z`);
      return `${BASE_URL}/wp-json/wp/v2/posts?${params.toString()}`;
    };

    const first = await this.requestPostIndex(pageUrl(1), since);
    const pageCount = Math.min(first.totalPages, 50);
    const pages: PostIndexPage[] = [first];
    const concurrency = 4;
    for (let page = 2; page <= pageCount; page += concurrency) {
      const numbers = Array.from(
        { length: Math.min(concurrency, pageCount - page + 1) },
        (_, offset) => page + offset,
      );
      pages.push(
        ...(await Promise.all(
          numbers.map((number) =>
            this.requestPostIndex(pageUrl(number), since),
          ),
        )),
      );
    }

    const normalizedName = normalizeSeriesName(name);
    const seen = new Set<string>();
    return pages
      .flatMap((entry) => entry.items)
      .filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        const identity = parseComicIdentity(item.title);
        return (
          normalizeSeriesName(identity.seriesName) === normalizedName &&
          identity.editionType !== 'collection'
        );
      });
  }

  private async numberedBackfill(
    items: ComicSummary[],
    name: string,
    sourceKey: string,
    startYear: number | undefined,
    since: number,
  ) {
    const regular = items
      .map((item) => ({ item, identity: parseComicIdentity(item.title) }))
      .filter(
        ({ item, identity }) =>
          item.sourceSeriesKey === sourceKey &&
          identity.editionType === 'issue' &&
          Number.isInteger(identity.issueNumber) &&
          (identity.issueNumber ?? 0) > 0,
      );
    const numbers = [
      ...new Set(regular.map(({ identity }) => identity.issueNumber!)),
    ].sort((a, b) => a - b);
    if (!numbers.length) return { items, ceiling: undefined };

    // Split the numbers into runs separated by gaps over 25 and treat the
    // largest run (the lowest on ties) as the series. Its last issue is the
    // ceiling, which bounds gap-filling and drops isolated outliers above it.
    const clusters: number[][] = [];
    for (const number of numbers) {
      const current = clusters.at(-1);
      if (current && number - current[current.length - 1] <= 25)
        current.push(number);
      else clusters.push([number]);
    }
    const main = clusters.reduce((best, cluster) =>
      cluster.length > best.length ? cluster : best,
    );
    const ceiling = main[main.length - 1];
    if (ceiling > 250) return { items, ceiling };

    const template =
      regular.find(({ identity }) => identity.issueNumber === ceiling) ??
      regular[0];
    const templateYear = template.identity.publishedYear;
    if (!templateYear) return { items, ceiling };
    const templateUrl = new URL(template.item.sourceUrl);
    const segment =
      templateUrl.pathname.split('/').filter(Boolean).at(-1) ?? '';
    const suffix = `-${template.identity.issueNumber}-${templateYear}`;
    if (!segment.endsWith(suffix)) return { items, ceiling };
    const slug = segment.slice(0, -suffix.length);
    const directory = templateUrl.pathname.slice(
      0,
      templateUrl.pathname.lastIndexOf(segment),
    );
    const years = [
      ...new Set([
        ...regular
          .map(({ identity }) => identity.publishedYear)
          .filter((year): year is number => Boolean(year)),
        ...(startYear ? [startYear] : []),
      ]),
    ].sort((a, b) => b - a);
    const knownNumbers = new Set(numbers.filter((number) => number <= ceiling));
    const missing = Array.from(
      { length: ceiling },
      (_, index) => index + 1,
    ).filter((issue) => !knownNumbers.has(issue));
    const found: ComicSummary[] = [];
    const concurrency = 3;
    for (let index = 0; index < missing.length; index += concurrency) {
      const batch = missing.slice(index, index + concurrency);
      const results = await Promise.all(
        batch.map(async (issue) => {
          for (const year of years) {
            const postSlug = `${slug}-${issue}-${year}`;
            const params = new URLSearchParams({
              slug: postSlug,
              _fields: 'link,title,date,content,jetpack_featured_media_url',
            });
            let page: PostIndexPage;
            try {
              page = await this.requestPostIndex(
                `${BASE_URL}/wp-json/wp/v2/posts?${params.toString()}`,
                since,
              );
            } catch {
              continue;
            }
            const match = page.items.find(
              (item) =>
                item.sourceSeriesKey === sourceKey &&
                normalizeSeriesName(
                  parseComicIdentity(item.title).seriesName,
                ) === normalizeSeriesName(name),
            );
            if (match) return match;
          }
          return undefined;
        }),
      );
      found.push(
        ...results.filter((item): item is ComicSummary => Boolean(item)),
      );
    }
    return { items: [...items, ...found], ceiling };
  }

  async browse(
    page = 1,
    publisher?: string,
    options: SourceRequestOptions = {},
  ): Promise<PageResult<ComicSummary>> {
    const path =
      publisher === 'Marvel'
        ? '/cat/marvel/'
        : publisher === 'DC'
          ? '/cat/dc/'
          : publisher === 'Image'
            ? '/tag/image-comics/'
            : '/';
    const url = `${BASE_URL}${path}${page > 1 ? `page/${page}/` : ''}`;
    const html = await this.request(url, this.cacheSince(options));
    return { items: parseListing(html), page, hasNextPage: hasNextPage(html) };
  }

  async search(
    query: string,
    page = 1,
    options: SourceRequestOptions = {},
  ): Promise<PageResult<ComicSummary>> {
    return this.searchSince(query, page, this.cacheSince(options));
  }

  private async searchSince(query: string, page: number, since: number) {
    const url = `${BASE_URL}${page > 1 ? `/page/${page}/` : '/'}?s=${encodeURIComponent(query.trim())}`;
    const html = await this.request(url, since);
    return { items: parseListing(html), page, hasNextPage: hasNextPage(html) };
  }

  async getDetails(
    sourceUrl: string,
    options: SourceRequestOptions = {},
  ): Promise<ComicDetails> {
    return parseDetails(
      await this.request(sourceUrl, this.cacheSince(options)),
      sourceUrl,
    );
  }

  async groupIssues(items: ComicSummary[], options: SourceRequestOptions = {}) {
    return this.groupIssuesSince(items, this.cacheSince(options));
  }

  private async groupIssuesSince(items: ComicSummary[], since: number) {
    const details: ComicDetails[] = [];
    const failed: ComicSummary[] = [];
    const concurrency = 4;
    for (let index = 0; index < items.length; index += concurrency) {
      const batch = items.slice(index, index + concurrency);
      const settled = await Promise.allSettled(
        batch.map(async (item) => {
          let lastError: unknown;
          for (let attempt = 0; attempt < 2; attempt += 1) {
            try {
              return parseDetails(
                await this.request(item.sourceUrl, since),
                item.sourceUrl,
              );
            } catch (error) {
              lastError = error;
            }
          }
          throw lastError;
        }),
      );
      settled.forEach((result, offset) => {
        if (result.status === 'fulfilled') details.push(result.value);
        else failed.push(batch[offset]);
      });
    }
    const grouped = groupSourceSeries(details);
    return {
      groups: grouped.groups,
      ungrouped: [...grouped.ungrouped, ...failed],
    };
  }

  async discoverSeries(
    sourceKey: string,
    name: string,
    options: SourceRequestOptions = {},
  ): Promise<SourceSeriesCandidate | null> {
    const since = this.cacheSince(options);
    try {
      const candidates = await this.indexedSeriesCandidates(
        name,
        sourceSeriesStartYear(sourceKey),
        since,
      );
      const backfill = await this.numberedBackfill(
        candidates,
        name,
        sourceKey,
        sourceSeriesStartYear(sourceKey),
        since,
      );
      const grouped = groupSourceSeries(backfill.items);
      const exact = grouped.groups.find(
        (group) => group.sourceKey === sourceKey,
      );
      if (exact) {
        exact.issues = exact.issues.filter(
          (issue) =>
            issue.editionType !== 'issue' ||
            issue.issueNumber === undefined ||
            backfill.ceiling === undefined ||
            issue.issueNumber <= backfill.ceiling,
        );
        return exact;
      }
    } catch {
      // Fall back to the public HTML search when the WordPress index is unavailable.
    }

    const queries = [sourceSeriesSlug(sourceKey), name];
    const seen = new Map<string, ComicSummary>();
    for (const query of queries) {
      for (let page = 1; page <= 5; page += 1) {
        const result = await this.searchSince(query, page, since);
        result.items.forEach((item) => seen.set(item.id, item));
        if (!result.hasNextPage) break;
      }
      const grouped = await this.groupIssuesSince([...seen.values()], since);
      const match = grouped.groups.find(
        (group) => group.sourceKey === sourceKey,
      );
      if (match && (match.issues.length > 1 || query === name)) return match;
    }
    const grouped = await this.groupIssuesSince([...seen.values()], since);
    return (
      grouped.groups.find((group) => group.sourceKey === sourceKey) ?? null
    );
  }

  async resolveDownload(option: DownloadOption): Promise<DownloadOption> {
    return option;
  }
}

export const getComicsSource = new GetComicsSource();
