import type { Db } from '../db/db';
import { assertWritable, audit, diff, isIsoDate, nowIso, one, requireAmount, requireText, UserError } from './common';
import { formatMoney } from './money';
import type { EventRow, Fund } from './types';

export interface EventInput {
  name: string;
  amountCents: number;
  dueDate: string | null;
  budgetCents: number | null;
  notes: string;
}

function validate(input: EventInput) {
  const name = requireText(input.name, 'Event name');
  requireAmount(input.amountCents, 'Contribution amount');
  if (input.dueDate && !isIsoDate(input.dueDate)) throw new UserError('Deadline is not a valid date.');
  if (input.budgetCents !== null) requireAmount(input.budgetCents, 'Budget', true);
  return {
    name,
    amount_cents: input.amountCents,
    due_date: input.dueDate || null,
    budget_cents: input.budgetCents,
    notes: input.notes.trim(),
  };
}

export function getEvent(db: Db, id: number): EventRow {
  return one<EventRow>(db, 'SELECT * FROM events WHERE id = ?', [id], 'Event');
}

export function listEventRows(db: Db, semesterId: number): EventRow[] {
  return db.all<EventRow>('SELECT * FROM events WHERE semester_id = ? ORDER BY created_at DESC, id DESC', [semesterId]);
}

export function getEventFund(db: Db, eventId: number): Fund {
  return one<Fund>(db, 'SELECT * FROM funds WHERE event_id = ?', [eventId], 'Fund');
}

export function createEvent(db: Db, semesterId: number, input: EventInput): number {
  assertWritable(db, semesterId);
  const v = validate(input);
  const dupe = db.get('SELECT id FROM events WHERE semester_id = ? AND name = ? COLLATE NOCASE', [semesterId, v.name]);
  if (dupe) throw new UserError(`There's already an event named ${v.name}.`);
  return db.tx(() => {
    const id = db.run(
      'INSERT INTO events (semester_id, name, amount_cents, due_date, budget_cents, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [semesterId, v.name, v.amount_cents, v.due_date, v.budget_cents, v.notes, nowIso()],
    ).lastId;
    db.run('INSERT INTO funds (semester_id, event_id, name, opening_cents) VALUES (?, ?, ?, 0)', [semesterId, id, v.name]);
    audit(db, {
      semesterId,
      entity: 'event',
      entityId: id,
      action: 'create',
      summary: `Created event ${v.name} (${formatMoney(v.amount_cents)} each)`,
      after: v,
    });
    return id;
  });
}

export function updateEvent(db: Db, id: number, input: EventInput, reason?: string): void {
  const ev = getEvent(db, id);
  assertWritable(db, ev.semester_id);
  const v = validate(input);
  const dupe = db.get('SELECT id FROM events WHERE semester_id = ? AND name = ? COLLATE NOCASE AND id <> ?', [
    ev.semester_id,
    v.name,
    id,
  ]);
  if (dupe) throw new UserError(`There's already an event named ${v.name}.`);
  const d = diff(
    { name: ev.name, amount_cents: ev.amount_cents, due_date: ev.due_date, budget_cents: ev.budget_cents, notes: ev.notes },
    v,
  );
  if (!d) return;
  if (d.after.amount_cents !== undefined) {
    const paid = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM payments WHERE event_id = ? AND voided_at IS NULL', [id])?.n ?? 0;
    if (paid > 0 && !reason?.trim()) {
      throw new UserError('Students have already paid for this event. Give a reason for changing the amount.');
    }
  }
  db.tx(() => {
    db.run('UPDATE events SET name = ?, amount_cents = ?, due_date = ?, budget_cents = ?, notes = ? WHERE id = ?', [
      v.name,
      v.amount_cents,
      v.due_date,
      v.budget_cents,
      v.notes,
      id,
    ]);
    if (d.after.name) db.run('UPDATE funds SET name = ? WHERE event_id = ?', [v.name, id]);
    audit(db, { semesterId: ev.semester_id, entity: 'event', entityId: id, action: 'update', summary: `Edited event ${v.name}`, reason, ...d });
  });
}
