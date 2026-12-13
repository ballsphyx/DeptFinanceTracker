import type { Db, Param } from '../db/db';
import { assertWritable, audit, diff, nowIso, one, requireText, UserError } from './common';
import { formatMoney } from './money';
import type { EventRow, PayStatus, Section, Student, StudentStatus } from './types';

// ---------- sections ----------

export interface SectionInput {
  name: string;
  yearLevel: number;
  repName: string;
}

export function getSection(db: Db, id: number): Section {
  return one<Section>(db, 'SELECT * FROM sections WHERE id = ?', [id], 'Section');
}

function validateSection(db: Db, semesterId: number, input: SectionInput, exceptId?: number) {
  const name = requireText(input.name, 'Section name');
  if (!Number.isInteger(input.yearLevel) || input.yearLevel < 1 || input.yearLevel > 10) {
    throw new UserError('Year level must be a number from 1 to 10.');
  }
  const dupe = db.get<{ id: number }>(
    'SELECT id FROM sections WHERE semester_id = ? AND name = ? COLLATE NOCASE AND id <> ?',
    [semesterId, name, exceptId ?? -1],
  );
  if (dupe) throw new UserError(`There's already a section named ${name}.`);
  return { name, yearLevel: input.yearLevel, repName: input.repName.trim() };
}

export function createSection(db: Db, semesterId: number, input: SectionInput): number {
  assertWritable(db, semesterId);
  const v = validateSection(db, semesterId, input);
  return db.tx(() => {
    const id = db.run(
      'INSERT INTO sections (semester_id, year_level, name, rep_name, created_at) VALUES (?, ?, ?, ?, ?)',
      [semesterId, v.yearLevel, v.name, v.repName, nowIso()],
    ).lastId;
    audit(db, { semesterId, entity: 'section', entityId: id, action: 'create', summary: `Added section ${v.name}`, after: v });
    return id;
  });
}

export function updateSection(db: Db, id: number, input: SectionInput): void {
  const sec = getSection(db, id);
  assertWritable(db, sec.semester_id);
  const v = validateSection(db, sec.semester_id, input, id);
  const d = diff(
    { name: sec.name, year_level: sec.year_level, rep_name: sec.rep_name },
    { name: v.name, year_level: v.yearLevel, rep_name: v.repName },
  );
  if (!d) return;
  db.tx(() => {
    db.run('UPDATE sections SET name = ?, year_level = ?, rep_name = ? WHERE id = ?', [v.name, v.yearLevel, v.repName, id]);
    const what = d.after.rep_name !== undefined && Object.keys(d.after).length === 1
      ? `Changed rep of ${v.name} to ${v.repName || '(none)'}`
      : `Edited section ${v.name}`;
    audit(db, { semesterId: sec.semester_id, entity: 'section', entityId: id, action: 'update', summary: what, ...d });
  });
}

// ---------- students ----------

export interface StudentInput {
  fullName: string;
  sectionId: number;
  studentNo: string;
  status: StudentStatus;
}

export type StudentListItem = Student & { section_name: string; year_level: number };

export interface StudentFilter {
  query?: string;
  sectionId?: number | null;
  yearLevel?: number | null;
  status?: StudentStatus | 'all';
}

export function listStudents(db: Db, semesterId: number, f: StudentFilter = {}): StudentListItem[] {
  const where: string[] = ['st.semester_id = ?'];
  const params: Param[] = [semesterId];
  if (f.query?.trim()) {
    where.push('(st.full_name LIKE ? OR st.student_no LIKE ?)');
    const q = `%${f.query.trim()}%`;
    params.push(q, q);
  }
  if (f.sectionId) {
    where.push('st.section_id = ?');
    params.push(f.sectionId);
  }
  if (f.yearLevel) {
    where.push('sec.year_level = ?');
    params.push(f.yearLevel);
  }
  const status = f.status ?? 'active';
  if (status !== 'all') {
    where.push('st.status = ?');
    params.push(status);
  }
  return db.all<StudentListItem>(
    `SELECT st.*, sec.name AS section_name, sec.year_level
     FROM students st JOIN sections sec ON sec.id = st.section_id
     WHERE ${where.join(' AND ')}
     ORDER BY st.full_name COLLATE NOCASE`,
    params,
  );
}

export function getStudent(db: Db, id: number): StudentListItem {
  return one<StudentListItem>(
    db,
    `SELECT st.*, sec.name AS section_name, sec.year_level
     FROM students st JOIN sections sec ON sec.id = st.section_id WHERE st.id = ?`,
    [id],
    'Student',
  );
}

function validateStudent(db: Db, semesterId: number, input: StudentInput, exceptId?: number) {
  const fullName = requireText(input.fullName, 'Name').replace(/\s+/g, ' ');
  const sec = db.get<Section>('SELECT * FROM sections WHERE id = ? AND semester_id = ?', [input.sectionId, semesterId]);
  if (!sec) throw new UserError('Pick a section.');
  const studentNo = input.studentNo.trim() || null;
  if (studentNo) {
    const dupe = db.get<{ full_name: string }>(
      'SELECT full_name FROM students WHERE semester_id = ? AND student_no = ? AND id <> ?',
      [semesterId, studentNo, exceptId ?? -1],
    );
    if (dupe) throw new UserError(`Student ID ${studentNo} already belongs to ${dupe.full_name}.`);
  }
  return { full_name: fullName, section_id: sec.id, student_no: studentNo, status: input.status };
}

export function createStudent(db: Db, semesterId: number, input: StudentInput): number {
  assertWritable(db, semesterId);
  const v = validateStudent(db, semesterId, input);
  return db.tx(() => {
    const id = db.run(
      'INSERT INTO students (semester_id, section_id, full_name, student_no, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [semesterId, v.section_id, v.full_name, v.student_no, v.status, nowIso()],
    ).lastId;
    audit(db, { semesterId, entity: 'student', entityId: id, action: 'create', summary: `Added student ${v.full_name}`, after: v });
    return id;
  });
}

export function updateStudent(db: Db, id: number, input: StudentInput, reason?: string): void {
  const st = getStudent(db, id);
  assertWritable(db, st.semester_id);
  const v = validateStudent(db, st.semester_id, input, id);
  const d = diff(
    { full_name: st.full_name, section_id: st.section_id, student_no: st.student_no, status: st.status },
    v,
  );
  if (!d) return;
  db.tx(() => {
    db.run('UPDATE students SET full_name = ?, section_id = ?, student_no = ?, status = ? WHERE id = ?', [
      v.full_name,
      v.section_id,
      v.student_no,
      v.status,
      id,
    ]);
    const parts: string[] = [];
    if (d.after.status) parts.push(d.after.status === 'dropped' ? 'marked dropped' : 'reactivated');
    if (d.after.section_id) parts.push(`moved to ${db.get<{ name: string }>('SELECT name FROM sections WHERE id = ?', [v.section_id])?.name}`);
    if (d.after.full_name) parts.push(`renamed from ${st.full_name}`);
    if (d.after.student_no !== undefined) parts.push('student ID changed');
    audit(db, {
      semesterId: st.semester_id,
      entity: 'student',
      entityId: id,
      action: 'update',
      summary: `${v.full_name}: ${parts.join(', ')}`,
      reason,
      ...d,
    });
  });
}

export function setStudentStatus(db: Db, id: number, status: StudentStatus, reason?: string): void {
  const st = getStudent(db, id);
  updateStudent(db, id, { fullName: st.full_name, sectionId: st.section_id, studentNo: st.student_no ?? '', status }, reason);
}

// ---------- per-student event status ----------

export interface StudentEventStatus {
  event: EventRow;
  status: PayStatus;
  paymentId: number | null;
  collectionId: number | null;
  paidAt: string | null;
  source: string | null;
  repName: string | null;
  exemptionId: number | null;
  exemptReason: string | null;
}

export function studentEventStatuses(db: Db, studentId: number): StudentEventStatus[] {
  const st = getStudent(db, studentId);
  const rows = db.all<
    EventRow & {
      payment_id: number | null;
      collection_id: number | null;
      received_at: string | null;
      source: string | null;
      rep_name: string | null;
      exemption_id: number | null;
      exempt_reason: string | null;
    }
  >(
    `SELECT e.*, p.id AS payment_id, c.id AS collection_id, c.received_at, c.source, c.rep_name,
            x.id AS exemption_id, x.reason AS exempt_reason
     FROM events e
     LEFT JOIN payments p ON p.event_id = e.id AND p.student_id = ? AND p.voided_at IS NULL
     LEFT JOIN collections c ON c.id = p.collection_id
     LEFT JOIN exemptions x ON x.event_id = e.id AND x.student_id = ? AND x.voided_at IS NULL
     WHERE e.semester_id = ?
     ORDER BY e.created_at, e.id`,
    [studentId, studentId, st.semester_id],
  );
  return rows.map((r) => ({
    event: {
      id: r.id,
      semester_id: r.semester_id,
      name: r.name,
      amount_cents: r.amount_cents,
      due_date: r.due_date,
      budget_cents: r.budget_cents,
      notes: r.notes,
      created_at: r.created_at,
    },
    status: r.exemption_id ? 'exempt' : r.payment_id ? 'paid' : 'unpaid',
    paymentId: r.payment_id,
    collectionId: r.collection_id,
    paidAt: r.received_at,
    source: r.source,
    repName: r.rep_name,
    exemptionId: r.exemption_id,
    exemptReason: r.exempt_reason,
  }));
}

/** Students of a section with their status for one event. */
export function sectionRoster(
  db: Db,
  eventId: number,
  sectionId: number,
  includeDropped = false,
): (Student & { status_for_event: PayStatus; paid_at: string | null })[] {
  return db.all(
    `SELECT st.*,
       CASE WHEN x.id IS NOT NULL THEN 'exempt' WHEN p.id IS NOT NULL THEN 'paid' ELSE 'unpaid' END AS status_for_event,
       c.received_at AS paid_at
     FROM students st
     LEFT JOIN payments p ON p.student_id = st.id AND p.event_id = ? AND p.voided_at IS NULL
     LEFT JOIN collections c ON c.id = p.collection_id
     LEFT JOIN exemptions x ON x.student_id = st.id AND x.event_id = ? AND x.voided_at IS NULL
     WHERE st.section_id = ? ${includeDropped ? '' : "AND st.status = 'active'"}
     ORDER BY st.full_name COLLATE NOCASE`,
    [eventId, eventId, sectionId],
  );
}

// ---------- exemptions ----------

export function markExempt(db: Db, studentId: number, eventId: number, reason: string): number {
  const st = getStudent(db, studentId);
  assertWritable(db, st.semester_id);
  const r = requireText(reason, 'Reason');
  const ev = one<EventRow>(db, 'SELECT * FROM events WHERE id = ? AND semester_id = ?', [eventId, st.semester_id], 'Event');
  if (db.get('SELECT id FROM payments WHERE student_id = ? AND event_id = ? AND voided_at IS NULL', [studentId, eventId])) {
    throw new UserError(`${st.full_name} already paid for ${ev.name}. Void the payment first if they should be exempt.`);
  }
  if (db.get('SELECT id FROM exemptions WHERE student_id = ? AND event_id = ? AND voided_at IS NULL', [studentId, eventId])) {
    throw new UserError(`${st.full_name} is already exempt from ${ev.name}.`);
  }
  return db.tx(() => {
    const id = db.run('INSERT INTO exemptions (student_id, event_id, reason, created_at) VALUES (?, ?, ?, ?)', [
      studentId,
      eventId,
      r,
      nowIso(),
    ]).lastId;
    audit(db, {
      semesterId: st.semester_id,
      entity: 'exemption',
      entityId: id,
      action: 'create',
      summary: `${st.full_name} exempted from ${ev.name} (${formatMoney(ev.amount_cents)})`,
      reason: r,
      after: { studentId, eventId },
    });
    return id;
  });
}

export function voidExemption(db: Db, exemptionId: number, reason: string): void {
  const x = one<{ id: number; student_id: number; event_id: number; voided_at: string | null }>(
    db,
    'SELECT * FROM exemptions WHERE id = ?',
    [exemptionId],
    'Exemption',
  );
  if (x.voided_at) throw new UserError('This exemption was already removed.');
  const st = getStudent(db, x.student_id);
  assertWritable(db, st.semester_id);
  const r = requireText(reason, 'Reason');
  const ev = one<EventRow>(db, 'SELECT * FROM events WHERE id = ?', [x.event_id], 'Event');
  db.tx(() => {
    db.run('UPDATE exemptions SET voided_at = ?, void_reason = ? WHERE id = ?', [nowIso(), r, exemptionId]);
    audit(db, {
      semesterId: st.semester_id,
      entity: 'exemption',
      entityId: exemptionId,
      action: 'void',
      summary: `Removed exemption of ${st.full_name} from ${ev.name}`,
      reason: r,
    });
  });
}

/** Groups of active students sharing the same name (case-insensitive). */
export function duplicateNames(db: Db, semesterId: number): { full_name: string; count: number }[] {
  return db.all(
    `SELECT full_name, COUNT(*) AS count FROM students WHERE semester_id = ?
     GROUP BY lower(full_name) HAVING COUNT(*) > 1 ORDER BY full_name`,
    [semesterId],
  );
}
