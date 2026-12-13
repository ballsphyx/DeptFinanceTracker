/**
 * Minimal synchronous database interface. The app uses expo-sqlite on the
 * phone; tests use Node's built-in sqlite. All business logic in src/core is
 * written against this interface only.
 */
export type Param = string | number | null;

export interface RunResult {
  lastId: number;
  changes: number;
}

export interface Db {
  run(sql: string, params?: Param[]): RunResult;
  all<T>(sql: string, params?: Param[]): T[];
  get<T>(sql: string, params?: Param[]): T | undefined;
  exec(sql: string): void;
  /** Runs fn inside a transaction. Nested calls join the outer transaction. */
  tx<T>(fn: () => T): T;
}

interface RawDriver {
  run(sql: string, params: Param[]): RunResult;
  all<T>(sql: string, params: Param[]): T[];
  get<T>(sql: string, params: Param[]): T | undefined;
  exec(sql: string): void;
}

export function makeDb(driver: RawDriver): Db {
  let depth = 0;
  return {
    run: (sql, params = []) => driver.run(sql, params),
    all: (sql, params = []) => driver.all(sql, params),
    get: (sql, params = []) => driver.get(sql, params),
    exec: (sql) => driver.exec(sql),
    tx<T>(fn: () => T): T {
      if (depth > 0) {
        depth++;
        try {
          return fn();
        } finally {
          depth--;
        }
      }
      driver.exec('BEGIN');
      depth = 1;
      try {
        const result = fn();
        driver.exec('COMMIT');
        return result;
      } catch (e) {
        driver.exec('ROLLBACK');
        throw e;
      } finally {
        depth = 0;
      }
    },
  };
}
