import type { Db, Param } from '../db/db';
import {
  assertWritable,
  audit,
  diff,
  nowIso,
  one,
  placeholders,
  requireAmount,
  requireDate,
  requireText,
  UserError,
} from './common';
import { getEvent } from './events';
import { formatMoney } from './money';
import { getSection, getStudent } from './students';
import type { Attachment, Collection, CollectionSource } from './types';

export const SOURCE_LABEL: Record<CollectionSource, string> = {
  rep: 'Rep remittance',
  direct: 'Paid to treasurer',
  adviser: 'Paid via adviser',
  imported: 'Imported from Excel',
};

function insertCollection(
  db: Db,
  c: Omit<Collection, 'id' | 'created_at' | 'voided_at' | 'void_reason'>,
): number {
  return db.run(
    `INSERT INTO collections (semester_id, event_id, source, section_id, rep_name, received_at, amount_cents, expected_cents, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [c.semester_id, c.event_id, c.source, c.section_id, c.rep_name, c.received_at, c.amount_cents, c.expected_cents, c.note, nowIso()],
  ).lastId;
}

function assertPayable(db: Db, studentIds: number[], eventId: number) {
  if (studentIds.length === 0) return;
  const ph = placeholders(studentIds.length);
  const paid = db.all<{ full_name: string }>(
    `SELECT st.full_name FROM payments p JOIN students st ON st.id = p.student_id
     WHERE p.event_id = ? AND p.voided_at IS NULL AND p.student_id IN (${ph})`,
    [eventId, ...studentIds],
  );
  if (paid.length) throw new UserError(`Already paid: ${paid.map((p) => p.full_name).join(', ')}.`);
  const exempt = db.all<{ full_name: string }>(
    `SELECT st.full_name FROM exemptions x JOIN students st ON st.id = x.student_id
     WHERE x.event_id = ? AND x.voided_at IS NULL AND x.student_id IN (${ph})`,
    [eventId, ...studentIds],
  );
  if (exempt.length) throw new UserError(`Exempt from this event: ${exempt.map((p) => p.full_name).join(', ')}.`);
}

function attach(db: Db, ownerType: Attachment['owner_type'], ownerId: number, fileNames: string[]) {
  for (const f of fileNames) {
    db.run('INSERT INTO attachments (owner_type, owner_id, file_name, created_at) VALUES (?, ?, ?, ?)', [ownerType, ownerId, f, nowIso()]);
  }
}

// ---------- rep remittance ----------

export interface RemittanceInput {
  eventId: number;
  sectionId: number;
  studentIds: number[];
  amountCents: number;
  receivedAt: string;
  note: string;
  photos: string[];
}

export function recordRemittance(db: Db, input: RemittanceInput): number {
  const ev = getEvent(db, input.eventId);
  assertWritable(db, ev.semester_id);
  const sec = getSection(db, input.sectionId);
  if (sec.semester_id !== ev.semester_id) throw new UserError('Section and event are from different semesters.');
  const ids = [...new Set(input.studentIds)];
  if (ids.length === 0) throw new UserError('Tick at least one student.');
  requireAmount(input.amountCents, 'Amount received', true);
  requireDate(input.receivedAt, 'Date received');
  const inSection = db.all<{ id: number }>(
    `SELECT id FROM students WHERE section_id = ? AND id IN (${placeholders(ids.length)})`,
    [sec.id, ...ids],
  );
  if (inSection.length !== ids.length) throw new UserError('Some ticked students are not in this section.');
  assertPayable(db, ids, ev.id);
  const expected = ids.length * ev.amount_cents;
  const note = input.note.trim();
  if (expected !== input.amountCents && !note) {
    throw new UserError(
      `The amount received (${formatMoney(input.amountCents)}) doesn't match the expected ${formatMoney(expected)}. Add a note explaining the difference.`,
    );
  }
  return db.tx(() => {
    const id = insertCollection(db, {
      semester_id: ev.semester_id,
      event_id: ev.id,
      source: 'rep',
      section_id: sec.id,
      rep_name: sec.rep_name || null,
      received_at: input.receivedAt,
      amount_cents: input.amountCents,
      expected_cents: expected,
      note,
    });
    const at = nowIso();
    for (const sid of ids) {
      db.run('INSERT INTO payments (collection_id, student_id, event_id, amount_cents, created_at) VALUES (?, ?, ?, ?, ?)', [
        id,
        sid,
        ev.id,
        ev.amount_cents,
        at,
      ]);
    }
    attach(db, 'collection', id, input.photos);
    audit(db, {
      semesterId: ev.semester_id,
      entity: 'collection',
      entityId: id,
      action: 'create',
      summary: `${sec.name} remitted ${formatMoney(input.amountCents)} for ${ev.name} (${ids.length} students${sec.rep_name ? `, rep ${sec.rep_name}` : ''})`,
      after: { studentIds: ids, amountCents: input.amountCents, expectedCents: expected, receivedAt: input.receivedAt, note },
    });
    return id;
  });
}

// ---------- single payment (direct to treasurer or via adviser) ----------

export interface DirectPaymentInput {
  eventId: number;
  studentId: number;
  receivedBy: 'treasurer' | 'adviser';
  receivedAt: string;
  note: string;
}

export function recordDirectPayment(db: Db, input: DirectPaymentInput): number {
  const ev = getEvent(db, input.eventId);
  assertWritable(db, ev.semester_id);
  const st = getStudent(db, input.studentId);
  if (st.semester_id !== ev.semester_id) throw new UserError('Student and event are from different semesters.');
  requireDate(input.receivedAt, 'Date received');
  assertPayable(db, [st.id], ev.id);
  const source: CollectionSource = input.receivedBy === 'adviser' ? 'adviser' : 'direct';
  return db.tx(() => {
    const id = insertCollection(db, {
      semester_id: ev.semester_id,
      event_id: ev.id,
      source,
      section_id: st.section_id,
      rep_name: null,
      received_at: input.receivedAt,
      amount_cents: ev.amount_cents,
      expected_cents: ev.amount_cents,
      note: input.note.trim(),
    });
    db.run('INSERT INTO payments (collection_id, student_id, event_id, amount_cents, created_at) VALUES (?, ?, ?, ?, ?)', [
      id,
      st.id,
      ev.id,
      ev.amount_cents,
      nowIso(),
    ]);
    audit(db, {
      semesterId: ev.semester_id,
      entity: 'collection',
      entityId: id,
      action: 'create',
      summary: `${st.full_name} paid ${formatMoney(ev.amount_cents)} for ${ev.name} ${source === 'adviser' ? 'via the adviser' : 'directly'}`,
      after: { studentId: st.id, receivedAt: input.receivedAt },
    });
    return id;
  });
}

// ---------- reading ----------

export type CollectionListItem = Collection & {
  event_name: string;
  section_name: string | null;
  student_count: number;
  first_student: string | null;
  turned_over: number;
};

export interface CollectionFilter {
  eventId?: number;
  sectionId?: number;
  source?: CollectionSource;
  includeVoided?: boolean;
}

export function listCollections(db: Db, semesterId: number, f: CollectionFilter = {}): CollectionListItem[] {
  const where = ['c.semester_id = ?'];
  const params: Param[] = [semesterId];
  if (f.eventId) {
    where.push('c.event_id = ?');
    params.push(f.eventId);
  }
  if (f.sectionId) {
    where.push('c.section_id = ?');
    params.push(f.sectionId);
  }
  if (f.source) {
    where.push('c.source = ?');
    params.push(f.source);
  }
  if (!f.includeVoided) where.push('c.voided_at IS NULL');
  return db.all<CollectionListItem>(
    `SELECT c.*, e.name AS event_name, sec.name AS section_name,
       (SELECT COUNT(*) FROM payments p WHERE p.collection_id = c.id AND p.voided_at IS NULL) AS student_count,
       (SELECT st.full_name FROM payments p JOIN students st ON st.id = p.student_id WHERE p.collection_id = c.id LIMIT 1) AS first_student,
       EXISTS (SELECT 1 FROM turnover_items ti JOIN turnovers t ON t.id = ti.turnover_id
               WHERE ti.collection_id = c.id AND t.voided_at IS NULL) AS turned_over
     FROM collections c
     JOIN events e ON e.id = c.event_id
     LEFT JOIN sections sec ON sec.id = c.section_id
     WHERE ${where.join(' AND ')}
     ORDER BY c.received_at DESC, c.id DESC`,
    params,
  );
}

export interface CollectionDetail {
  collection: CollectionListItem;
  payments: { id: number; student_id: number; full_name: string; student_no: string | null; amount_cents: number; voided_at: string | null; void_reason: string | null }[];
  attachments: Attachment[];
  turnoverId: number | null;
}

export function getCollection(db: Db, id: number): CollectionDetail {
  const c = db.get<CollectionListItem>(
    `SELECT c.*, e.name AS event_name, sec.name AS section_name,
       (SELECT COUNT(*) FROM payments p WHERE p.collection_id = c.id AND p.voided_at IS NULL) AS student_count,
       NULL AS first_student,
       EXISTS (SELECT 1 FROM turnover_items ti JOIN turnovers t ON t.id = ti.turnover_id
               WHERE ti.collection_id = c.id AND t.voided_at IS NULL) AS turned_over
     FROM collections c JOIN events e ON e.id = c.event_id LEFT JOIN sections sec ON sec.id = c.section_id
     WHERE c.id = ?`,
    [id],
  );
  if (!c) throw new UserError('Collection not found.');
  const payments = db.all<CollectionDetail['payments'][number]>(
    `SELECT p.id, p.student_id, st.full_name, st.student_no, p.amount_cents, p.voided_at, p.void_reason
     FROM payments p JOIN students st ON st.id = p.student_id
     WHERE p.collection_id = ? ORDER BY p.voided_at IS NOT NULL, st.full_name COLLATE NOCASE`,
    [id],
  );
  const attachments = listAttachments(db, 'collection', id);
  const t = db.get<{ id: number }>(
    'SELECT t.id FROM turnover_items ti JOIN turnovers t ON t.id = ti.turnover_id WHERE ti.collection_id = ? AND t.voided_at IS NULL',
    [id],
  );
  return { collection: c, payments, attachments, turnoverId: t?.id ?? null };
}

export function listAttachments(db: Db, ownerType: Attachment['owner_type'], ownerId: number): Attachment[] {
  return db.all<Attachment>('SELECT * FROM attachments WHERE owner_type = ? AND owner_id = ? ORDER BY id', [ownerType, ownerId]);
}

// ---------- editing and voiding ----------

export function addAttachments(db: Db, ownerType: Attachment['owner_type'], ownerId: number, fileNames: string[]): void {
  const table = ownerType === 'collection' ? 'collections' : 'expenses';
  const row = one<{ semester_id: number }>(db, `SELECT semester_id FROM ${table} WHERE id = ?`, [ownerId], 'Record');
  assertWritable(db, row.semester_id);
  db.tx(() => {
    attach(db, ownerType, ownerId, fileNames);
    audit(db, {
      semesterId: row.semester_id,
      entity: ownerType,
      entityId: ownerId,
      action: 'update',
      summary: `Added ${fileNames.length} photo${fileNames.length === 1 ? '' : 's'}`,
    });
  });
}

export interface CollectionEdit {
  receivedAt: string;
  amountCents: number;
  note: string;
}

export function updateCollection(db: Db, id: number, edit: CollectionEdit, reason: string): void {
  const { collection: c } = getCollection(db, id);
  assertWritable(db, c.semester_id);
  if (c.voided_at) throw new UserError('This collection was voided and can no longer be edited.');
  requireDate(edit.receivedAt, 'Date received');
  requireAmount(edit.amountCents, 'Amount received', true);
  if (c.source !== 'rep' && c.source !== 'imported' && edit.amountCents !== c.amount_cents) {
    throw new UserError('A single payment always equals the event amount. Void it and record it again instead.');
  }
  const d = diff(
    { received_at: c.received_at, amount_cents: c.amount_cents, note: c.note },
    { received_at: edit.receivedAt, amount_cents: edit.amountCents, note: edit.note.trim() },
  );
  if (!d) return;
  if (d.after.amount_cents !== undefined) requireText(reason, 'Reason for changing the amount');
  const note = edit.note.trim();
  if (edit.amountCents !== c.expected_cents && !note) {
    throw new UserError('The amount differs from the expected amount. Add a note explaining the difference.');
  }
  db.tx(() => {
    db.run('UPDATE collections SET received_at = ?, amount_cents = ?, note = ? WHERE id = ?', [edit.receivedAt, edit.amountCents, note, id]);
    audit(db, {
      semesterId: c.semester_id,
      entity: 'collection',
      entityId: id,
      action: 'update',
      summary: `Edited ${c.event_name} collection${c.section_name ? ` from ${c.section_name}` : ''}`,
      reason,
      ...d,
    });
  });
}

export function voidCollection(db: Db, id: number, reason: string): void {
  const { collection: c, turnoverId } = getCollection(db, id);
  assertWritable(db, c.semester_id);
  if (c.voided_at) throw new UserError('Already voided.');
  const r = requireText(reason, 'Reason');
  if (turnoverId) throw new UserError('This payment is part of an adviser turnover. Void the turnover first.');
  const at = nowIso();
  db.tx(() => {
    db.run('UPDATE collections SET voided_at = ?, void_reason = ? WHERE id = ?', [at, r, id]);
    db.run('UPDATE payments SET voided_at = ?, void_reason = ? WHERE collection_id = ? AND voided_at IS NULL', [at, r, id]);
    audit(db, {
      semesterId: c.semester_id,
      entity: 'collection',
      entityId: id,
      action: 'void',
      summary: `Voided ${formatMoney(c.amount_cents)} ${c.event_name} collection${c.section_name ? ` from ${c.section_name}` : ''}`,
      reason: r,
    });
  });
}

/**
 * Removes one student from a remittance (e.g. ticked by mistake). The amount
 * received is unchanged; edit it separately if money was returned.
 */
export function voidPayment(db: Db, paymentId: number, reason: string): void {
  const p = one<{ id: number; collection_id: number; student_id: number; voided_at: string | null }>(
    db,
    'SELECT * FROM payments WHERE id = ?',
    [paymentId],
    'Payment',
  );
  if (p.voided_at) throw new UserError('Already removed.');
  const { collection: c, payments } = getCollection(db, p.collection_id);
  assertWritable(db, c.semester_id);
  const r = requireText(reason, 'Reason');
  const active = payments.filter((x) => !x.voided_at);
  if (active.length === 1) {
    throw new UserError('This is the only student in this collection. Void the whole collection instead.');
  }
  const st = getStudent(db, p.student_id);
  const ev = getEvent(db, c.event_id);
  db.tx(() => {
    db.run('UPDATE payments SET voided_at = ?, void_reason = ? WHERE id = ?', [nowIso(), r, paymentId]);
    db.run('UPDATE collections SET expected_cents = expected_cents - ? WHERE id = ?', [ev.amount_cents, c.id]);
    audit(db, {
      semesterId: c.semester_id,
      entity: 'collection',
      entityId: c.id,
      action: 'update',
      summary: `Removed ${st.full_name} from ${ev.name} collection${c.section_name ? ` of ${c.section_name}` : ''}`,
      reason: r,
    });
  });
}
