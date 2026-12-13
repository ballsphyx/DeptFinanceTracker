import type { Db, Param } from '../db/db';

/** An error caused by invalid input; its message is safe to show to the user. */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserError';
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}

/** Local calendar date as YYYY-MM-DD. */
export function todayIso(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isIsoDate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}

export function requireText(value: string | undefined | null, label: string): string {
  const v = (value ?? '').trim();
  if (!v) throw new UserError(`${label} is required.`);
  return v;
}

export function requireDate(value: string, label = 'Date'): string {
  if (!isIsoDate(value)) throw new UserError(`${label} is not a valid date.`);
  return value;
}

export function requireAmount(cents: number, label = 'Amount', allowZero = false): number {
  if (!Number.isInteger(cents) || cents < 0 || (!allowZero && cents === 0)) {
    throw new UserError(`${label} must be ${allowZero ? 'zero or more' : 'more than zero'}.`);
  }
  return cents;
}

// ---------- settings ----------

export function getSetting(db: Db, key: string): string | null {
  return db.get<{ value: string | null }>('SELECT value FROM settings WHERE key = ?', [key])?.value ?? null;
}

export function setSetting(db: Db, key: string, value: string | null): void {
  db.run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

// ---------- audit ----------

export type AuditAction = 'create' | 'update' | 'void' | 'import' | 'restore';

export interface AuditInput {
  semesterId: number | null;
  entity: string;
  entityId: number;
  action: AuditAction;
  summary: string;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
}

export function audit(db: Db, a: AuditInput): void {
  db.run(
    `INSERT INTO audit_log (at, semester_id, entity, entity_id, action, summary, before_json, after_json, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      nowIso(),
      a.semesterId,
      a.entity,
      a.entityId,
      a.action,
      a.summary,
      a.before === undefined ? null : JSON.stringify(a.before),
      a.after === undefined ? null : JSON.stringify(a.after),
      a.reason?.trim() || null,
    ],
  );
}

/** Returns only the keys whose values differ, as {before, after}. */
export function diff<T extends object>(before: T, patch: Partial<T>): { before: Partial<T>; after: Partial<T> } | null {
  const b: Partial<T> = {};
  const a: Partial<T> = {};
  let changed = false;
  for (const k of Object.keys(patch) as (keyof T)[]) {
    if (patch[k] === undefined) continue;
    if (before[k] !== patch[k]) {
      b[k] = before[k];
      a[k] = patch[k];
      changed = true;
    }
  }
  return changed ? { before: b, after: a } : null;
}

// ---------- semester guard ----------

/** Throws when the semester is archived (past semesters are read-only). */
export function assertWritable(db: Db, semesterId: number): void {
  const s = db.get<{ archived_at: string | null }>('SELECT archived_at FROM semesters WHERE id = ?', [semesterId]);
  if (!s) throw new UserError('Semester not found.');
  if (s.archived_at) throw new UserError('This is a past semester. Its records are read-only.');
}

export function one<T>(db: Db, sql: string, params: Param[], what: string): T {
  const row = db.get<T>(sql, params);
  if (!row) throw new UserError(`${what} not found.`);
  return row;
}

export function placeholders(n: number): string {
  return Array.from({ length: n }, () => '?').join(', ');
}
