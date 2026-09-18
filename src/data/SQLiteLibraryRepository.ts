import type { SQLiteDatabase } from 'expo-sqlite';
import type {
  DownloadJob,
  GroupingSuggestion,
  LibraryItem,
  ReadingList,
  Series,
} from '@/domain/models';
import { compareLibraryItems, parseComicIdentity, suggestSeries } from '@/domain/grouping';
import type { LibraryRepository } from '@/services/contracts';
import { getDatabase } from './database';
import { makeId } from './id';

type Row = Record<string, unknown>;
const text = (value: unknown) => value == null ? undefined : String(value);
const number = (value: unknown) => value == null ? undefined : Number(value);

function toItem(row: Row): LibraryItem {
  return {
    id: String(row.id),
    sourceId: text(row.source_id),
    sourceUrl: text(row.source_url),
    originalTitle: String(row.original_title),
    displayTitle: String(row.display_title),
    coverUrl: text(row.cover_url),
    archiveUri: String(row.archive_uri),
    cacheDirectory: text(row.cache_directory),
    issueLabel: text(row.issue_label),
    issueNumber: number(row.issue_number),
    editionType: row.edition_type as LibraryItem['editionType'],
    publishedYear: number(row.published_year),
    seriesId: text(row.series_id),
    seriesPosition: number(row.series_position),
    pageCount: Number(row.page_count),
    currentPage: Number(row.current_page),
    status: row.status as LibraryItem['status'],
    addedAt: String(row.added_at),
    lastReadAt: text(row.last_read_at),
  };
}

function toSeries(row: Row): Series {
  return {
    id: String(row.id),
    name: String(row.name),
    startYear: number(row.start_year),
    volume: text(row.volume),
    coverItemId: text(row.cover_item_id),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function toList(row: Row): ReadingList {
  return {
    id: String(row.id),
    name: String(row.name),
    description: text(row.description),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function toSuggestion(row: Row): GroupingSuggestion {
  return {
    id: String(row.id),
    libraryItemId: String(row.library_item_id),
    suggestedSeriesId: text(row.suggested_series_id),
    suggestedName: String(row.suggested_name),
    suggestedStartYear: number(row.suggested_start_year),
    confidence: Number(row.confidence),
    reason: String(row.reason),
    state: row.state as GroupingSuggestion['state'],
    createdAt: String(row.created_at),
  };
}

function toDownload(row: Row): DownloadJob {
  return {
    id: String(row.id),
    nativeId: text(row.native_id),
    comicId: String(row.comic_id),
    title: String(row.title),
    sourceUrl: String(row.source_url),
    destinationUri: String(row.destination_uri),
    coverUrl: text(row.cover_url),
    state: row.state as DownloadJob['state'],
    progress: Number(row.progress),
    bytesDownloaded: Number(row.bytes_downloaded),
    totalBytes: number(row.total_bytes),
    error: text(row.error),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export class SQLiteLibraryRepository implements LibraryRepository {
  private db(): Promise<SQLiteDatabase> { return getDatabase(); }

  async listItems() {
    return (await (await this.db()).getAllAsync<Row>('SELECT * FROM library_items ORDER BY added_at DESC')).map(toItem);
  }

  async getItem(id: string) {
    const row = await (await this.db()).getFirstAsync<Row>('SELECT * FROM library_items WHERE id = ?', id);
    return row ? toItem(row) : null;
  }

  async importItem(item: LibraryItem) {
    const db = await this.db();
    const identity = parseComicIdentity(item.originalTitle);
    const allSeries = await this.listSeries();
    const suggestion = suggestSeries(identity, allSeries);
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO library_items (
          id, source_id, source_url, original_title, display_title, cover_url, archive_uri, cache_directory,
          issue_label, issue_number, edition_type, published_year, series_id, page_count, current_page, status,
          added_at, last_read_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          archive_uri = excluded.archive_uri, cache_directory = excluded.cache_directory,
          page_count = excluded.page_count, cover_url = COALESCE(excluded.cover_url, library_items.cover_url)`,
        item.id, item.sourceId ?? null, item.sourceUrl ?? null, item.originalTitle, item.displayTitle,
        item.coverUrl ?? null, item.archiveUri, item.cacheDirectory ?? null, item.issueLabel ?? identity.issueLabel ?? null,
        item.issueNumber ?? identity.issueNumber ?? null, item.editionType ?? identity.editionType,
        item.publishedYear ?? identity.publishedYear ?? null, item.seriesId ?? null, item.pageCount, item.currentPage,
        item.status, item.addedAt, item.lastReadAt ?? null,
      );
      if (!item.seriesId) {
        await db.runAsync(
          `INSERT INTO grouping_suggestions (
            id, library_item_id, suggested_series_id, suggested_name, suggested_start_year,
            confidence, reason, state, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
          makeId('suggestion'), item.id, suggestion.series?.id ?? null, identity.seriesName,
          identity.publishedYear ?? null, suggestion.confidence, suggestion.reason, new Date().toISOString(),
        );
      }
    });
  }

  async deleteItem(id: string) {
    await (await this.db()).runAsync('DELETE FROM library_items WHERE id = ?', id);
  }

  async updateProgress(id: string, currentPage: number, pageCount: number) {
    const status = pageCount > 0 && currentPage >= pageCount - 1 ? 'completed' : currentPage > 0 ? 'reading' : 'unread';
    await (await this.db()).runAsync(
      'UPDATE library_items SET current_page = ?, page_count = ?, status = ?, last_read_at = ? WHERE id = ?',
      currentPage, pageCount, status, new Date().toISOString(), id,
    );
  }

  async listSeries() {
    const rows = await (await this.db()).getAllAsync<Row>(
      `SELECT s.* FROM series s
       LEFT JOIN library_items i ON i.series_id = s.id
       GROUP BY s.id ORDER BY MAX(COALESCE(i.last_read_at, i.added_at, s.updated_at)) DESC`,
    );
    return rows.map(toSeries);
  }

  async getSeries(id: string) {
    const db = await this.db();
    const row = await db.getFirstAsync<Row>('SELECT * FROM series WHERE id = ?', id);
    if (!row) return null;
    const items = (await db.getAllAsync<Row>('SELECT * FROM library_items WHERE series_id = ?', id)).map(toItem).sort(compareLibraryItems);
    return { series: toSeries(row), items };
  }

  async createSeries(input: Pick<Series, 'name' | 'startYear' | 'volume'>) {
    const now = new Date().toISOString();
    const series: Series = { id: makeId('series'), ...input, createdAt: now, updatedAt: now };
    await (await this.db()).runAsync(
      'INSERT INTO series(id, name, start_year, volume, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      series.id, series.name, series.startYear ?? null, series.volume ?? null, now, now,
    );
    return series;
  }

  async updateSeries(id: string, input: Partial<Pick<Series, 'name' | 'startYear' | 'volume' | 'coverItemId'>>) {
    const current = await (await this.db()).getFirstAsync<Row>('SELECT * FROM series WHERE id = ?', id);
    if (!current) return;
    await (await this.db()).runAsync(
      'UPDATE series SET name = ?, start_year = ?, volume = ?, cover_item_id = ?, updated_at = ? WHERE id = ?',
      input.name ?? String(current.name), input.startYear ?? number(current.start_year) ?? null,
      input.volume ?? text(current.volume) ?? null, input.coverItemId ?? text(current.cover_item_id) ?? null,
      new Date().toISOString(), id,
    );
  }

  async assignSeries(itemIds: string[], seriesId: string | null) {
    if (!itemIds.length) return;
    const db = await this.db();
    await db.withTransactionAsync(async () => {
      for (const id of itemIds) {
        await db.runAsync('UPDATE library_items SET series_id = ?, series_position = NULL WHERE id = ?', seriesId, id);
        await db.runAsync("UPDATE grouping_suggestions SET state = 'dismissed' WHERE library_item_id = ? AND state = 'pending'", id);
      }
      if (seriesId) await db.runAsync('UPDATE series SET updated_at = ? WHERE id = ?', new Date().toISOString(), seriesId);
    });
  }

  async setSeriesItemOrder(seriesId: string, itemIds: string[]) {
    const db = await this.db();
    await db.withTransactionAsync(async () => {
      for (let position = 0; position < itemIds.length; position += 1) {
        await db.runAsync(
          'UPDATE library_items SET series_position = ? WHERE id = ? AND series_id = ?',
          position, itemIds[position], seriesId,
        );
      }
      await db.runAsync('UPDATE series SET updated_at = ? WHERE id = ?', new Date().toISOString(), seriesId);
    });
  }

  async listSuggestions() {
    return (await (await this.db()).getAllAsync<Row>(
      "SELECT * FROM grouping_suggestions WHERE state = 'pending' ORDER BY created_at DESC",
    )).map(toSuggestion);
  }

  async confirmSuggestion(suggestionId: string, seriesId?: string) {
    const db = await this.db();
    const row = await db.getFirstAsync<Row>('SELECT * FROM grouping_suggestions WHERE id = ?', suggestionId);
    if (!row) return;
    const suggestion = toSuggestion(row);
    let targetId = seriesId ?? suggestion.suggestedSeriesId;
    await db.withTransactionAsync(async () => {
      if (!targetId) {
        const now = new Date().toISOString();
        targetId = makeId('series');
        await db.runAsync(
          'INSERT INTO series(id, name, start_year, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
          targetId, suggestion.suggestedName, suggestion.suggestedStartYear ?? null, now, now,
        );
      }
      await db.runAsync('UPDATE library_items SET series_id = ?, series_position = NULL WHERE id = ?', targetId, suggestion.libraryItemId);
      await db.runAsync("UPDATE grouping_suggestions SET state = 'accepted', suggested_series_id = ? WHERE id = ?", targetId, suggestionId);
    });
  }

  async listReadingLists() {
    return (await (await this.db()).getAllAsync<Row>('SELECT * FROM reading_lists ORDER BY updated_at DESC')).map(toList);
  }

  async getReadingList(id: string) {
    const db = await this.db();
    const row = await db.getFirstAsync<Row>('SELECT * FROM reading_lists WHERE id = ?', id);
    if (!row) return null;
    const items = (await db.getAllAsync<Row>(
      `SELECT i.* FROM library_items i JOIN reading_list_items r ON r.library_item_id = i.id
       WHERE r.list_id = ? ORDER BY r.position`, id,
    )).map(toItem);
    return { list: toList(row), items };
  }

  async createReadingList(name: string, description?: string) {
    const now = new Date().toISOString();
    const list: ReadingList = { id: makeId('list'), name, description, createdAt: now, updatedAt: now };
    await (await this.db()).runAsync(
      'INSERT INTO reading_lists(id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      list.id, list.name, list.description ?? null, now, now,
    );
    return list;
  }

  async updateReadingList(id: string, name: string, description?: string) {
    await (await this.db()).runAsync(
      'UPDATE reading_lists SET name = ?, description = ?, updated_at = ? WHERE id = ?',
      name, description ?? null, new Date().toISOString(), id,
    );
  }

  async setReadingListItems(listId: string, itemIds: string[]) {
    const db = await this.db();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM reading_list_items WHERE list_id = ?', listId);
      for (let position = 0; position < itemIds.length; position += 1) {
        await db.runAsync(
          'INSERT INTO reading_list_items(list_id, library_item_id, position) VALUES (?, ?, ?)',
          listId, itemIds[position], position,
        );
      }
      await db.runAsync('UPDATE reading_lists SET updated_at = ? WHERE id = ?', new Date().toISOString(), listId);
    });
  }

  async deleteSeries(id: string) {
    const db = await this.db();
    await db.withTransactionAsync(async () => {
      await db.runAsync('UPDATE library_items SET series_position = NULL WHERE series_id = ?', id);
      await db.runAsync('DELETE FROM series WHERE id = ?', id);
    });
  }

  async deleteReadingList(id: string) {
    await (await this.db()).runAsync('DELETE FROM reading_lists WHERE id = ?', id);
  }

  async listDownloads() {
    return (await (await this.db()).getAllAsync<Row>('SELECT * FROM downloads ORDER BY created_at DESC')).map(toDownload);
  }

  async saveDownload(job: DownloadJob) {
    await (await this.db()).runAsync(
      `INSERT INTO downloads (
        id, native_id, comic_id, title, source_url, destination_uri, cover_url, state, progress,
        bytes_downloaded, total_bytes, error, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET native_id = excluded.native_id, destination_uri = excluded.destination_uri,
        state = excluded.state, progress = excluded.progress, bytes_downloaded = excluded.bytes_downloaded,
        total_bytes = excluded.total_bytes, error = excluded.error, updated_at = excluded.updated_at`,
      job.id, job.nativeId ?? null, job.comicId, job.title, job.sourceUrl, job.destinationUri, job.coverUrl ?? null,
      job.state, job.progress, job.bytesDownloaded, job.totalBytes ?? null, job.error ?? null, job.createdAt, job.updatedAt,
    );
  }
}

export const libraryRepository = new SQLiteLibraryRepository();
