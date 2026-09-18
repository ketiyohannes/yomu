import * as SQLite from 'expo-sqlite';

const DB_NAME = 'yomu.db';

const MIGRATIONS = [
  `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS series (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    start_year INTEGER,
    volume TEXT,
    cover_item_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS library_items (
    id TEXT PRIMARY KEY,
    source_id TEXT,
    source_url TEXT,
    original_title TEXT NOT NULL,
    display_title TEXT NOT NULL,
    cover_url TEXT,
    archive_uri TEXT NOT NULL,
    cache_directory TEXT,
    issue_label TEXT,
    issue_number REAL,
    edition_type TEXT NOT NULL DEFAULT 'issue',
    published_year INTEGER,
    series_id TEXT REFERENCES series(id) ON DELETE SET NULL,
    page_count INTEGER NOT NULL DEFAULT 0,
    current_page INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'unread',
    added_at TEXT NOT NULL,
    last_read_at TEXT
  );
  CREATE TABLE IF NOT EXISTS grouping_suggestions (
    id TEXT PRIMARY KEY,
    library_item_id TEXT NOT NULL REFERENCES library_items(id) ON DELETE CASCADE,
    suggested_series_id TEXT REFERENCES series(id) ON DELETE SET NULL,
    suggested_name TEXT NOT NULL,
    suggested_start_year INTEGER,
    confidence REAL NOT NULL,
    reason TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS reading_lists (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS reading_list_items (
    list_id TEXT NOT NULL REFERENCES reading_lists(id) ON DELETE CASCADE,
    library_item_id TEXT NOT NULL REFERENCES library_items(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    PRIMARY KEY (list_id, library_item_id)
  );
  CREATE TABLE IF NOT EXISTS downloads (
    id TEXT PRIMARY KEY,
    native_id TEXT,
    comic_id TEXT NOT NULL,
    title TEXT NOT NULL,
    source_url TEXT NOT NULL,
    destination_uri TEXT NOT NULL,
    cover_url TEXT,
    state TEXT NOT NULL,
    progress REAL NOT NULL DEFAULT 0,
    bytes_downloaded INTEGER NOT NULL DEFAULT 0,
    total_bytes INTEGER,
    error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_library_series ON library_items(series_id);
  CREATE INDEX IF NOT EXISTS idx_download_state ON downloads(state);
  `,
  `
  ALTER TABLE library_items ADD COLUMN series_position INTEGER;
  `,
];

let databasePromise: Promise<SQLite.SQLiteDatabase> | undefined;

export function getDatabase() {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync(DB_NAME).then(async (db) => {
      await db.execAsync(`
        PRAGMA foreign_keys = ON;
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version INTEGER PRIMARY KEY,
          applied_at TEXT NOT NULL
        );
      `);
      const rows = await db.getAllAsync<{ version: number }>('SELECT version FROM schema_migrations ORDER BY version');
      const applied = new Set(rows.map((row) => row.version));
      for (let index = 0; index < MIGRATIONS.length; index += 1) {
        const version = index + 1;
        if (applied.has(version)) continue;
        await db.withTransactionAsync(async () => {
          await db.execAsync(MIGRATIONS[index]);
          await db.runAsync('INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)', version, new Date().toISOString());
        });
      }
      return db;
    });
  }
  return databasePromise;
}
