/**
 * Delivery records in SQLite (ADR-009). One coordinator process owns a data
 * directory at a time; the operating system releases its lock if it dies.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { DeliveryStore } from '../../application/ports.js';

const SCHEMA_VERSION = 1;

function openDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL');
    const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
    if (version === 0) {
      db.exec(`BEGIN;
        CREATE TABLE deliveries (id TEXT PRIMARY KEY, version INTEGER NOT NULL, record TEXT NOT NULL) STRICT;
        PRAGMA user_version = ${SCHEMA_VERSION};
        COMMIT`);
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

  constructor(directory: string) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.#lock = new DatabaseSync(join(directory, 'coordinator.lock'));
    try {
      this.#lock.exec('BEGIN EXCLUSIVE'); // held until close() or process exit
    } catch (error) {
      this.#lock.close();
      throw new Error(`data directory ${directory} is in use by another process`, { cause: error });
    }
    try {
      this.#db = openDatabase(join(directory, 'deliveries.sqlite'));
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
        ? this.#db.prepare('INSERT OR IGNORE INTO deliveries VALUES (?, ?, ?)').run(id, version, json)
        : this.#db
            .prepare('UPDATE deliveries SET version = ?, record = ? WHERE id = ? AND version = ?')
            .run(version, json, id, expectedVersion);
    if (changes !== 1 && changes !== 1n) throw new Error(`stale version of delivery ${id}`);
    return version;
  }

  close(): void {
    this.#db.close();
    this.#lock.close();
  }
}
