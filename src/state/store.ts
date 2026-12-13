import { useMemo, useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import type { Db } from '../db/db';
import { openAppDb } from '../db/expoDb';
import { getSetting, UserError } from '../core/common';
import { setCurrencySymbol } from '../core/money';
import { getCurrentSemester } from '../core/semesters';
import type { Semester } from '../core/types';

/**
 * App-wide data access. Screens read with useQuery (re-runs after every
 * write) and write with run(), which reports errors to the user.
 */

let db: Db | null = null;
let version = 0;
const listeners = new Set<() => void>();

export function getDb(): Db {
  if (!db) {
    db = openAppDb();
    setCurrencySymbol(getSetting(db, 'currency_symbol') ?? '₱');
  }
  return db;
}

/** Tell every screen that data changed. */
export function invalidate(): void {
  version++;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useDataVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}

export function useQuery<T>(fn: (db: Db) => T, deps: unknown[]): T {
  const v = useDataVersion();
  // deps are primitives (ids, filters); a string key keeps the dependency list fixed-length.
  const key = JSON.stringify(deps);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => fn(getDb()), [v, key]);
}

/** Like useQuery, but returns null instead of throwing (e.g. after a record disappears). */
export function useSafeQuery<T>(fn: (db: Db) => T, deps: unknown[]): T | null {
  return useQuery((d) => {
    try {
      return fn(d);
    } catch {
      return null;
    }
  }, deps);
}

export function useSemester(): { semester: Semester | null; readOnly: boolean } {
  const semester = useQuery((d) => getCurrentSemester(d), []);
  return { semester, readOnly: !!semester?.archived_at };
}

export function showError(e: unknown): void {
  if (e instanceof UserError) Alert.alert("Can't do that", e.message);
  else {
    console.error(e);
    Alert.alert('Something went wrong', e instanceof Error ? e.message : String(e));
  }
}

/** Runs a write; on success refreshes all screens and returns the result, on failure shows the error and returns undefined. */
export function run<T>(fn: (db: Db) => T): T | undefined {
  try {
    const r = fn(getDb());
    invalidate();
    return r;
  } catch (e) {
    showError(e);
    return undefined;
  }
}
