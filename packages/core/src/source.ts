import type {
  ComicDetails,
  ComicSummary,
  DownloadOption,
  PageResult,
  SourceSeriesCandidate,
} from './domain/models';

export interface ComicSource {
  browse(page?: number, publisher?: string): Promise<PageResult<ComicSummary>>;
  search(query: string, page?: number): Promise<PageResult<ComicSummary>>;
  getDetails(sourceUrl: string): Promise<ComicDetails>;
  groupIssues(
    items: ComicSummary[],
  ): Promise<{ groups: SourceSeriesCandidate[]; ungrouped: ComicSummary[] }>;
  discoverSeries(
    sourceKey: string,
    name: string,
  ): Promise<SourceSeriesCandidate | null>;
  resolveDownload(option: DownloadOption): Promise<DownloadOption>;
}
