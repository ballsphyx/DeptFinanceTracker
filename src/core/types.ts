export interface Semester {
  id: number;
  name: string;
  created_at: string;
  archived_at: string | null;
}

export interface Section {
  id: number;
  semester_id: number;
  year_level: number;
  name: string;
  rep_name: string;
  created_at: string;
}

export type StudentStatus = 'active' | 'dropped';

export interface Student {
  id: number;
  semester_id: number;
  section_id: number;
  full_name: string;
  student_no: string | null;
  status: StudentStatus;
  created_at: string;
}

export interface EventRow {
  id: number;
  semester_id: number;
  name: string;
  amount_cents: number;
  due_date: string | null;
  budget_cents: number | null;
  notes: string;
  created_at: string;
}

export interface Fund {
  id: number;
  semester_id: number;
  event_id: number | null;
  name: string;
  opening_cents: number;
}

export type CollectionSource = 'rep' | 'direct' | 'adviser' | 'imported';

export interface Collection {
  id: number;
  semester_id: number;
  event_id: number;
  source: CollectionSource;
  section_id: number | null;
  rep_name: string | null;
  received_at: string;
  amount_cents: number;
  expected_cents: number;
  note: string;
  created_at: string;
  voided_at: string | null;
  void_reason: string | null;
}

export interface Payment {
  id: number;
  collection_id: number;
  student_id: number;
  event_id: number;
  amount_cents: number;
  created_at: string;
  voided_at: string | null;
  void_reason: string | null;
}

export interface Exemption {
  id: number;
  student_id: number;
  event_id: number;
  reason: string;
  created_at: string;
  voided_at: string | null;
  void_reason: string | null;
}

export interface Turnover {
  id: number;
  semester_id: number;
  received_at: string;
  amount_cents: number;
  note: string;
  created_at: string;
  voided_at: string | null;
  void_reason: string | null;
}

export interface Expense {
  id: number;
  semester_id: number;
  fund_id: number;
  spent_at: string;
  amount_cents: number;
  description: string;
  payee: string;
  created_at: string;
  voided_at: string | null;
  void_reason: string | null;
}

export interface Loan {
  id: number;
  semester_id: number;
  from_fund_id: number;
  to_fund_id: number;
  amount_cents: number;
  lent_at: string;
  reason: string;
  created_at: string;
  voided_at: string | null;
  void_reason: string | null;
}

export interface Repayment {
  id: number;
  loan_id: number;
  amount_cents: number;
  repaid_at: string;
  created_at: string;
  voided_at: string | null;
  void_reason: string | null;
}

export interface Attachment {
  id: number;
  owner_type: 'collection' | 'expense';
  owner_id: number;
  file_name: string;
  created_at: string;
}

export interface AuditEntry {
  id: number;
  at: string;
  semester_id: number | null;
  entity: string;
  entity_id: number;
  action: string;
  summary: string;
  before_json: string | null;
  after_json: string | null;
  reason: string | null;
}

export type PayStatus = 'paid' | 'unpaid' | 'exempt';
