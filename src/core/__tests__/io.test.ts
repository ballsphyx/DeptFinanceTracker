import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { testDb, seed } from './helpers';
import { applyImport, buildPlan, classifyCell, guessMapping, guessYearLevel, parseWorkbook, readWorkbook } from '../importer';
import { buildExportWorkbook, workbookToBase64 } from '../exporter';
import { buildBackupZip, dumpData, parseBackupZip, restoreData } from '../backup';
import { recordRemittance } from '../collections';
import { eventSummaries, overview } from '../reports';
import { listSections } from '../semesters';
import { listStudents, markExempt } from '../students';

function workbook(sheets: Record<string, (string | number)[][]>): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  // round-trip through base64 like the app does
  return readWorkbook(XLSX.write(wb, { type: 'base64', bookType: 'xlsx' }));
}

describe('importer', () => {
  it('guesses year levels from sheet names', () => {
    expect(guessYearLevel('1st Year')).toBe(1);
    expect(guessYearLevel('Year 3')).toBe(3);
    expect(guessYearLevel('Fourth year')).toBe(4);
    expect(guessYearLevel('BSIT II')).toBe(2);
    expect(guessYearLevel('Students')).toBeNull();
  });

  it('classifies payment cells', () => {
    expect(classifyCell('PAID')).toBe('paid');
    expect(classifyCell('✓')).toBe('paid');
    expect(classifyCell('100')).toBe('paid');
    expect(classifyCell('')).toBe('unpaid');
    expect(classifyCell('unpaid')).toBe('unpaid');
    expect(classifyCell('Exempt')).toBe('exempt');
  });

  it('imports the treasurer layout: one sheet per year, names, section, events', () => {
    const wb = workbook({
      '1st Year': [
        ['Name', 'Section', 'Status', 'Org Fee', 'Sportsfest'],
        ['Abad, Maria', 'A', 'Active', 'PAID', ''],
        ['Bautista, Carlo', 'A', '', 'PAID', 'PAID'],
        ['Castro, Liza', 'B', 'Dropped', '', ''],
        ['Abad, Maria', 'B', '', 'Exempt', ''],
      ],
      '2nd Year': [
        ['Student No.', 'Last Name', 'First Name', 'Middle Name', 'Section', 'Org Fee', 'Sportsfest'],
        ['2024-001', 'Dela Cruz', 'Ana', 'Santos', 'BSIT 2-A', '150', '100'],
        ['2024-002', 'Esguerra', 'Ben', '', 'BSIT 2-A', '', '100'],
      ],
    });
    const sheets = parseWorkbook(wb);
    const maps = sheets.map(guessMapping);
    expect(maps[0]).toMatchObject({ yearLevel: 1, nameCol: 0, sectionCol: 1, statusCol: 2 });
    expect(maps[1]).toMatchObject({ yearLevel: 2, nameCol: null, lastNameCol: 1, firstNameCol: 2, middleNameCol: 3, idCol: 0, sectionCol: 4 });
    expect(maps[1].eventCols.map((e) => [e.name, e.amountText])).toEqual([['Org Fee', '150'], ['Sportsfest', '100']]);

    // first sheet has no amounts — the user types them in
    let plan = buildPlan(sheets, maps);
    expect(plan.errors[0]).toMatch(/enter the contribution amount for Org Fee/);
    maps[0].eventCols[0].amountText = '150';
    maps[0].eventCols[1].amountText = '100';
    plan = buildPlan(sheets, maps);
    expect(plan.errors).toEqual([]);
    expect(plan.sections.map((s) => s.name)).toEqual(['1-A', '1-B', 'BSIT 2-A']);
    expect(plan.duplicateNames).toEqual(['Abad, Maria']);
    expect(plan.students.find((s) => s.fullName.startsWith('Dela Cruz'))?.fullName).toBe('Dela Cruz, Ana S.');

    const db = testDb();
    const res = applyImport(db, plan, { mode: 'new', semesterName: '2nd Sem 2026–27', openingCents: 100000 });
    expect(res).toMatchObject({ sectionsCreated: 3, studentsCreated: 6, eventsCreated: 2, paymentsImported: 6 });
    const sums = eventSummaries(db, res.semesterId);
    const org = sums.find((s) => s.event.name === 'Org Fee')!;
    expect(org).toMatchObject({ activeStudents: 5, paidCount: 3, exemptCount: 1, unpaidCount: 1, collectedCents: 45000 });
    expect(overview(db, res.semesterId).balanceCents).toBe(100000 + 45000 + 30000);
    expect(listStudents(db, res.semesterId, { status: 'dropped' }).map((s) => s.full_name)).toEqual(['Castro, Liza']);

    // appending the same file again adds nobody
    const again = applyImport(db, { ...plan, events: [] }, { mode: 'append', semesterId: res.semesterId });
    expect(again).toMatchObject({ studentsCreated: 0, studentsSkipped: 6 });
  });

  it('handles a headerless sheet of names', () => {
    const wb = workbook({ 'Year 4': [['Gomez, Paolo'], ['Hernandez, Kim']] });
    const sheets = parseWorkbook(wb);
    const maps = sheets.map(guessMapping);
    expect(maps[0]).toMatchObject({ headerRow: -1, nameCol: 0, yearLevel: 4 });
    const plan = buildPlan(sheets, maps);
    expect(plan.students).toHaveLength(2);
    expect(plan.sections[0]).toMatchObject({ name: 'Year 4', yearLevel: 4 });
  });
});

describe('export and backup', () => {
  it('exports a workbook with summary and year sheets', () => {
    const db = testDb();
    const s = seed(db);
    recordRemittance(db, { eventId: s.eventId, sectionId: s.secA, studentIds: [s.a[0]], amountCents: 10000, receivedAt: '2026-12-10', note: '', photos: [] });
    markExempt(db, s.a[1], s.eventId, 'Scholar');
    const wb = readWorkbook(workbookToBase64(buildExportWorkbook(db, s.semesterId)));
    expect(wb.SheetNames).toEqual(['Summary', '1st year', '2nd year', 'Collections', 'Expenses']);
    const y2 = XLSX.utils.sheet_to_json<string[]>(wb.Sheets['2nd year'], { header: 1, defval: '' });
    expect(y2[0]).toEqual(['Name', 'Section', 'Student ID', 'Status', 'Sportsfest (100)']);
    expect(y2.slice(1).map((r) => [r[0], r[4]])).toEqual([
      ['Abad, Maria', 'PAID'],
      ['Bautista, Carlo', 'EXEMPT'],
      ['Castro, Liza', ''],
    ]);
  });

  it('round-trips a backup', () => {
    const db = testDb();
    const s = seed(db);
    recordRemittance(db, { eventId: s.eventId, sectionId: s.secA, studentIds: [s.a[0]], amountCents: 10000, receivedAt: '2026-12-10', note: '', photos: ['abc.jpg'] });
    const zip = buildBackupZip(dumpData(db), { 'abc.jpg': new Uint8Array([1, 2, 3]) });
    const { data, photos } = parseBackupZip(zip);
    expect(photos['abc.jpg']).toEqual(new Uint8Array([1, 2, 3]));

    const db2 = testDb();
    seed(db2); // existing data gets replaced
    restoreData(db2, data);
    expect(overview(db2, s.semesterId).collectedCents).toBe(10000);
    expect(listSections(db2, s.semesterId)).toHaveLength(2);
    expect(() => parseBackupZip(new Uint8Array([1, 2, 3]))).toThrow(/isn't a backup/);
  });
});
