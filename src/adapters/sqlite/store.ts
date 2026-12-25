/**
 * Delivery records in SQLite (ADR-009). One coordinator process owns a data
 * directory at a time; the operating system releases its lock if it dies.
 */
import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { DeliveryStore } from '../../application/ports.js';

export const SCHEMA_VERSION = 2;

/** Test seam: called after each migration statement, inside the transaction. A throw aborts the migration. */
export interface StoreOptions {
  readonly afterMigrationStep?: (step: string) => void;
}

const CREATE_V2 = `CREATE TABLE deliveries (id TEXT PRIMARY KEY, version INTEGER NOT NULL, record TEXT NOT NULL, updated_at INTEGER) STRICT`;
const CREATE_HISTORY = `CREATE TABLE schema_history (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL, note TEXT NOT NULL) STRICT`;

/**
 * v1 -> v2 is additive: a nullable `updated_at` column (null means unknown, not
 * a time) and a history table. It never rewrites, moves or deletes a delivery
 * row, so a pending approval cannot change. It runs in one transaction, after
 * a copy of the v1 file, and a failure leaves the version at 1 and the rows as
 * they were.
 */
const BACKUPS_KEPT = 3;

/** Keeps the newest few copies; each failed attempt makes one, so they must not pile up. */
function pruneBackups(file: string, keep: number): void {
  const prefix = `${basename(file)}.v1-backup-`;
  const copies = readdirSync(dirname(file))
    .filter((name) => name.startsWith(prefix))
    .map((name) => ({ path: join(dirname(file), name), at: statSync(join(dirname(file), name)).mtimeMs }))
    .sort((a, b) => b.at - a.at || b.path.localeCompare(a.path));
  for (const old of copies.slice(keep)) rmSync(old.path, { force: true });
}

function migrateV1(db: DatabaseSync, file: string, options: StoreOptions): void {
  const step = (name: string) => options.afterMigrationStep?.(name);
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM deliveries').get() as { n: number };
  if (n > 0) {
    // Never overwrites: each attempt, including a retry after a failure, keeps its own copy.
    let backup = `${file}.v1-backup-${Date.now()}`;
    for (let n = 1; existsSync(backup); n += 1) backup = `${file}.v1-backup-${Date.now()}-${n}`;
    // Created private first (VACUUM INTO accepts an empty file), so the copy is never readable by others, even briefly.
    writeFileSync(backup, '', { mode: 0o600, flag: 'wx' });
    db.exec(`VACUUM INTO '${backup.replaceAll("'", "''")}'`);
    chmodSync(backup, 0o600);
    pruneBackups(file, BACKUPS_KEPT);
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec('ALTER TABLE deliveries ADD COLUMN updated_at INTEGER');
    step('column');
    db.exec(CREATE_HISTORY);
    step('history');
    db.prepare('INSERT INTO schema_history VALUES (?, ?, ?)').run(2, Date.now(), 'migrated from v1');
    step('record');
    db.exec('PRAGMA user_version = 2');
    step('version');
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function openDatabase(file: string, options: StoreOptions): DatabaseSync {
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL');
    const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
    if (version === 0) {
      db.exec(`BEGIN;
        ${CREATE_V2};
        ${CREATE_HISTORY};
        INSERT INTO schema_history VALUES (${SCHEMA_VERSION}, ${Date.now()}, 'created');
        PRAGMA user_version = ${SCHEMA_VERSION};
        COMMIT`);
    } else if (version === 1) {
      migrateV1(db, file, options);
    } else if (version !== SCHEMA_VERSION) {
      throw new Error(`unsupported database schema ${version}`);
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export class SqliteStore implements DeliveryStore {
  readonly #lock: DatabaseSync;
  readonly #db: DatabaseSync;

  constructor(directory: string, options: StoreOptions = {}) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.#lock = new DatabaseSync(join(directory, 'coordinator.lock'));
    try {
      this.#lock.exec('BEGIN EXCLUSIVE'); // held until close() or process exit
    } catch (error) {
      this.#lock.close();
      throw new Error(`data directory ${directory} is in use by another process`, { cause: error });
    }
    try {
      this.#db = openDatabase(join(directory, 'deliveries.sqlite'), options);
    } catch (error) {
      this.#lock.close();
      throw error;
    }
  }

  load(id: string) {
    const row = this.#db.prepare('SELECT version, record FROM deliveries WHERE id = ?').get(id) as
      | { version: number; record: string }
      | undefined;
    return row && { version: row.version, record: JSON.parse(row.record) as unknown };
  }

  list() {
    const rows = this.#db.prepare('SELECT id, version, record FROM deliveries ORDER BY id').all() as {
      id: string;
      version: number;
      record: string;
    }[];
    // A damaged row is returned as null, so that it cannot hide the others.
    return rows.map(({ id, version, record }) => {
      try {
        return { id, version, record: JSON.parse(record) as unknown };
      } catch {
        return { id, version, record: null };
      }
    });
  }

  save(id: string, expectedVersion: number, record: unknown) {
    const version = expectedVersion + 1;
    const json = JSON.stringify(record);
    const { changes } =
      expectedVersion === 0
        ? this.#db.prepare('INSERT OR IGNORE INTO deliveries (id, version, record, updated_at) VALUES (?, ?, ?, ?)').run(id, version, json, Date.now())
        : this.#db
            .prepare('UPDATE deliveries SET version = ?, record = ?, updated_at = ? WHERE id = ? AND version = ?')
            .run(version, json, Date.now(), id, expectedVersion);
    if (changes !== 1 && changes !== 1n) throw new Error(`stale version of delivery ${id}`);
    return version;
  }

  close(): void {
    this.#db.close();
    this.#lock.close();
  }
}
