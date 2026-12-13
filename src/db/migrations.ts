import type { Db } from './db';

/**
 * Schema migrations. Each entry runs once, in order; the applied version is
 * kept in PRAGMA user_version. Never edit a released migration — add a new one.
 */
export const MIGRATIONS: string[] = [
  /* v1 */ `
  CREATE TABLE settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT
  );

  CREATE TABLE semesters (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    archived_at TEXT
  );

  CREATE TABLE sections (
    id INTEGER PRIMARY KEY,
    semester_id INTEGER NOT NULL REFERENCES semesters(id),
    year_level INTEGER NOT NULL,
    name TEXT NOT NULL,
    rep_name TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE (semester_id, name)
  );

  CREATE TABLE students (
    id INTEGER PRIMARY KEY,
    semester_id INTEGER NOT NULL REFERENCES semesters(id),
    section_id INTEGER NOT NULL REFERENCES sections(id),
    full_name TEXT NOT NULL,
    student_no TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'dropped')),
    created_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX ux_students_no ON students (semester_id, student_no)
    WHERE student_no IS NOT NULL AND student_no <> '';
  CREATE INDEX ix_students_section ON students (section_id);
  CREATE INDEX ix_students_semester ON students (semester_id);

  CREATE TABLE events (
    id INTEGER PRIMARY KEY,
    semester_id INTEGER NOT NULL REFERENCES semesters(id),
    name TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    due_date TEXT,
    budget_cents INTEGER,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE funds (
    id INTEGER PRIMARY KEY,
    semester_id INTEGER NOT NULL REFERENCES semesters(id),
    event_id INTEGER UNIQUE REFERENCES events(id),
    name TEXT NOT NULL,
    opening_cents INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE collections (
    id INTEGER PRIMARY KEY,
    semester_id INTEGER NOT NULL REFERENCES semesters(id),
    event_id INTEGER NOT NULL REFERENCES events(id),
    source TEXT NOT NULL CHECK (source IN ('rep', 'direct', 'adviser', 'imported')),
    section_id INTEGER REFERENCES sections(id),
    rep_name TEXT,
    received_at TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
    expected_cents INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    voided_at TEXT,
    void_reason TEXT
  );
  CREATE INDEX ix_collections_event ON collections (event_id);
  CREATE INDEX ix_collections_semester ON collections (semester_id);

  CREATE TABLE payments (
    id INTEGER PRIMARY KEY,
    collection_id INTEGER NOT NULL REFERENCES collections(id),
    student_id INTEGER NOT NULL REFERENCES students(id),
    event_id INTEGER NOT NULL REFERENCES events(id),
    amount_cents INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    voided_at TEXT,
    void_reason TEXT
  );
  CREATE UNIQUE INDEX ux_payments_active ON payments (student_id, event_id) WHERE voided_at IS NULL;
  CREATE INDEX ix_payments_collection ON payments (collection_id);
  CREATE INDEX ix_payments_event ON payments (event_id);

  CREATE TABLE exemptions (
    id INTEGER PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES students(id),
    event_id INTEGER NOT NULL REFERENCES events(id),
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL,
    voided_at TEXT,
    void_reason TEXT
  );
  CREATE UNIQUE INDEX ux_exemptions_active ON exemptions (student_id, event_id) WHERE voided_at IS NULL;

  CREATE TABLE turnovers (
    id INTEGER PRIMARY KEY,
    semester_id INTEGER NOT NULL REFERENCES semesters(id),
    received_at TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    voided_at TEXT,
    void_reason TEXT
  );
  CREATE TABLE turnover_items (
    turnover_id INTEGER NOT NULL REFERENCES turnovers(id),
    collection_id INTEGER NOT NULL REFERENCES collections(id),
    PRIMARY KEY (turnover_id, collection_id)
  );

  CREATE TABLE expenses (
    id INTEGER PRIMARY KEY,
    semester_id INTEGER NOT NULL REFERENCES semesters(id),
    fund_id INTEGER NOT NULL REFERENCES funds(id),
    spent_at TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    description TEXT NOT NULL,
    payee TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    voided_at TEXT,
    void_reason TEXT
  );

  CREATE TABLE loans (
    id INTEGER PRIMARY KEY,
    semester_id INTEGER NOT NULL REFERENCES semesters(id),
    from_fund_id INTEGER NOT NULL REFERENCES funds(id),
    to_fund_id INTEGER NOT NULL REFERENCES funds(id),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    lent_at TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL,
    voided_at TEXT,
    void_reason TEXT,
    CHECK (from_fund_id <> to_fund_id)
  );
  CREATE TABLE repayments (
    id INTEGER PRIMARY KEY,
    loan_id INTEGER NOT NULL REFERENCES loans(id),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    repaid_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    voided_at TEXT,
    void_reason TEXT
  );

  CREATE TABLE attachments (
    id INTEGER PRIMARY KEY,
    owner_type TEXT NOT NULL CHECK (owner_type IN ('collection', 'expense')),
    owner_id INTEGER NOT NULL,
    file_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX ix_attachments_owner ON attachments (owner_type, owner_id);

  CREATE TABLE audit_log (
    id INTEGER PRIMARY KEY,
    at TEXT NOT NULL,
    semester_id INTEGER,
    entity TEXT NOT NULL,
    entity_id INTEGER NOT NULL,
    action TEXT NOT NULL,
    summary TEXT NOT NULL,
    before_json TEXT,
    after_json TEXT,
    reason TEXT
  );
  CREATE INDEX ix_audit_entity ON audit_log (entity, entity_id);
  CREATE INDEX ix_audit_semester ON audit_log (semester_id, at);
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

/** Tables in dependency order (parents first). Used by backup/restore. */
export const TABLES = [
  'settings',
  'semesters',
  'sections',
  'students',
  'events',
  'funds',
  'collections',
  'payments',
  'exemptions',
  'turnovers',
  'turnover_items',
  'expenses',
  'loans',
  'repayments',
  'attachments',
  'audit_log',
] as const;

export function migrate(db: Db): void {
  db.exec('PRAGMA foreign_keys = ON');
  const row = db.get<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.tx(() => {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}
