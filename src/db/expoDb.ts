import { openDatabaseSync } from 'expo-sqlite';
import { makeDb, type Db } from './db';
import { migrate } from './migrations';

export const DB_NAME = 'contributions.db';

export function openAppDb(): Db {
  const raw = openDatabaseSync(DB_NAME);
  raw.execSync('PRAGMA journal_mode = WAL');
  const db = makeDb({
    run: (sql, params) => {
      const r = raw.runSync(sql, params);
      return { lastId: r.lastInsertRowId, changes: r.changes };
    },
    all: (sql, params) => raw.getAllSync(sql, params),
    get: (sql, params) => raw.getFirstSync(sql, params) ?? undefined,
    exec: (sql) => raw.execSync(sql),
  });
  migrate(db);
  return db;
}
