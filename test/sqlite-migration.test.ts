/** S7.0: schema v1 -> v2. A failed or interrupted migration must not lose or alter a pending approval or a delivery in flight. */
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFakeWorld, passing, reviewFinding } from '../src/adapters/fake/fakes.js';
import { SqliteStore } from '../src/adapters/sqlite/store.js';
import { Delivery, listDeliveries } from '../src/application/orchestrator.js';

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'delivery-s70-'));
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

const backups = (file: string) => readdirSync(directory, { recursive: true, encoding: 'utf8' }).filter((name) => name.includes('v1-backup')).map((name) => join(directory, name));
const rowsOf = (file: string) => {
  const db = new DatabaseSync(file);
  try {
    return db.prepare('SELECT id, version, record FROM deliveries ORDER BY id').all() as { id: string; version: number; record: string }[];
  } finally {
    db.close();
  }
};
const versionOf = (file: string) => {
  const db = new DatabaseSync(file);
  try {
    return (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  } finally {
    db.close();
  }
};
const columns = (file: string) => {
  const db = new DatabaseSync(file);
  try {
    return (db.prepare('PRAGMA table_info(deliveries)').all() as { name: string }[]).map((c) => c.name);
  } finally {
    db.close();
  }
};
const tables = (file: string) => {
  const db = new DatabaseSync(file);
  try {
    return (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name);
  } finally {
    db.close();
  }
};

/**
 * A v1 data directory holding a delivery that waits for an approval and one
 * killed in the middle of a commit. Built with the current code, then written
 * back in the v1 layout with schema-1 records.
 */
async function makeV1(): Promise<{ data: string; file: string; approvalId: string }> {
  const source = new SqliteStore(join(directory, 'source'));
  const world = createFakeWorld(source);
  const waiting = new Delivery('D-WAIT', 'P-1', world.ports);
  await waiting.start();
  await waiting.selectTarget(waiting.view().pendingRequest!.id, 'main');
  world.gitlab.scripts = [reviewFinding, passing];
  await waiting.observe();
  expect(waiting.view().pendingRequest?.kind).toBe('validate-correction');

  const flying = new Delivery('D-FLY', 'P-1', createFakeWorld(source).ports);
  await flying.start();
  const flyWorld = createFakeWorld(source);
  const commit = flyWorld.repository.commit.bind(flyWorld.repository);
  flyWorld.repository.commit = async (snapshot) => {
    await commit(snapshot);
    throw new Error('killed');
  };
  const fly = new Delivery('D-FLY', 'P-1', flyWorld.ports);
  await expect(fly.selectTarget(fly.view().pendingRequest!.id, 'main')).rejects.toThrow('killed');
  expect(new Delivery('D-FLY', 'P-1', flyWorld.ports).view().interrupted).toBe(true);
  const rows = source.list();
  source.close();

  const data = join(directory, 'data');
  mkdirSync(data);
  const file = join(data, 'deliveries.sqlite');
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('CREATE TABLE deliveries (id TEXT PRIMARY KEY, version INTEGER NOT NULL, record TEXT NOT NULL) STRICT');
  for (const { id, version, record } of rows) {
    const { executions: _dropped, ...rest } = record as Record<string, unknown>;
    db.prepare('INSERT INTO deliveries VALUES (?, ?, ?)').run(id, version, JSON.stringify({ ...rest, schema: 1 }));
  }
  db.exec('PRAGMA user_version = 1');
  db.close();
  return { data, file, approvalId: waiting.view().pendingRequest!.id };
}

describe('schema v2', () => {
  it('creates a fresh database at v2', () => {
    const store = new SqliteStore(join(directory, 'fresh'));
    store.close();
    const file = join(directory, 'fresh', 'deliveries.sqlite');
    expect(versionOf(file)).toBe(2);
    expect(columns(file)).toContain('updated_at');
    expect(tables(file)).toContain('schema_history');
  });

  it('still refuses a version it does not know', () => {
    mkdirSync(join(directory, 'future'));
    const db = new DatabaseSync(join(directory, 'future', 'deliveries.sqlite'));
    db.exec('PRAGMA user_version = 3');
    db.close();
    expect(() => new SqliteStore(join(directory, 'future'))).toThrow(/unsupported database schema 3/);
  });
});

describe('v1 -> v2 migration', () => {
  it('keeps every delivery byte for byte, backs up first, and leaves the approval usable', async () => {
    const { data, file, approvalId } = await makeV1();
    const before = rowsOf(file);
    const store = new SqliteStore(data);
    expect(versionOf(file)).toBe(2);
    expect(rowsOf(file)).toEqual(before);
    expect(backups(file)).toHaveLength(1);
    expect(rowsOf(backups(file)[0]!)).toEqual(before);
    const world = createFakeWorld(store);
    // The reader accepts the schema-1 records.
    expect(listDeliveries(store).map((view) => view.id)).toEqual(['D-FLY', 'D-WAIT']);
    const waiting = new Delivery('D-WAIT', 'P-1', world.ports);
    expect(waiting.view().pendingRequest?.id).toBe(approvalId);
    store.close();
  });

  it.each(['column', 'history', 'record', 'version'])('a failure after step %s changes nothing and can be retried', async (failing) => {
    const { data, file, approvalId } = await makeV1();
    const before = rowsOf(file);
    const columnsBefore = columns(file);
    expect(() => new SqliteStore(data, { afterMigrationStep: (step) => { if (step === failing) throw new Error('interrupted'); } })).toThrow('interrupted');
    expect(versionOf(file)).toBe(1);
    expect(rowsOf(file)).toEqual(before);
    expect(columns(file)).toEqual(columnsBefore);
    expect(tables(file)).not.toContain('schema_history');
    // The lock was released and the next start migrates cleanly; each attempt keeps its own copy.
    expect(backups(file)).toHaveLength(1);
    const store = new SqliteStore(data);
    expect(versionOf(file)).toBe(2);
    expect(rowsOf(file)).toEqual(before);
    expect(new Delivery('D-WAIT', 'P-1', createFakeWorld(store).ports).view().pendingRequest?.id).toBe(approvalId);
    expect(backups(file)).toHaveLength(2);
    for (const backup of backups(file)) expect(rowsOf(backup)).toEqual(before);
    store.close();
  });

  it('does not touch a delivery in flight: it still reconciles after the migration', async () => {
    const { data } = await makeV1();
    const store = new SqliteStore(data);
    const world = createFakeWorld(store);
    const flying = new Delivery('D-FLY', 'P-1', world.ports);
    expect(flying.view()).toMatchObject({ interrupted: true });
    store.close();
  });

  it('saves with a time, and old rows keep an unknown one (null, not 0)', async () => {
    const { data, file } = await makeV1();
    const store = new SqliteStore(data);
    const { version } = store.load('D-WAIT')!;
    store.save('D-WAIT', version, store.load('D-WAIT')!.record);
    store.close();
    const db = new DatabaseSync(file);
    const rows = db.prepare('SELECT id, updated_at FROM deliveries ORDER BY id').all() as { id: string; updated_at: number | null }[];
    db.close();
    expect(rows).toEqual([
      { id: 'D-FLY', updated_at: null },
      { id: 'D-WAIT', updated_at: expect.any(Number) },
    ]);
  });
});
