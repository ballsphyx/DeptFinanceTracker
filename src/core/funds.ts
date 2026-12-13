import type { Db, Param } from '../db/db';
import { assertWritable, audit, diff, nowIso, one, requireAmount, requireDate, requireText, UserError } from './common';
import { formatMoney } from './money';
import type { Expense, Fund, Loan, Repayment } from './types';

export interface FundSummary extends Fund {
  budget_cents: number | null;
  collected_cents: number;
  spent_cents: number;
  lent_out_cents: number; // outstanding money this fund lent to others
  borrowed_cents: number; // outstanding money this fund owes others
  balance_cents: number;
}

export function listFundSummaries(db: Db, semesterId: number): FundSummary[] {
  const rows = db.all<
    Fund & {
      budget_cents: number | null;
      collected: number;
      spent: number;
      loans_out: number;
      loans_in: number;
      repaid_to_me: number;
      repaid_by_me: number;
      event_created: string | null;
    }
  >(
    `SELECT f.*, e.budget_cents, e.created_at AS event_created,
       COALESCE((SELECT SUM(c.amount_cents) FROM collections c WHERE c.event_id = f.event_id AND c.voided_at IS NULL), 0) AS collected,
       COALESCE((SELECT SUM(x.amount_cents) FROM expenses x WHERE x.fund_id = f.id AND x.voided_at IS NULL), 0) AS spent,
       COALESCE((SELECT SUM(l.amount_cents) FROM loans l WHERE l.from_fund_id = f.id AND l.voided_at IS NULL), 0) AS loans_out,
       COALESCE((SELECT SUM(l.amount_cents) FROM loans l WHERE l.to_fund_id = f.id AND l.voided_at IS NULL), 0) AS loans_in,
       COALESCE((SELECT SUM(r.amount_cents) FROM repayments r JOIN loans l ON l.id = r.loan_id
                 WHERE l.from_fund_id = f.id AND l.voided_at IS NULL AND r.voided_at IS NULL), 0) AS repaid_to_me,
       COALESCE((SELECT SUM(r.amount_cents) FROM repayments r JOIN loans l ON l.id = r.loan_id
                 WHERE l.to_fund_id = f.id AND l.voided_at IS NULL AND r.voided_at IS NULL), 0) AS repaid_by_me
     FROM funds f LEFT JOIN events e ON e.id = f.event_id
     WHERE f.semester_id = ?
     ORDER BY f.event_id IS NOT NULL, e.created_at DESC, f.id DESC`,
    [semesterId],
  );
  return rows.map((r) => {
    const lentOut = r.loans_out - r.repaid_to_me;
    const borrowed = r.loans_in - r.repaid_by_me;
    return {
      id: r.id,
      semester_id: r.semester_id,
      event_id: r.event_id,
      name: r.name,
      opening_cents: r.opening_cents,
      budget_cents: r.budget_cents,
      collected_cents: r.collected,
      spent_cents: r.spent,
      lent_out_cents: lentOut,
      borrowed_cents: borrowed,
      balance_cents: r.opening_cents + r.collected - r.spent - lentOut + borrowed,
    };
  });
}

export function getFundSummary(db: Db, fundId: number): FundSummary {
  const f = one<Fund>(db, 'SELECT * FROM funds WHERE id = ?', [fundId], 'Fund');
  const s = listFundSummaries(db, f.semester_id).find((x) => x.id === fundId);
  if (!s) throw new UserError('Fund not found.');
  return s;
}

export function setOpeningBalance(db: Db, fundId: number, cents: number, reason: string): void {
  const f = one<Fund>(db, 'SELECT * FROM funds WHERE id = ?', [fundId], 'Fund');
  assertWritable(db, f.semester_id);
  requireAmount(cents, 'Opening balance', true);
  if (cents === f.opening_cents) return;
  const r = requireText(reason, 'Reason');
  db.tx(() => {
    db.run('UPDATE funds SET opening_cents = ? WHERE id = ?', [cents, fundId]);
    audit(db, {
      semesterId: f.semester_id,
      entity: 'fund',
      entityId: fundId,
      action: 'update',
      summary: `Set opening balance of ${f.name} to ${formatMoney(cents)}`,
      before: { opening_cents: f.opening_cents },
      after: { opening_cents: cents },
      reason: r,
    });
  });
}

// ---------- expenses ----------

export interface ExpenseInput {
  fundId: number;
  spentAt: string;
  amountCents: number;
  description: string;
  payee: string;
  photos: string[];
  /** If set and the fund is short, borrow the shortfall from this fund first. */
  borrowFromFundId?: number | null;
}

export type ExpenseListItem = Expense & { fund_name: string; photo_count: number };

export function listExpenses(db: Db, semesterId: number, fundId?: number, includeVoided = false): ExpenseListItem[] {
  const params: Param[] = [semesterId];
  let extra = '';
  if (fundId) {
    extra += ' AND x.fund_id = ?';
    params.push(fundId);
  }
  if (!includeVoided) extra += ' AND x.voided_at IS NULL';
  return db.all<ExpenseListItem>(
    `SELECT x.*, f.name AS fund_name,
       (SELECT COUNT(*) FROM attachments a WHERE a.owner_type = 'expense' AND a.owner_id = x.id) AS photo_count
     FROM expenses x JOIN funds f ON f.id = x.fund_id
     WHERE x.semester_id = ?${extra}
     ORDER BY x.spent_at DESC, x.id DESC`,
    params,
  );
}

export function getExpense(db: Db, id: number): ExpenseListItem {
  return one<ExpenseListItem>(
    db,
    `SELECT x.*, f.name AS fund_name,
       (SELECT COUNT(*) FROM attachments a WHERE a.owner_type = 'expense' AND a.owner_id = x.id) AS photo_count
     FROM expenses x JOIN funds f ON f.id = x.fund_id WHERE x.id = ?`,
    [id],
    'Expense',
  );
}

export function createExpense(db: Db, semesterId: number, input: ExpenseInput): number {
  assertWritable(db, semesterId);
  const fund = one<Fund>(db, 'SELECT * FROM funds WHERE id = ? AND semester_id = ?', [input.fundId, semesterId], 'Fund');
  requireDate(input.spentAt, 'Date');
  requireAmount(input.amountCents);
  const description = requireText(input.description, 'Description');
  return db.tx(() => {
    if (input.borrowFromFundId) {
      const bal = getFundSummary(db, fund.id).balance_cents;
      const shortfall = input.amountCents - Math.max(bal, 0);
      if (shortfall > 0) {
        createLoan(db, semesterId, {
          fromFundId: input.borrowFromFundId,
          toFundId: fund.id,
          amountCents: shortfall,
          lentAt: input.spentAt,
          reason: `To cover: ${description}`,
        });
      }
    }
    const id = db.run(
      'INSERT INTO expenses (semester_id, fund_id, spent_at, amount_cents, description, payee, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [semesterId, fund.id, input.spentAt, input.amountCents, description, input.payee.trim(), nowIso()],
    ).lastId;
    for (const f of input.photos) {
      db.run('INSERT INTO attachments (owner_type, owner_id, file_name, created_at) VALUES (?, ?, ?, ?)', ['expense', id, f, nowIso()]);
    }
    audit(db, {
      semesterId,
      entity: 'expense',
      entityId: id,
      action: 'create',
      summary: `Spent ${formatMoney(input.amountCents)} from ${fund.name}: ${description}`,
      after: { fundId: fund.id, amountCents: input.amountCents, spentAt: input.spentAt, description, payee: input.payee.trim() },
    });
    return id;
  });
}

export interface ExpenseEdit {
  spentAt: string;
  description: string;
  payee: string;
}

export function updateExpense(db: Db, id: number, edit: ExpenseEdit): void {
  const x = getExpense(db, id);
  assertWritable(db, x.semester_id);
  if (x.voided_at) throw new UserError('This expense was voided and can no longer be edited.');
  requireDate(edit.spentAt, 'Date');
  const v = { spent_at: edit.spentAt, description: requireText(edit.description, 'Description'), payee: edit.payee.trim() };
  const d = diff({ spent_at: x.spent_at, description: x.description, payee: x.payee }, v);
  if (!d) return;
  db.tx(() => {
    db.run('UPDATE expenses SET spent_at = ?, description = ?, payee = ? WHERE id = ?', [v.spent_at, v.description, v.payee, id]);
    audit(db, { semesterId: x.semester_id, entity: 'expense', entityId: id, action: 'update', summary: `Edited expense: ${v.description}`, ...d });
  });
}

export function voidExpense(db: Db, id: number, reason: string): void {
  const x = getExpense(db, id);
  assertWritable(db, x.semester_id);
  if (x.voided_at) throw new UserError('Already voided.');
  const r = requireText(reason, 'Reason');
  db.tx(() => {
    db.run('UPDATE expenses SET voided_at = ?, void_reason = ? WHERE id = ?', [nowIso(), r, id]);
    audit(db, {
      semesterId: x.semester_id,
      entity: 'expense',
      entityId: id,
      action: 'void',
      summary: `Voided expense ${formatMoney(x.amount_cents)}: ${x.description}`,
      reason: r,
    });
  });
}

// ---------- loans between funds ----------

export interface LoanInput {
  fromFundId: number;
  toFundId: number;
  amountCents: number;
  lentAt: string;
  reason: string;
}

export type LoanListItem = Loan & { from_name: string; to_name: string; repaid_cents: number; outstanding_cents: number };

const LOAN_SELECT = `SELECT l.*, ff.name AS from_name, tf.name AS to_name,
    COALESCE((SELECT SUM(r.amount_cents) FROM repayments r WHERE r.loan_id = l.id AND r.voided_at IS NULL), 0) AS repaid_cents
  FROM loans l JOIN funds ff ON ff.id = l.from_fund_id JOIN funds tf ON tf.id = l.to_fund_id`;

function withOutstanding(l: Omit<LoanListItem, 'outstanding_cents'>): LoanListItem {
  return { ...l, outstanding_cents: l.amount_cents - l.repaid_cents };
}

export function listLoans(db: Db, semesterId: number, fundId?: number, includeVoided = false): LoanListItem[] {
  const params: Param[] = [semesterId];
  let extra = '';
  if (fundId) {
    extra += ' AND (l.from_fund_id = ? OR l.to_fund_id = ?)';
    params.push(fundId, fundId);
  }
  if (!includeVoided) extra += ' AND l.voided_at IS NULL';
  return db
    .all<Omit<LoanListItem, 'outstanding_cents'>>(`${LOAN_SELECT} WHERE l.semester_id = ?${extra} ORDER BY l.lent_at DESC, l.id DESC`, params)
    .map(withOutstanding);
}

export function getLoan(db: Db, id: number): { loan: LoanListItem; repayments: Repayment[] } {
  const l = db.get<Omit<LoanListItem, 'outstanding_cents'>>(`${LOAN_SELECT} WHERE l.id = ?`, [id]);
  if (!l) throw new UserError('Loan not found.');
  const repayments = db.all<Repayment>('SELECT * FROM repayments WHERE loan_id = ? ORDER BY repaid_at, id', [id]);
  return { loan: withOutstanding(l), repayments };
}

export function createLoan(db: Db, semesterId: number, input: LoanInput): number {
  assertWritable(db, semesterId);
  if (input.fromFundId === input.toFundId) throw new UserError('Pick two different funds.');
  const from = one<Fund>(db, 'SELECT * FROM funds WHERE id = ? AND semester_id = ?', [input.fromFundId, semesterId], 'Fund to borrow from');
  const to = one<Fund>(db, 'SELECT * FROM funds WHERE id = ? AND semester_id = ?', [input.toFundId, semesterId], 'Fund to lend to');
  requireAmount(input.amountCents);
  requireDate(input.lentAt, 'Date');
  const reason = requireText(input.reason, 'Reason');
  return db.tx(() => {
    const id = db.run(
      'INSERT INTO loans (semester_id, from_fund_id, to_fund_id, amount_cents, lent_at, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [semesterId, from.id, to.id, input.amountCents, input.lentAt, reason, nowIso()],
    ).lastId;
    audit(db, {
      semesterId,
      entity: 'loan',
      entityId: id,
      action: 'create',
      summary: `${from.name} lent ${formatMoney(input.amountCents)} to ${to.name}`,
      reason,
      after: { fromFundId: from.id, toFundId: to.id, amountCents: input.amountCents, lentAt: input.lentAt },
    });
    return id;
  });
}

export function repayLoan(db: Db, loanId: number, amountCents: number, repaidAt: string): number {
  const { loan } = getLoan(db, loanId);
  assertWritable(db, loan.semester_id);
  if (loan.voided_at) throw new UserError('This loan was voided.');
  requireAmount(amountCents);
  requireDate(repaidAt, 'Date');
  if (amountCents > loan.outstanding_cents) {
    throw new UserError(`Only ${formatMoney(loan.outstanding_cents)} is still owed.`);
  }
  return db.tx(() => {
    const id = db.run('INSERT INTO repayments (loan_id, amount_cents, repaid_at, created_at) VALUES (?, ?, ?, ?)', [
      loanId,
      amountCents,
      repaidAt,
      nowIso(),
    ]).lastId;
    audit(db, {
      semesterId: loan.semester_id,
      entity: 'loan',
      entityId: loanId,
      action: 'update',
      summary: `${loan.to_name} repaid ${formatMoney(amountCents)} to ${loan.from_name}`,
    });
    return id;
  });
}

export function voidLoan(db: Db, loanId: number, reason: string): void {
  const { loan, repayments } = getLoan(db, loanId);
  assertWritable(db, loan.semester_id);
  if (loan.voided_at) throw new UserError('Already voided.');
  if (repayments.some((r) => !r.voided_at)) throw new UserError('Void the repayments of this loan first.');
  const r = requireText(reason, 'Reason');
  db.tx(() => {
    db.run('UPDATE loans SET voided_at = ?, void_reason = ? WHERE id = ?', [nowIso(), r, loanId]);
    audit(db, {
      semesterId: loan.semester_id,
      entity: 'loan',
      entityId: loanId,
      action: 'void',
      summary: `Voided loan of ${formatMoney(loan.amount_cents)} from ${loan.from_name} to ${loan.to_name}`,
      reason: r,
    });
  });
}

export function voidRepayment(db: Db, repaymentId: number, reason: string): void {
  const rep = one<Repayment>(db, 'SELECT * FROM repayments WHERE id = ?', [repaymentId], 'Repayment');
  const { loan } = getLoan(db, rep.loan_id);
  assertWritable(db, loan.semester_id);
  if (rep.voided_at) throw new UserError('Already voided.');
  const r = requireText(reason, 'Reason');
  db.tx(() => {
    db.run('UPDATE repayments SET voided_at = ?, void_reason = ? WHERE id = ?', [nowIso(), r, repaymentId]);
    audit(db, {
      semesterId: loan.semester_id,
      entity: 'loan',
      entityId: loan.id,
      action: 'void',
      summary: `Voided repayment of ${formatMoney(rep.amount_cents)} (${loan.to_name} → ${loan.from_name})`,
      reason: r,
    });
  });
}
