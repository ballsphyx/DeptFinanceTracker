import { describe, expect, it } from 'vitest';
import { testDb, seed } from './helpers';
import { formatMoney, parseMoney, formatMoneyShort } from '../money';
import { recordRemittance, recordDirectPayment, voidCollection, voidPayment, updateCollection, getCollection } from '../collections';
import { markExempt, voidExemption, studentEventStatuses, setStudentStatus, sectionRoster } from '../students';
import { listHeldByAdviser, recordTurnover, voidTurnover } from '../adviser';
import { createExpense, createLoan, repayLoan, listFundSummaries, voidLoan, voidExpense, getFundSummary } from '../funds';
import { overview, eventSummaries, sectionProgress, unpaidStudents, repSummaries, listHistory, studentHistory } from '../reports';
import { createSemester } from '../semesters';
import { createEvent, updateEvent } from '../events';
import { unpaidListText } from '../share';

const D = '2026-12-10';

describe('money', () => {
  it('formats and parses', () => {
    expect(formatMoney(120000)).toBe('₱1,200');
    expect(formatMoney(123450)).toBe('₱1,234.50');
    expect(formatMoney(-85000)).toBe('−₱850');
    expect(formatMoneyShort(6120000)).toBe('₱61.2k');
    expect(parseMoney('1,234.5')).toBe(123450);
    expect(parseMoney('100')).toBe(10000);
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('1.234')).toBeNull();
  });
});

describe('remittances', () => {
  it('marks ticked students paid and blocks double payment', () => {
    const db = testDb();
    const s = seed(db);
    const cid = recordRemittance(db, { eventId: s.eventId, sectionId: s.secA, studentIds: [s.a[0], s.a[1]], amountCents: 20000, receivedAt: D, note: '', photos: ['p1.jpg'] });
    expect(getCollection(db, cid).attachments).toHaveLength(1);
    expect(studentEventStatuses(db, s.a[0])[0].status).toBe('paid');
    expect(studentEventStatuses(db, s.a[2])[0].status).toBe('unpaid');
    expect(() =>
      recordRemittance(db, { eventId: s.eventId, sectionId: s.secA, studentIds: [s.a[1], s.a[2]], amountCents: 20000, receivedAt: D, note: '', photos: [] }),
    ).toThrow(/Already paid: Bautista, Carlo/);
  });

  it('requires a note when the amount does not match', () => {
    const db = testDb();
    const s = seed(db);
    expect(() =>
      recordRemittance(db, { eventId: s.eventId, sectionId: s.secA, studentIds: [s.a[0]], amountCents: 5000, receivedAt: D, note: '', photos: [] }),
    ).toThrow(/doesn't match/);
    const id = recordRemittance(db, { eventId: s.eventId, sectionId: s.secA, studentIds: [s.a[0]], amountCents: 5000, receivedAt: D, note: 'Rep will hand the rest Monday', photos: [] });
    expect(getCollection(db, id).collection.expected_cents).toBe(10000);
    expect(repSummaries(db, s.semesterId).find((r) => r.sectionId === s.secA)?.mismatchCount).toBe(1);
  });

  it('rejects students from another section', () => {
    const db = testDb();
    const s = seed(db);
    expect(() =>
      recordRemittance(db, { eventId: s.eventId, sectionId: s.secA, studentIds: [s.b[0]], amountCents: 10000, receivedAt: D, note: '', photos: [] }),
    ).toThrow(/not in this section/);
  });

  it('voiding a collection frees the students and is logged', () => {
    const db = testDb();
    const s = seed(db);
    const cid = recordRemittance(db, { eventId: s.eventId, sectionId: s.secA, studentIds: [s.a[0], s.a[1]], amountCents: 20000, receivedAt: D, note: '', photos: [] });
    expect(() => voidCollection(db, cid, '')).toThrow(/Reason is required/);
    voidCollection(db, cid, 'Recorded under the wrong event');
    expect(studentEventStatuses(db, s.a[0])[0].status).toBe('unpaid');
    expect(overview(db, s.semesterId).collectedCents).toBe(0);
    // can be recorded again
    recordRemittance(db, { eventId: s.eventId, sectionId: s.secA, studentIds: [s.a[0]], amountCents: 10000, receivedAt: D, note: '', photos: [] });
    const h = listHistory(db, { entity: 'collection', entityId: cid });
    expect(h.map((x) => x.action)).toEqual(['void', 'create']);
    expect(h[0].reason).toBe('Recorded under the wrong event');
  });

  it('removing one student updates expected and keeps the rest', () => {
    const db = testDb();
    const s = seed(db);
    const cid = recordRemittance(db, { eventId: s.eventId, sectionId: s.secA, studentIds: [s.a[0], s.a[1]], amountCents: 20000, receivedAt: D, note: '', photos: [] });
    const pay = getCollection(db, cid).payments.find((p) => p.student_id === s.a[1])!;
    voidPayment(db, pay.id, 'Ticked by mistake');
    const c = getCollection(db, cid).collection;
    expect(c.expected_cents).toBe(10000);
    expect(c.student_count).toBe(1);
    expect(() => updateCollection(db, cid, { receivedAt: D, amountCents: 10000, note: '' }, '')).toThrow(/Reason/);
    updateCollection(db, cid, { receivedAt: D, amountCents: 10000, note: '' }, 'Returned ₱100 to rep');
    expect(getCollection(db, cid).collection.amount_cents).toBe(10000);
  });
});

describe('exemptions and dropped students', () => {
  it('exempt students are excluded from expected and unpaid', () => {
    const db = testDb();
    const s = seed(db);
    markExempt(db, s.a[2], s.eventId, 'Medical leave');
    expect(() => markExempt(db, s.a[2], s.eventId, 'again')).toThrow(/already exempt/);
    expect(() =>
      recordRemittance(db, { eventId: s.eventId, sectionId: s.secA, studentIds: [s.a[2]], amountCents: 10000, receivedAt: D, note: '', photos: [] }),
    ).toThrow(/Exempt/);
    setStudentStatus(db, s.b[2], 'dropped', 'Transferred');
    const sum = eventSummaries(db, s.semesterId)[0];
    expect(sum.activeStudents).toBe(5);
    expect(sum.exemptCount).toBe(1);
    expect(sum.unpaidCount).toBe(4);
    expect(sum.expectedCents).toBe(40000);
    expect(unpaidStudents(db, s.eventId).map((u) => u.full_name)).toEqual(['Dela Cruz, Ana', 'Esguerra, Ben', 'Abad, Maria', 'Bautista, Carlo']);
    const prog = sectionProgress(db, s.eventId).find((p) => p.sectionId === s.secA)!;
    expect(prog).toMatchObject({ active: 3, paid: 0, exempt: 1, unpaid: 2 });
    expect(sectionRoster(db, s.eventId, s.secA).find((r) => r.id === s.a[2])?.status_for_event).toBe('exempt');
    const ex = studentEventStatuses(db, s.a[2])[0];
    voidExemption(db, ex.exemptionId!, 'Came back');
    expect(studentEventStatuses(db, s.a[2])[0].status).toBe('unpaid');
    expect(studentHistory(db, s.a[2]).length).toBeGreaterThanOrEqual(3);
  });

  it('cannot exempt a student who paid', () => {
    const db = testDb();
    const s = seed(db);
    recordDirectPayment(db, { eventId: s.eventId, studentId: s.a[0], receivedBy: 'treasurer', receivedAt: D, note: '' });
    expect(() => markExempt(db, s.a[0], s.eventId, 'x')).toThrow(/already paid/);
  });
});

describe('adviser', () => {
  it('tracks money held by the adviser until turnover', () => {
    const db = testDb();
    const s = seed(db);
    const c1 = recordDirectPayment(db, { eventId: s.eventId, studentId: s.a[0], receivedBy: 'adviser', receivedAt: D, note: '' });
    recordDirectPayment(db, { eventId: s.eventId, studentId: s.a[1], receivedBy: 'adviser', receivedAt: D, note: '' });
    recordDirectPayment(db, { eventId: s.eventId, studentId: s.b[0], receivedBy: 'treasurer', receivedAt: D, note: '' });
    let o = overview(db, s.semesterId);
    expect(o).toMatchObject({ collectedCents: 30000, heldByAdviserCents: 20000, inHandCents: 10000, balanceCents: 30000 });
    expect(studentEventStatuses(db, s.a[0])[0].status).toBe('paid');
    const t = recordTurnover(db, s.semesterId, { collectionIds: [c1], receivedAt: D, note: '' });
    o = overview(db, s.semesterId);
    expect(o).toMatchObject({ heldByAdviserCents: 10000, inHandCents: 20000 });
    expect(() => recordTurnover(db, s.semesterId, { collectionIds: [c1], receivedAt: D, note: '' })).toThrow(/already/);
    expect(() => voidCollection(db, c1, 'oops')).toThrow(/turnover/);
    voidTurnover(db, t, 'Wrong payment picked');
    expect(listHeldByAdviser(db, s.semesterId)).toHaveLength(2);
  });
});

describe('funds', () => {
  it('computes balances with expenses and loans', () => {
    const db = testDb();
    const s = seed(db);
    const ev2 = createEvent(db, s.semesterId, { name: 'Christmas party', amountCents: 25000, dueDate: '2026-12-20', budgetCents: null, notes: '' });
    recordRemittance(db, { eventId: s.eventId, sectionId: s.secA, studentIds: s.a, amountCents: 30000, receivedAt: D, note: '', photos: [] });
    const funds = listFundSummaries(db, s.semesterId);
    const general = funds.find((f) => f.event_id === null)!;
    const sports = funds.find((f) => f.event_id === s.eventId)!;
    const xmas = funds.find((f) => f.event_id === ev2)!;
    expect(sports.balance_cents).toBe(30000);

    // expense bigger than xmas fund: borrow the shortfall from sportsfest
    const xid = createExpense(db, s.semesterId, { fundId: xmas.id, spentAt: D, amountCents: 12000, description: 'Venue deposit', payee: 'Hall', photos: [], borrowFromFundId: sports.id });
    let byId = new Map(listFundSummaries(db, s.semesterId).map((f) => [f.id, f]));
    expect(byId.get(xmas.id)).toMatchObject({ balance_cents: 0, borrowed_cents: 12000, spent_cents: 12000 });
    expect(byId.get(sports.id)).toMatchObject({ balance_cents: 18000, lent_out_cents: 12000 });

    // general fund borrows too
    const loan = createLoan(db, s.semesterId, { fromFundId: sports.id, toFundId: general.id, amountCents: 5000, lentAt: D, reason: 'Printing' });
    repayLoan(db, loan, 2000, D);
    expect(() => repayLoan(db, loan, 4000, D)).toThrow(/Only ₱30 is still owed/);
    expect(() => voidLoan(db, loan, 'x')).toThrow(/repayments/);
    byId = new Map(listFundSummaries(db, s.semesterId).map((f) => [f.id, f]));
    expect(byId.get(sports.id)!.balance_cents).toBe(15000);
    expect(byId.get(general.id)!.balance_cents).toBe(3000);

    // overall money is unaffected by internal loans
    const o = overview(db, s.semesterId);
    expect(o.balanceCents).toBe(30000 - 12000);
    expect([...byId.values()].reduce((a, f) => a + f.balance_cents, 0)).toBe(o.balanceCents);

    voidExpense(db, xid, 'Deposit refunded');
    expect(getFundSummary(db, xmas.id).balance_cents).toBe(12000);
  });
});

describe('semesters', () => {
  it('archives the previous semester and makes it read-only', () => {
    const db = testDb();
    const s = seed(db);
    db.tx(() => createSemester(db, '1st Sem 2027–28', 500000));
    expect(() =>
      recordDirectPayment(db, { eventId: s.eventId, studentId: s.a[0], receivedBy: 'treasurer', receivedAt: D, note: '' }),
    ).toThrow(/read-only/);
  });

  it('requires a reason to change the amount after payments', () => {
    const db = testDb();
    const s = seed(db);
    recordDirectPayment(db, { eventId: s.eventId, studentId: s.a[0], receivedBy: 'treasurer', receivedAt: D, note: '' });
    const input = { name: 'Sportsfest', amountCents: 15000, dueDate: null, budgetCents: null, notes: '' };
    expect(() => updateEvent(db, s.eventId, input)).toThrow(/reason/);
    updateEvent(db, s.eventId, input, 'Council raised the fee');
  });
});

describe('share text', () => {
  it('groups by section', () => {
    const db = testDb();
    const s = seed(db);
    const ev = { id: s.eventId, semester_id: s.semesterId, name: 'Sportsfest', amount_cents: 10000, due_date: '2026-12-20', budget_cents: null, notes: '', created_at: '' };
    const one = unpaidListText(ev, unpaidStudents(db, s.eventId, s.secA), '2026-12-14');
    expect(one).toContain('BSIT 2-A — not yet paid as of Dec 14, 2026 (3):');
    expect(one).toContain('1. Abad, Maria');
    const all = unpaidListText(ev, unpaidStudents(db, s.eventId), '2026-12-14');
    expect(all).toContain('BSIT 1-A (3)');
    expect(all).toContain('Deadline: Dec 20, 2026');
  });
});
