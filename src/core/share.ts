import { formatMoney } from './money';
import type { EventRow } from './types';
import type { UnpaidStudent } from './reports';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-14" -> "Dec 14, 2026" */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** "2026-12-14" -> "Dec 14" */
export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '';
  const [, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!m || !d) return iso;
  return `${MONTHS[m - 1]} ${d}`;
}

/**
 * Plain-text unpaid list, ready to paste into a group chat. Students are
 * grouped by section when the list spans more than one.
 */
export function unpaidListText(event: EventRow, students: UnpaidStudent[], asOf: string): string {
  const header = [`${event.name} (${formatMoney(event.amount_cents)})`];
  if (event.due_date) header.push(`Deadline: ${formatDate(event.due_date)}`);
  const sections = new Map<string, UnpaidStudent[]>();
  for (const s of students) {
    const list = sections.get(s.section_name) ?? [];
    list.push(s);
    sections.set(s.section_name, list);
  }
  const lines: string[] = [...header];
  if (students.length === 0) {
    lines.push('', `Everyone has paid as of ${formatDate(asOf)}.`);
    return lines.join('\n');
  }
  if (sections.size === 1) {
    const [name] = sections.keys();
    lines.push(`${name} — not yet paid as of ${formatDate(asOf)} (${students.length}):`, '');
    students.forEach((s, i) => lines.push(`${i + 1}. ${s.full_name}`));
  } else {
    lines.push(`Not yet paid as of ${formatDate(asOf)} (${students.length}):`);
    for (const [name, list] of sections) {
      lines.push('', `${name} (${list.length})`);
      list.forEach((s, i) => lines.push(`${i + 1}. ${s.full_name}`));
    }
  }
  return lines.join('\n');
}
