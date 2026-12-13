import type { Db } from '../db/db';
import { assertWritable, audit, nowIso, one, requireDate, requireText, UserError } from './common';
import { formatMoney } from './money';
import type { Turnover } from './types';

export interface HeldPayment {
  collection_id: number;
  received_at: string;
  amount_cents: number;
  event_name: string;
  student_name: string;
  section_name: string | null;
}

/** Payments made to the adviser that haven't been handed to the treasurer yet. */
export function listHeldByAdviser(db: Db, semesterId: number): HeldPayment[] {
  return db.all<HeldPayment>(
    `SELECT c.id AS collection_id, c.received_at, c.amount_cents, e.name AS event_name,
       (SELECT st.full_name FROM payments p JOIN students st ON st.id = p.student_id WHERE p.collection_id = c.id LIMIT 1) AS student_name,
       sec.name AS section_name
     FROM collections c
     JOIN events e ON e.id = c.event_id
     LEFT JOIN sections sec ON sec.id = c.section_id
     WHERE c.semester_id = ? AND c.source = 'adviser' AND c.voided_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM turnover_items ti JOIN turnovers t ON t.id = ti.turnover_id
                       WHERE ti.collection_id = c.id AND t.voided_at IS NULL)
     ORDER BY c.received_at, c.id`,
    [semesterId],
  );
}

export interface TurnoverInput {
  collectionIds: number[];
  receivedAt: string;
  note: string;
}

export function recordTurnover(db: Db, semesterId: number, input: TurnoverInput): number {
  assertWritable(db, semesterId);
  requireDate(input.receivedAt, 'Date received');
  const ids = [...new Set(input.collectionIds)];
  if (!ids.length) throw new UserError('Pick at least one payment the adviser handed over.');
  const held = listHeldByAdviser(db, semesterId).filter((h) => ids.includes(h.collection_id));
  if (held.length !== ids.length) throw new UserError('Some of the picked payments were already turned over or voided.');
  const amount = held.reduce((s, h) => s + h.amount_cents, 0);
  return db.tx(() => {
    const id = db.run(
      'INSERT INTO turnovers (semester_id, received_at, amount_cents, note, created_at) VALUES (?, ?, ?, ?, ?)',
      [semesterId, input.receivedAt, amount, input.note.trim(), nowIso()],
    ).lastId;
    for (const cid of ids) db.run('INSERT INTO turnover_items (turnover_id, collection_id) VALUES (?, ?)', [id, cid]);
    audit(db, {
      semesterId,
      entity: 'turnover',
      entityId: id,
      action: 'create',
      summary: `Adviser turned over ${formatMoney(amount)} (${ids.length} payment${ids.length === 1 ? '' : 's'})`,
      after: { collectionIds: ids, amountCents: amount, receivedAt: input.receivedAt },
    });
    return id;
  });
}

export function listTurnovers(db: Db, semesterId: number, includeVoided = false): (Turnover & { item_count: number })[] {
  return db.all(
    `SELECT t.*, (SELECT COUNT(*) FROM turnover_items ti WHERE ti.turnover_id = t.id) AS item_count
     FROM turnovers t WHERE t.semester_id = ? ${includeVoided ? '' : 'AND t.voided_at IS NULL'}
     ORDER BY t.received_at DESC, t.id DESC`,
    [semesterId],
  );
}

export function getTurnover(db: Db, id: number): { turnover: Turnover; items: HeldPayment[] } {
  const turnover = one<Turnover>(db, 'SELECT * FROM turnovers WHERE id = ?', [id], 'Turnover');
  const items = db.all<HeldPayment>(
    `SELECT c.id AS collection_id, c.received_at, c.amount_cents, e.name AS event_name,
       (SELECT st.full_name FROM payments p JOIN students st ON st.id = p.student_id WHERE p.collection_id = c.id LIMIT 1) AS student_name,
       sec.name AS section_name
     FROM turnover_items ti JOIN collections c ON c.id = ti.collection_id
     JOIN events e ON e.id = c.event_id LEFT JOIN sections sec ON sec.id = c.section_id
     WHERE ti.turnover_id = ? ORDER BY c.received_at`,
    [id],
  );
  return { turnover, items };
}

export function voidTurnover(db: Db, id: number, reason: string): void {
  const { turnover: t } = getTurnover(db, id);
  assertWritable(db, t.semester_id);
  if (t.voided_at) throw new UserError('Already voided.');
  const r = requireText(reason, 'Reason');
  db.tx(() => {
    db.run('UPDATE turnovers SET voided_at = ?, void_reason = ? WHERE id = ?', [nowIso(), r, id]);
    audit(db, {
      semesterId: t.semester_id,
      entity: 'turnover',
      entityId: id,
      action: 'void',
      summary: `Voided adviser turnover of ${formatMoney(t.amount_cents)}`,
      reason: r,
    });
  });
}

export function heldByAdviserTotal(db: Db, semesterId: number): number {
  return listHeldByAdviser(db, semesterId).reduce((s, h) => s + h.amount_cents, 0);
}

