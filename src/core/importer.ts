import * as XLSX from 'xlsx';
import type { Db } from '../db/db';
import { audit, nowIso, requireText, todayIso, UserError } from './common';
import { formatMoney, parseMoney } from './money';
import { createSemester } from './semesters';
import type { StudentStatus } from './types';

/**
 * Excel import, in three steps:
 *  1. parseWorkbook: read every sheet and guess what each column holds.
 *  2. buildPlan: apply the (possibly user-corrected) mappings and validate.
 *  3. applyImport: write the plan to the database in one transaction.
 */

export interface ParsedSheet {
  name: string;
  rows: string[][];
  headerRow: number; // -1 when the sheet has no header row
  headers: string[];
}

export interface EventColumn {
  col: number;
  include: boolean;
  name: string;
  amountText: string;
}

export interface SheetMapping {
  sheetName: string;
  include: boolean;
  yearLevel: number | null;
  headerRow: number;
  nameCol: number | null;
  lastNameCol: number | null;
  firstNameCol: number | null;
  middleNameCol: number | null;
  sectionCol: number | null;
  yearCol: number | null;
  statusCol: number | null;
  idCol: number | null;
  /** Used when there's no section column. */
  defaultSection: string;
  eventCols: EventColumn[];
}

export interface ImportPlan {
  sections: { key: string; name: string; yearLevel: number }[];
  students: { fullName: string; studentNo: string | null; status: StudentStatus; sectionKey: string; sheet: string; row: number }[];
  events: { name: string; amountCents: number; paid: number[]; exempt: number[] }[];
  errors: string[];
  warnings: string[];
  duplicateNames: string[];
}

// ---------- step 1 ----------

function cellText(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).replace(/\s+/g, ' ').trim();
}

export function readWorkbook(base64: string): XLSX.WorkBook {
  return XLSX.read(base64, { type: 'base64', cellDates: false });
}

export function parseWorkbook(wb: XLSX.WorkBook): ParsedSheet[] {
  return wb.SheetNames.map((name) => {
    const raw = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '', raw: false, blankrows: false });
    const rows = raw.map((r) => r.map(cellText)).filter((r) => r.some((c) => c !== ''));
    let headerRow = -1;
    for (let i = 0; i < Math.min(rows.length, 10); i++) {
      if (rows[i].some((c) => /name|pangalan|surname/i.test(c))) {
        headerRow = i;
        break;
      }
    }
    const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
    const headers = Array.from({ length: width }, (_, c) =>
      headerRow >= 0 && rows[headerRow][c] ? rows[headerRow][c] : `Column ${XLSX.utils.encode_col(c)}`,
    );
    return { name, rows, headerRow, headers };
  });
}

const WORD_YEARS: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 };

export function guessYearLevel(text: string): number | null {
  const m = text.match(/\b([1-9])(?:st|nd|rd|th)?\b/i) ?? text.match(/([1-9])/);
  if (m) return Number(m[1]);
  const w = text.toLowerCase().match(/first|second|third|fourth|fifth/);
  if (w) return WORD_YEARS[w[0]];
  if (/\bI{1,3}\b|\bIV\b/.test(text)) {
    const r = text.match(/\b(IV|I{1,3})\b/)![1];
    return r === 'IV' ? 4 : r.length;
  }
  return null;
}

function findCol(headers: string[], re: RegExp, exclude?: RegExp): number | null {
  const i = headers.findIndex((h) => re.test(h) && !(exclude && exclude.test(h)));
  return i >= 0 ? i : null;
}

export function guessMapping(sheet: ParsedSheet): SheetMapping {
  const h = sheet.headerRow >= 0 ? sheet.headers : [];
  const lastNameCol = findCol(h, /last\s*name|surname|family/i);
  const firstNameCol = findCol(h, /first\s*name|given/i);
  const middleNameCol = findCol(h, /middle|m\.?\s*i\.?$/i);
  let nameCol = findCol(h, /name|pangalan/i, /last|first|middle|surname|given|event/i);
  if (nameCol === null && (lastNameCol === null || firstNameCol === null)) nameCol = 0;
  const sectionCol = findCol(h, /section|\bsec\b|block|class/i);
  const yearCol = findCol(h, /^(year|yr|year\s*level|level)\b/i, /section/i);
  const statusCol = findCol(h, /status|remarks/i);
  const idCol = findCol(h, /\bid\b|student\s*(no|number|#)|id\s*(no|number)|^no\.?$/i, /name/i);
  const used = new Set([nameCol, lastNameCol, firstNameCol, middleNameCol, sectionCol, yearCol, statusCol, idCol].filter((c) => c !== null));
  const dataRows = sheet.rows.slice(sheet.headerRow + 1);
  const eventCols: EventColumn[] = [];
  if (sheet.headerRow >= 0) {
    sheet.headers.forEach((header, col) => {
      if (used.has(col) || /^(#|no\.?|count)$/i.test(header)) return;
      if (!dataRows.some((r) => r[col])) return;
      eventCols.push({ col, include: true, name: header, amountText: guessAmount(dataRows.map((r) => r[col] ?? '')) });
    });
  }
  return {
    sheetName: sheet.name,
    include: dataRows.length > 0,
    yearLevel: yearCol === null ? guessYearLevel(sheet.name) : null,
    headerRow: sheet.headerRow,
    nameCol,
    lastNameCol: nameCol === null ? lastNameCol : null,
    firstNameCol: nameCol === null ? firstNameCol : null,
    middleNameCol: nameCol === null ? middleNameCol : null,
    sectionCol,
    yearCol,
    statusCol,
    idCol,
    defaultSection: sheet.name,
    eventCols,
  };
}

function guessAmount(values: string[]): string {
  const counts = new Map<number, number>();
  for (const v of values) {
    const c = parseMoney(v);
    if (c && c > 0) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  let best: number | null = null;
  let n = 0;
  for (const [k, c] of counts) if (c > n) [best, n] = [k, c];
  return best === null ? '' : String(best / 100);
}

// ---------- step 2 ----------

const UNPAID = /^(|0|no|n|unpaid|none|not paid|-|x|✗|✘|false|pending|wala)$/i;
const EXEMPT = /^(exempt(ed)?|excused|waived|n\/?a|scholar|free)$/i;

export function classifyCell(v: string): 'paid' | 'unpaid' | 'exempt' {
  const t = v.trim();
  if (EXEMPT.test(t)) return 'exempt';
  if (UNPAID.test(t)) return 'unpaid';
  return 'paid';
}

function normalizeSection(raw: string, yearLevel: number): string {
  const v = raw.trim();
  if (/^[A-Za-z]{1,2}$/.test(v)) return `${yearLevel}-${v.toUpperCase()}`;
  return v;
}

function buildName(row: string[], m: SheetMapping): string {
  if (m.nameCol !== null) return (row[m.nameCol] ?? '').trim();
  const last = m.lastNameCol !== null ? row[m.lastNameCol]?.trim() ?? '' : '';
  const first = m.firstNameCol !== null ? row[m.firstNameCol]?.trim() ?? '' : '';
  const mid = m.middleNameCol !== null ? row[m.middleNameCol]?.trim() ?? '' : '';
  if (!last && !first) return '';
  const initial = mid ? ` ${mid.length <= 2 ? mid.replace(/\.?$/, '.') : `${mid[0]}.`}` : '';
  return last && first ? `${last}, ${first}${initial}` : `${last || first}${initial}`;
}

export function buildPlan(sheets: ParsedSheet[], mappings: SheetMapping[]): ImportPlan {
  const plan: ImportPlan = { sections: [], students: [], events: [], errors: [], warnings: [], duplicateNames: [] };
  const sectionMap = new Map<string, { key: string; name: string; yearLevel: number }>();
  const eventMap = new Map<string, ImportPlan['events'][number]>();
  const ids = new Map<string, string>();

  for (const m of mappings) {
    if (!m.include) continue;
    const sheet = sheets.find((s) => s.name === m.sheetName);
    if (!sheet) continue;
    if (m.nameCol === null && m.lastNameCol === null && m.firstNameCol === null) {
      plan.errors.push(`${m.sheetName}: pick which column has the names.`);
      continue;
    }
    if (m.yearCol === null && !m.yearLevel) {
      plan.errors.push(`${m.sheetName}: set the year level for this sheet.`);
      continue;
    }
    const sheetEvents: { col: number; ev: ImportPlan['events'][number] }[] = [];
    for (const ec of m.eventCols) {
      if (!ec.include) continue;
      const name = ec.name.trim();
      const amount = parseMoney(ec.amountText);
      if (!name) {
        plan.errors.push(`${m.sheetName}: an event column has no name.`);
        continue;
      }
      if (!amount) {
        plan.errors.push(`${m.sheetName}: enter the contribution amount for ${name}.`);
        continue;
      }
      const key = name.toLowerCase();
      let ev = eventMap.get(key);
      if (!ev) {
        ev = { name, amountCents: amount, paid: [], exempt: [] };
        eventMap.set(key, ev);
      } else if (ev.amountCents !== amount) {
        plan.errors.push(`${name} has different amounts on different sheets (${formatMoney(ev.amountCents)} and ${formatMoney(amount)}).`);
      }
      sheetEvents.push({ col: ec.col, ev });
    }

    sheet.rows.forEach((row, i) => {
      if (i <= m.headerRow) return;
      const fullName = buildName(row, m).replace(/\s+/g, ' ');
      if (!fullName) return;
      const rowNo = i + 1;
      let year = m.yearLevel ?? 0;
      if (m.yearCol !== null) {
        const y = guessYearLevel(row[m.yearCol] ?? '');
        if (!y) {
          plan.warnings.push(`${m.sheetName} row ${rowNo}: no year level for ${fullName}; skipped.`);
          return;
        }
        year = y;
      }
      const rawSection = m.sectionCol !== null ? row[m.sectionCol] ?? '' : '';
      const sectionName = rawSection.trim() ? normalizeSection(rawSection, year) : m.defaultSection.trim() || m.sheetName;
      const key = sectionName.toLowerCase();
      const existing = sectionMap.get(key);
      if (!existing) sectionMap.set(key, { key, name: sectionName, yearLevel: year });
      else if (existing.yearLevel !== year) {
        plan.warnings.push(`Section ${sectionName} appears under year ${existing.yearLevel} and year ${year}; using year ${existing.yearLevel}.`);
      }
      let studentNo = m.idCol !== null ? (row[m.idCol] ?? '').trim() || null : null;
      if (studentNo) {
        const prev = ids.get(studentNo);
        if (prev) {
          plan.warnings.push(`Student ID ${studentNo} is used by both ${prev} and ${fullName}; the second one was left blank.`);
          studentNo = null;
        } else ids.set(studentNo, fullName);
      }
      const statusText = m.statusCol !== null ? row[m.statusCol] ?? '' : '';
      const status: StudentStatus = /drop|inactive|withdr|transfer|left/i.test(statusText) ? 'dropped' : 'active';
      const idx = plan.students.length;
      plan.students.push({ fullName, studentNo, status, sectionKey: key, sheet: m.sheetName, row: rowNo });
      for (const { col, ev } of sheetEvents) {
        const c = classifyCell(row[col] ?? '');
        if (c === 'paid') ev.paid.push(idx);
        else if (c === 'exempt') ev.exempt.push(idx);
      }
    });
  }

  plan.sections = [...sectionMap.values()].sort((a, b) => a.yearLevel - b.yearLevel || a.name.localeCompare(b.name));
  plan.events = [...eventMap.values()];
  const seen = new Map<string, number>();
  for (const s of plan.students) seen.set(s.fullName.toLowerCase(), (seen.get(s.fullName.toLowerCase()) ?? 0) + 1);
  plan.duplicateNames = plan.students
    .filter((s, i, arr) => (seen.get(s.fullName.toLowerCase()) ?? 0) > 1 && arr.findIndex((x) => x.fullName.toLowerCase() === s.fullName.toLowerCase()) === i)
    .map((s) => s.fullName);
  if (!plan.students.length && !plan.errors.length) plan.errors.push('No students found. Check the column choices.');
  return plan;
}

// ---------- step 3 ----------

export interface ApplyOptions {
  mode: 'new' | 'append';
  semesterName?: string;
  openingCents?: number;
  /** Required when mode is 'append'. */
  semesterId?: number;
}

export interface ApplyResult {
  semesterId: number;
  sectionsCreated: number;
  studentsCreated: number;
  studentsSkipped: number;
  eventsCreated: number;
  paymentsImported: number;
}

export function applyImport(db: Db, plan: ImportPlan, opts: ApplyOptions): ApplyResult {
  if (plan.errors.length) throw new UserError(plan.errors[0]);
  return db.tx(() => {
    const at = nowIso();
    let semesterId: number;
    if (opts.mode === 'new') {
      semesterId = createSemester(db, requireText(opts.semesterName, 'Semester name'), opts.openingCents ?? 0);
    } else {
      if (!opts.semesterId) throw new UserError('No semester to add students to.');
      semesterId = opts.semesterId;
      const s = db.get<{ archived_at: string | null }>('SELECT archived_at FROM semesters WHERE id = ?', [semesterId]);
      if (!s || s.archived_at) throw new UserError('This is a past semester. Its records are read-only.');
    }

    const res: ApplyResult = { semesterId, sectionsCreated: 0, studentsCreated: 0, studentsSkipped: 0, eventsCreated: 0, paymentsImported: 0 };
    const sectionIds = new Map<string, number>();
    for (const sec of plan.sections) {
      const found = db.get<{ id: number }>('SELECT id FROM sections WHERE semester_id = ? AND name = ? COLLATE NOCASE', [semesterId, sec.name]);
      if (found) sectionIds.set(sec.key, found.id);
      else {
        const id = db.run('INSERT INTO sections (semester_id, year_level, name, rep_name, created_at) VALUES (?, ?, ?, ?, ?)', [
          semesterId,
          sec.yearLevel,
          sec.name,
          '',
          at,
        ]).lastId;
        sectionIds.set(sec.key, id);
        res.sectionsCreated++;
      }
    }

    const studentIds: (number | null)[] = [];
    for (const st of plan.students) {
      const sectionId = sectionIds.get(st.sectionKey)!;
      if (opts.mode === 'append') {
        const dupe = db.get<{ id: number }>(
          'SELECT id FROM students WHERE semester_id = ? AND ((student_no IS NOT NULL AND student_no = ?) OR (full_name = ? COLLATE NOCASE AND section_id = ?))',
          [semesterId, st.studentNo, st.fullName, sectionId],
        );
        if (dupe) {
          studentIds.push(null);
          res.studentsSkipped++;
          continue;
        }
      }
      const id = db.run(
        'INSERT INTO students (semester_id, section_id, full_name, student_no, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [semesterId, sectionId, st.fullName, st.studentNo, st.status, at],
      ).lastId;
      studentIds.push(id);
      res.studentsCreated++;
    }

    if (opts.mode === 'new') {
      const today = todayIso();
      for (const ev of plan.events) {
        const eventId = db.run(
          'INSERT INTO events (semester_id, name, amount_cents, due_date, budget_cents, notes, created_at) VALUES (?, ?, ?, NULL, NULL, ?, ?)',
          [semesterId, ev.name, ev.amountCents, 'Imported from Excel', at],
        ).lastId;
        db.run('INSERT INTO funds (semester_id, event_id, name, opening_cents) VALUES (?, ?, ?, 0)', [semesterId, eventId, ev.name]);
        res.eventsCreated++;
        // one imported collection per section, so per-section totals stay meaningful
        const bySection = new Map<string, number[]>();
        for (const idx of ev.paid) {
          const key = plan.students[idx].sectionKey;
          bySection.set(key, [...(bySection.get(key) ?? []), idx]);
        }
        for (const [key, idxs] of bySection) {
          const total = idxs.length * ev.amountCents;
          const cid = db.run(
            `INSERT INTO collections (semester_id, event_id, source, section_id, rep_name, received_at, amount_cents, expected_cents, note, created_at)
             VALUES (?, ?, 'imported', ?, NULL, ?, ?, ?, ?, ?)`,
            [semesterId, eventId, sectionIds.get(key)!, today, total, total, 'Imported from Excel', at],
          ).lastId;
          for (const idx of idxs) {
            db.run('INSERT INTO payments (collection_id, student_id, event_id, amount_cents, created_at) VALUES (?, ?, ?, ?, ?)', [
              cid,
              studentIds[idx]!,
              eventId,
              ev.amountCents,
              at,
            ]);
            res.paymentsImported++;
          }
        }
        for (const idx of ev.exempt) {
          db.run('INSERT INTO exemptions (student_id, event_id, reason, created_at) VALUES (?, ?, ?, ?)', [
            studentIds[idx]!,
            eventId,
            'Marked exempt in the imported Excel file',
            at,
          ]);
        }
      }
    }

    audit(db, {
      semesterId,
      entity: 'semester',
      entityId: semesterId,
      action: 'import',
      summary:
        `Imported ${res.studentsCreated} students in ${plan.sections.length} sections` +
        (res.eventsCreated ? `, ${res.eventsCreated} events and ${res.paymentsImported} payments` : '') +
        (res.studentsSkipped ? ` (${res.studentsSkipped} already existed)` : ''),
    });
    return res;
  });
}
