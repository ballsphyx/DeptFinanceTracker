import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import type { Db, Param } from '../db/db';
import { SCHEMA_VERSION, TABLES } from '../db/migrations';
import { audit, nowIso, setSetting, UserError } from './common';

export const BACKUP_APP_ID = 'department-contributions';

export interface BackupData {
  app: string;
  schemaVersion: number;
  exportedAt: string;
  tables: Record<string, Record<string, Param>[]>;
}

export function dumpData(db: Db): BackupData {
  const tables: BackupData['tables'] = {};
  for (const t of TABLES) tables[t] = db.all<Record<string, Param>>(`SELECT * FROM ${t}`);
  return { app: BACKUP_APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: nowIso(), tables };
}

/** Photos are stored uncompressed inside the zip (JPEGs don't shrink further). */
export function buildBackupZip(data: BackupData, photos: Record<string, Uint8Array>): Uint8Array {
  const files: Zippable = { 'data.json': strToU8(JSON.stringify(data)) };
  for (const [name, bytes] of Object.entries(photos)) files[`photos/${name}`] = [bytes, { level: 0 }];
  return zipSync(files, { level: 6 });
}

export function parseBackupZip(bytes: Uint8Array): { data: BackupData; photos: Record<string, Uint8Array> } {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new UserError("That file isn't a backup from this app.");
  }
  const json = files['data.json'];
  if (!json) throw new UserError("That file isn't a backup from this app.");
  let data: BackupData;
  try {
    data = JSON.parse(strFromU8(json));
  } catch {
    throw new UserError('The backup file is damaged.');
  }
  if (data.app !== BACKUP_APP_ID || typeof data.tables !== 'object') throw new UserError("That file isn't a backup from this app.");
  if (data.schemaVersion > SCHEMA_VERSION) {
    throw new UserError('This backup was made by a newer version of the app. Update the app first.');
  }
  const photos: Record<string, Uint8Array> = {};
  for (const [path, b] of Object.entries(files)) {
    if (path.startsWith('photos/') && path.length > 7) {
      const name = path.slice(7);
      if (/^[\w.-]+$/.test(name)) photos[name] = b;
    }
  }
  return { data, photos };
}

/** Replaces every row in the database with the backup's contents. */
export function restoreData(db: Db, data: BackupData): void {
  db.tx(() => {
    for (const t of [...TABLES].reverse()) db.run(`DELETE FROM ${t}`);
    for (const t of TABLES) {
      const rows = data.tables[t] ?? [];
      if (!rows.length) continue;
      const cols = new Set(db.all<{ name: string }>(`PRAGMA table_info(${t})`).map((c) => c.name));
      for (const row of rows) {
        const keys = Object.keys(row).filter((k) => cols.has(k));
        db.run(
          `INSERT INTO ${t} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
          keys.map((k) => row[k]),
        );
      }
    }
    setSetting(db, 'last_backup_at', data.exportedAt);
    audit(db, {
      semesterId: null,
      entity: 'backup',
      entityId: 0,
      action: 'restore',
      summary: `Restored backup made ${data.exportedAt.slice(0, 10)}`,
    });
  });
}
