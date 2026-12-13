import type { Db } from '../db/db';
import { audit, getSetting, nowIso, requireText, setSetting, UserError } from './common';
import type { Section, Semester } from './types';

const CURRENT_KEY = 'current_semester_id';

export function listSemesters(db: Db): Semester[] {
  return db.all<Semester>('SELECT * FROM semesters ORDER BY id DESC');
}

export function getSemester(db: Db, id: number): Semester | undefined {
  return db.get<Semester>('SELECT * FROM semesters WHERE id = ?', [id]);
}

/** The semester being viewed. Defaults to the open (non-archived) one. */
export function getCurrentSemester(db: Db): Semester | null {
  const id = getSetting(db, CURRENT_KEY);
  if (id) {
    const s = getSemester(db, Number(id));
    if (s) return s;
  }
  return db.get<Semester>('SELECT * FROM semesters ORDER BY archived_at IS NOT NULL, id DESC LIMIT 1') ?? null;
}

export function setCurrentSemester(db: Db, id: number): void {
  if (!getSemester(db, id)) throw new UserError('Semester not found.');
  setSetting(db, CURRENT_KEY, String(id));
}

export function getOpenSemester(db: Db): Semester | null {
  return db.get<Semester>('SELECT * FROM semesters WHERE archived_at IS NULL ORDER BY id DESC LIMIT 1') ?? null;
}

/**
 * Creates a semester with its General fund. Any open semester is archived
 * (made read-only). Must be called inside a transaction by the importer.
 */
export function createSemester(db: Db, name: string, openingCents = 0): number {
  const n = requireText(name, 'Semester name');
  const at = nowIso();
  const open = db.all<Semester>('SELECT * FROM semesters WHERE archived_at IS NULL');
  for (const s of open) {
    db.run('UPDATE semesters SET archived_at = ? WHERE id = ?', [at, s.id]);
    audit(db, { semesterId: s.id, entity: 'semester', entityId: s.id, action: 'update', summary: `Archived semester ${s.name}` });
  }
  const id = db.run('INSERT INTO semesters (name, created_at) VALUES (?, ?)', [n, at]).lastId;
  db.run('INSERT INTO funds (semester_id, event_id, name, opening_cents) VALUES (?, NULL, ?, ?)', [id, 'General', openingCents]);
  audit(db, { semesterId: id, entity: 'semester', entityId: id, action: 'create', summary: `Started semester ${n}`, after: { name: n, openingCents } });
  setSetting(db, CURRENT_KEY, String(id));
  return id;
}

export function renameSemester(db: Db, id: number, name: string): void {
  const s = getSemester(db, id);
  if (!s) throw new UserError('Semester not found.');
  const n = requireText(name, 'Semester name');
  if (n === s.name) return;
  db.tx(() => {
    db.run('UPDATE semesters SET name = ? WHERE id = ?', [n, id]);
    audit(db, { semesterId: id, entity: 'semester', entityId: id, action: 'update', summary: `Renamed semester to ${n}`, before: { name: s.name }, after: { name: n } });
  });
}

export function listSections(db: Db, semesterId: number): (Section & { student_count: number })[] {
  return db.all(
    `SELECT sec.*, (SELECT COUNT(*) FROM students st WHERE st.section_id = sec.id AND st.status = 'active') AS student_count
     FROM sections sec WHERE sec.semester_id = ? ORDER BY sec.year_level, sec.name COLLATE NOCASE`,
    [semesterId],
  );
}

export function yearLevels(db: Db, semesterId: number): number[] {
  return db
    .all<{ year_level: number }>('SELECT DISTINCT year_level FROM sections WHERE semester_id = ? ORDER BY year_level', [semesterId])
    .map((r) => r.year_level);
}

export function yearLabel(level: number): string {
  const suffix = level === 1 ? 'st' : level === 2 ? 'nd' : level === 3 ? 'rd' : 'th';
  return `${level}${suffix} year`;
}
