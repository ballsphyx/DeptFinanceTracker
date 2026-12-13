import * as XLSX from 'xlsx';
import type { Db } from '../db/db';
import { placeholders } from './common';
import { listCollections, SOURCE_LABEL } from './collections';
import { listExpenses } from './funds';
import { eventSummaries, overview } from './reports';
import { getSemester, yearLabel } from './semesters';
import { formatDate } from './share';
import type { EventRow } from './types';

const peso = (cents: number) => cents / 100;
const MONEY_FMT = '#,##0.00';

function setWidths(ws: XLSX.WorkSheet, widths: number[]) {
  ws['!cols'] = widths.map((wch) => ({ wch }));
}

function moneyFormat(ws: XLSX.WorkSheet, cols: number[], fromRow: number) {
  const range = XLSX.utils.decode_range(ws['!ref'] ?? 'A1');
  for (let r = fromRow; r <= range.e.r; r++) {
    for (const c of cols) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && cell.t === 'n') cell.z = MONEY_FMT;
    }
  }
}

/**
 * Builds the report workbook: a summary, one sheet per year level in the
 * treasurer's familiar layout (names down, events across), plus the
 * collections and expenses ledgers.
 */
export function buildExportWorkbook(db: Db, semesterId: number, eventIds?: number[]): XLSX.WorkBook {
  const sem = getSemester(db, semesterId);
  const wb = XLSX.utils.book_new();
  const allEvents = db.all<EventRow>('SELECT * FROM events WHERE semester_id = ? ORDER BY created_at, id', [semesterId]);
  const events = eventIds ? allEvents.filter((e) => eventIds.includes(e.id)) : allEvents;
  const summaries = eventSummaries(db, semesterId).filter((s) => events.some((e) => e.id === s.event.id));
  const o = overview(db, semesterId);

  // Summary
  const summary: (string | number)[][] = [
    [`${sem?.name ?? ''} — contributions report`],
    [`Generated ${formatDate(new Date().toISOString().slice(0, 10))}`],
    [],
    ['Total collected', peso(o.collectedCents)],
    ['Cash in hand', peso(o.inHandCents)],
    ['Held by adviser', peso(o.heldByAdviserCents)],
    ['Total spent', peso(o.spentCents)],
    ['Balance', peso(o.balanceCents)],
    [],
    ['Event', 'Amount', 'Students', 'Paid', 'Exempt', 'Unpaid', 'Expected', 'Collected', 'Outstanding', 'Spent', 'Fund balance'],
    ...summaries
      .slice()
      .reverse()
      .map((s) => [
        s.event.name,
        peso(s.event.amount_cents),
        s.activeStudents,
        s.paidCount,
        s.exemptCount,
        s.unpaidCount,
        peso(s.expectedCents),
        peso(s.collectedCents),
        peso(s.outstandingCents),
        peso(s.spentCents),
        peso(s.balanceCents),
      ]),
  ];
  const wsSum = XLSX.utils.aoa_to_sheet(summary);
  setWidths(wsSum, [26, 12, 10, 8, 8, 8, 12, 12, 12, 12, 13]);
  moneyFormat(wsSum, [1], 3);
  moneyFormat(wsSum, [1, 6, 7, 8, 9, 10], 10);
  XLSX.utils.book_append_sheet(wb, wsSum, 'Summary');

  // Per year level
  const students = db.all<{ id: number; full_name: string; student_no: string | null; status: string; section_name: string; year_level: number }>(
    `SELECT st.id, st.full_name, st.student_no, st.status, sec.name AS section_name, sec.year_level
     FROM students st JOIN sections sec ON sec.id = st.section_id
     WHERE st.semester_id = ? ORDER BY sec.year_level, sec.name COLLATE NOCASE, st.full_name COLLATE NOCASE`,
    [semesterId],
  );
  const status = new Map<string, 'PAID' | 'EXEMPT'>();
  if (events.length) {
    const ph = placeholders(events.length);
    const ids = events.map((e) => e.id);
    for (const p of db.all<{ student_id: number; event_id: number }>(
      `SELECT student_id, event_id FROM payments WHERE voided_at IS NULL AND event_id IN (${ph})`,
      ids,
    )) {
      status.set(`${p.student_id}:${p.event_id}`, 'PAID');
    }
    for (const x of db.all<{ student_id: number; event_id: number }>(
      `SELECT student_id, event_id FROM exemptions WHERE voided_at IS NULL AND event_id IN (${ph})`,
      ids,
    )) {
      status.set(`${x.student_id}:${x.event_id}`, 'EXEMPT');
    }
  }
  const levels = [...new Set(students.map((s) => s.year_level))];
  for (const level of levels) {
    const rows: (string | number)[][] = [
      ['Name', 'Section', 'Student ID', 'Status', ...events.map((e) => `${e.name} (${peso(e.amount_cents)})`)],
    ];
    for (const s of students.filter((x) => x.year_level === level)) {
      rows.push([
        s.full_name,
        s.section_name,
        s.student_no ?? '',
        s.status === 'dropped' ? 'Dropped' : 'Active',
        ...events.map((e) => status.get(`${s.id}:${e.id}`) ?? ''),
      ]);
    }
    const ws = XLSX.utils.aoa_to_sheet(rows);
    setWidths(ws, [30, 12, 14, 9, ...events.map((e) => Math.max(12, e.name.length + 8))]);
    ws['!freeze'] = { xSplit: 1, ySplit: 1 };
    XLSX.utils.book_append_sheet(wb, ws, yearLabel(level).replace(/^./, (c) => c.toUpperCase()));
  }

  // Collections ledger
  const cols = listCollections(db, semesterId).filter((c) => events.some((e) => e.id === c.event_id));
  const wsCol = XLSX.utils.aoa_to_sheet([
    ['Date', 'Event', 'Type', 'Section', 'Rep', 'Students', 'Expected', 'Received', 'Note'],
    ...cols.map((c) => [
      c.received_at,
      c.event_name,
      SOURCE_LABEL[c.source],
      c.section_name ?? '',
      c.rep_name ?? '',
      c.source === 'rep' || c.source === 'imported' ? c.student_count : c.first_student ?? '',
      peso(c.expected_cents),
      peso(c.amount_cents),
      c.note,
    ]),
  ]);
  setWidths(wsCol, [11, 20, 18, 12, 18, 18, 11, 11, 30]);
  moneyFormat(wsCol, [6, 7], 1);
  XLSX.utils.book_append_sheet(wb, wsCol, 'Collections');

  // Expenses ledger
  const ex = listExpenses(db, semesterId);
  const wsEx = XLSX.utils.aoa_to_sheet([
    ['Date', 'Fund', 'Description', 'Paid to', 'Amount'],
    ...ex.map((x) => [x.spent_at, x.fund_name, x.description, x.payee, peso(x.amount_cents)]),
  ]);
  setWidths(wsEx, [11, 20, 32, 20, 12]);
  moneyFormat(wsEx, [4], 1);
  XLSX.utils.book_append_sheet(wb, wsEx, 'Expenses');

  return wb;
}

export function workbookToBase64(wb: XLSX.WorkBook): string {
  return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
}
