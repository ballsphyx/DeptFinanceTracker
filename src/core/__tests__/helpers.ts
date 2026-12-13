/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';
import { makeDb, type Db, type Param } from '../../db/db';
import { migrate } from '../../db/migrations';
import { createSemester } from '../semesters';
import { createSection, createStudent } from '../students';
import { createEvent } from '../events';

export function testDb(): Db {
  const raw = new DatabaseSync(':memory:');
  const db = makeDb({
    run: (sql, params) => {
      const r = raw.prepare(sql).run(...(params as Param[]));
      return { lastId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    all: <T,>(sql: string, params: Param[]) => raw.prepare(sql).all(...params) as T[],
    get: <T,>(sql: string, params: Param[]) => raw.prepare(sql).get(...params) as T | undefined,
    exec: (sql) => raw.exec(sql),
  });
  migrate(db);
  return db;
}

/** One semester, two sections of 3 students each, one ₱100 event. */
export function seed(db: Db) {
  const semesterId = db.tx(() => createSemester(db, '2nd Sem 2026–27'));
  const secA = createSection(db, semesterId, { name: 'BSIT 2-A', yearLevel: 2, repName: 'Juan Cruz' });
  const secB = createSection(db, semesterId, { name: 'BSIT 1-A', yearLevel: 1, repName: 'Ana Reyes' });
  const a = ['Abad, Maria', 'Bautista, Carlo', 'Castro, Liza'].map((n) =>
    createStudent(db, semesterId, { fullName: n, sectionId: secA, studentNo: '', status: 'active' }),
  );
  const b = ['Dela Cruz, Ana', 'Esguerra, Ben', 'Flores, Mark'].map((n) =>
    createStudent(db, semesterId, { fullName: n, sectionId: secB, studentNo: '', status: 'active' }),
  );
  const eventId = createEvent(db, semesterId, { name: 'Sportsfest', amountCents: 10000, dueDate: null, budgetCents: 20000, notes: '' });
  return { semesterId, secA, secB, a, b, eventId };
}
