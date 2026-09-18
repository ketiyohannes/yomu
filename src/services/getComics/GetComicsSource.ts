import type { ComicDetails, ComicSummary, DownloadOption, PageResult, SourceSeriesCandidate } from '@/domain/models';
import type { ComicSource } from '@/services/contracts';
import { groupSourceSeries, sourceSeriesSlug } from '../../domain/sourceSeries';
import { hasNextPage, parseDetails, parseListing } from './parser';

const BASE_URL = 'https://getcomics.org';
const CACHE_TTL = 5 * 60 * 1000;

type CacheValue<T> = { value: T; expiresAt: number };

export class SourceUnavailableError extends Error {}

export class GetComicsSource implements ComicSource {
  private cache = new Map<string, CacheValue<unknown>>();

  private async request(url: string) {
    const cached = this.cache.get(url) as CacheValue<string> | undefined;
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    let response: Response;
    try {
      response = await fetch(url, {
        headers: {
          Accept: 'text/html,application/xhtml+xml',
          'User-Agent': 'Yomu/0.1 (personal comic reader)',
        },
      });
    } catch (error) {
      throw new SourceUnavailableError(error instanceof Error ? error.message : 'Could not reach GetComics.');
    }
    if (!response.ok) throw new SourceUnavailableError(`GetComics returned ${response.status}.`);
    const html = await response.text();
    this.cache.set(url, { value: html, expiresAt: Date.now() + CACHE_TTL });
    return html;
  }

  async browse(page = 1, publisher?: string): Promise<PageResult<ComicSummary>> {
    const path = publisher === 'Marvel' ? '/cat/marvel/'
      : publisher === 'DC' ? '/cat/dc/'
        : publisher === 'Image' ? '/tag/image-comics/'
          : '/';
    const url = `${BASE_URL}${path}${page > 1 ? `page/${page}/` : ''}`;
    const html = await this.request(url);
    return { items: parseListing(html), page, hasNextPage: hasNextPage(html) };
  }

  async search(query: string, page = 1): Promise<PageResult<ComicSummary>> {
    const url = `${BASE_URL}${page > 1 ? `/page/${page}/` : '/'}?s=${encodeURIComponent(query.trim())}`;
    const html = await this.request(url);
    return { items: parseListing(html), page, hasNextPage: hasNextPage(html) };
  }

  async getDetails(sourceUrl: string): Promise<ComicDetails> {
    return parseDetails(await this.request(sourceUrl), sourceUrl);
  }

  async groupIssues(items: ComicSummary[]) {
    const details: ComicDetails[] = [];
    const failed: ComicSummary[] = [];
    const concurrency = 4;
    for (let index = 0; index < items.length; index += concurrency) {
      const batch = items.slice(index, index + concurrency);
      const settled = await Promise.allSettled(batch.map((item) => this.getDetails(item.sourceUrl)));
      settled.forEach((result, offset) => {
        if (result.status === 'fulfilled') details.push(result.value);
        else failed.push(batch[offset]);
      });
    }
    const grouped = groupSourceSeries(details);
    return { groups: grouped.groups, ungrouped: [...grouped.ungrouped, ...failed] };
  }

  async discoverSeries(sourceKey: string, name: string): Promise<SourceSeriesCandidate | null> {
    const queries = [sourceSeriesSlug(sourceKey), name];
    const seen = new Map<string, ComicSummary>();
    for (const query of queries) {
      for (let page = 1; page <= 5; page += 1) {
        const result = await this.search(query, page);
        result.items.forEach((item) => seen.set(item.id, item));
        if (!result.hasNextPage) break;
      }
      const grouped = await this.groupIssues([...seen.values()]);
      const match = grouped.groups.find((group) => group.sourceKey === sourceKey);
      if (match && (match.issues.length > 1 || query === name)) return match;
    }
    const grouped = await this.groupIssues([...seen.values()]);
    return grouped.groups.find((group) => group.sourceKey === sourceKey) ?? null;
  }

  async resolveDownload(option: DownloadOption): Promise<DownloadOption> {
    return option;
  }
}

export const getComicsSource = new GetComicsSource();
