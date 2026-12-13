import type { Db, Param } from '../db/db';
import { heldByAdviserTotal } from './adviser';
import { listFundSummaries } from './funds';
import type { AuditEntry, EventRow } from './types';

export interface Overview {
  openingCents: number;
  collectedCents: number;
  heldByAdviserCents: number;
  spentCents: number;
  inHandCents: number;
  balanceCents: number;
  activeStudents: number;
  eventCount: number;
}

export function overview(db: Db, semesterId: number): Overview {
  const n = (sql: string, p: Param[] = [semesterId]) => db.get<{ v: number | null }>(sql, p)?.v ?? 0;
  const opening = n('SELECT SUM(opening_cents) AS v FROM funds WHERE semester_id = ?');
  const collected = n('SELECT SUM(amount_cents) AS v FROM collections WHERE semester_id = ? AND voided_at IS NULL');
  const spent = n('SELECT SUM(amount_cents) AS v FROM expenses WHERE semester_id = ? AND voided_at IS NULL');
  const held = heldByAdviserTotal(db, semesterId);
  return {
    openingCents: opening,
    collectedCents: collected,
    heldByAdviserCents: held,
    spentCents: spent,
    inHandCents: opening + collected - held - spent,
    balanceCents: opening + collected - spent,
    activeStudents: n("SELECT COUNT(*) AS v FROM students WHERE semester_id = ? AND status = 'active'"),
    eventCount: n('SELECT COUNT(*) AS v FROM events WHERE semester_id = ?'),
  };
}

export interface EventSummary {
  event: EventRow;
  fundId: number;
  activeStudents: number;
  paidCount: number;
  exemptCount: number;
  unpaidCount: number;
  expectedCents: number;
  collectedCents: number;
  outstandingCents: number;
  spentCents: number;
  lentOutCents: number;
  borrowedCents: number;
  balanceCents: number;
}

export function eventSummaries(db: Db, semesterId: number): EventSummary[] {
  const events = db.all<
    EventRow & { active: number; paid: number; exempt: number }
  >(
    `SELECT e.*,
       (SELECT COUNT(*) FROM students st WHERE st.semester_id = e.semester_id AND st.status = 'active') AS active,
       (SELECT COUNT(*) FROM payments p JOIN students st ON st.id = p.student_id
          WHERE p.event_id = e.id AND p.voided_at IS NULL AND st.status = 'active'
            AND NOT EXISTS (SELECT 1 FROM exemptions x WHERE x.student_id = st.id AND x.event_id = e.id AND x.voided_at IS NULL)) AS paid,
       (SELECT COUNT(*) FROM exemptions x JOIN students st ON st.id = x.student_id
          WHERE x.event_id = e.id AND x.voided_at IS NULL AND st.status = 'active') AS exempt
     FROM events e WHERE e.semester_id = ? ORDER BY e.created_at DESC, e.id DESC`,
    [semesterId],
  );
  const funds = new Map(listFundSummaries(db, semesterId).filter((f) => f.event_id).map((f) => [f.event_id as number, f]));
  return events.map((e) => {
    const f = funds.get(e.id);
    const unpaid = Math.max(e.active - e.paid - e.exempt, 0);
    const { active, paid, exempt, ...event } = e;
    return {
      event,
      fundId: f?.id ?? 0,
      activeStudents: active,
      paidCount: paid,
      exemptCount: exempt,
      unpaidCount: unpaid,
      expectedCents: (active - exempt) * e.amount_cents,
      collectedCents: f?.collected_cents ?? 0,
      outstandingCents: unpaid * e.amount_cents,
      spentCents: f?.spent_cents ?? 0,
      lentOutCents: f?.lent_out_cents ?? 0,
      borrowedCents: f?.borrowed_cents ?? 0,
      balanceCents: f?.balance_cents ?? 0,
    };
  });
}

export function eventSummary(db: Db, eventId: number): EventSummary | undefined {
  const sem = db.get<{ semester_id: number }>('SELECT semester_id FROM events WHERE id = ?', [eventId]);
  if (!sem) return undefined;
  return eventSummaries(db, sem.semester_id).find((s) => s.event.id === eventId);
}

export interface SectionProgress {
  sectionId: number;
  sectionName: string;
  yearLevel: number;
  repName: string;
  active: number;
  paid: number;
  exempt: number;
  unpaid: number;
  collectedCents: number;
}

export function sectionProgress(db: Db, eventId: number): SectionProgress[] {
  const rows = db.all<{
    id: number;
    name: string;
    year_level: number;
    rep_name: string;
    active: number;
    paid: number;
    exempt: number;
    collected: number;
  }>(
    `SELECT sec.id, sec.name, sec.year_level, sec.rep_name,
       (SELECT COUNT(*) FROM students st WHERE st.section_id = sec.id AND st.status = 'active') AS active,
       (SELECT COUNT(*) FROM payments p JOIN students st ON st.id = p.student_id
          WHERE st.section_id = sec.id AND st.status = 'active' AND p.event_id = ?1 AND p.voided_at IS NULL) AS paid,
       (SELECT COUNT(*) FROM exemptions x JOIN students st ON st.id = x.student_id
          WHERE st.section_id = sec.id AND st.status = 'active' AND x.event_id = ?1 AND x.voided_at IS NULL) AS exempt,
       COALESCE((SELECT SUM(c.amount_cents) FROM collections c
          WHERE c.section_id = sec.id AND c.event_id = ?1 AND c.voided_at IS NULL), 0) AS collected
     FROM sections sec
     WHERE sec.semester_id = (SELECT semester_id FROM events WHERE id = ?1)
     ORDER BY sec.year_level, sec.name COLLATE NOCASE`,
    [eventId],
  );
  return rows.map((r) => ({
    sectionId: r.id,
    sectionName: r.name,
    yearLevel: r.year_level,
    repName: r.rep_name,
    active: r.active,
    paid: r.paid,
    exempt: r.exempt,
    unpaid: Math.max(r.active - r.paid - r.exempt, 0),
    collectedCents: r.collected,
  }));
}

export interface UnpaidStudent {
  id: number;
  full_name: string;
  student_no: string | null;
  section_id: number;
  section_name: string;
  year_level: number;
}

export function unpaidStudents(db: Db, eventId: number, sectionId?: number): UnpaidStudent[] {
  const params: Param[] = [eventId, eventId, eventId];
  let extra = '';
  if (sectionId) {
    extra = ' AND st.section_id = ?';
    params.push(sectionId);
  }
  return db.all<UnpaidStudent>(
    `SELECT st.id, st.full_name, st.student_no, st.section_id, sec.name AS section_name, sec.year_level
     FROM students st JOIN sections sec ON sec.id = st.section_id
     WHERE st.status = 'active'
       AND st.semester_id = (SELECT semester_id FROM events WHERE id = ?)
       AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.student_id = st.id AND p.event_id = ? AND p.voided_at IS NULL)
       AND NOT EXISTS (SELECT 1 FROM exemptions x WHERE x.student_id = st.id AND x.event_id = ? AND x.voided_at IS NULL)
       ${extra}
     ORDER BY sec.year_level, sec.name COLLATE NOCASE, st.full_name COLLATE NOCASE`,
    params,
  );
}

export interface RepSummary {
  sectionId: number;
  sectionName: string;
  yearLevel: number;
  repName: string;
  remittanceCount: number;
  totalCents: number;
  mismatchCount: number;
  lastRemittance: string | null;
  byEvent: { eventId: number; eventName: string; totalCents: number; count: number }[];
}

export function repSummaries(db: Db, semesterId: number): RepSummary[] {
  const sections = db.all<{ id: number; name: string; year_level: number; rep_name: string }>(
    'SELECT id, name, year_level, rep_name FROM sections WHERE semester_id = ? ORDER BY year_level, name COLLATE NOCASE',
    [semesterId],
  );
  const rows = db.all<{ section_id: number; event_id: number; event_name: string; total: number; count: number; mismatches: number; last: string }>(
    `SELECT c.section_id, c.event_id, e.name AS event_name, SUM(c.amount_cents) AS total, COUNT(*) AS count,
       SUM(CASE WHEN c.amount_cents <> c.expected_cents THEN 1 ELSE 0 END) AS mismatches, MAX(c.received_at) AS last
     FROM collections c JOIN events e ON e.id = c.event_id
     WHERE c.semester_id = ? AND c.source = 'rep' AND c.voided_at IS NULL
     GROUP BY c.section_id, c.event_id ORDER BY e.created_at`,
    [semesterId],
  );
  return sections.map((s) => {
    const mine = rows.filter((r) => r.section_id === s.id);
    return {
      sectionId: s.id,
      sectionName: s.name,
      yearLevel: s.year_level,
      repName: s.rep_name,
      remittanceCount: mine.reduce((a, r) => a + r.count, 0),
      totalCents: mine.reduce((a, r) => a + r.total, 0),
      mismatchCount: mine.reduce((a, r) => a + r.mismatches, 0),
      lastRemittance: mine.reduce<string | null>((a, r) => (!a || r.last > a ? r.last : a), null),
      byEvent: mine.map((r) => ({ eventId: r.event_id, eventName: r.event_name, totalCents: r.total, count: r.count })),
    };
  });
}

// ---------- history ----------

export interface HistoryFilter {
  semesterId?: number;
  entity?: string;
  entityId?: number;
  limit?: number;
}

export function listHistory(db: Db, f: HistoryFilter): AuditEntry[] {
  const where: string[] = [];
  const params: Param[] = [];
  if (f.semesterId) {
    where.push('semester_id = ?');
    params.push(f.semesterId);
  }
  if (f.entity) {
    where.push('entity = ?');
    params.push(f.entity);
  }
  if (f.entityId) {
    where.push('entity_id = ?');
    params.push(f.entityId);
  }
  params.push(f.limit ?? 200);
  return db.all<AuditEntry>(
    `SELECT * FROM audit_log ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ?`,
    params,
  );
}

/** Everything that touched one student: their own edits, payments and exemptions. */
export function studentHistory(db: Db, studentId: number): AuditEntry[] {
  return db.all<AuditEntry>(
    `SELECT * FROM audit_log WHERE
       (entity = 'student' AND entity_id = ?1)
       OR (entity = 'exemption' AND entity_id IN (SELECT id FROM exemptions WHERE student_id = ?1))
       OR (entity = 'collection' AND entity_id IN (SELECT collection_id FROM payments WHERE student_id = ?1))
     ORDER BY id DESC LIMIT 100`,
    [studentId],
  );
}
