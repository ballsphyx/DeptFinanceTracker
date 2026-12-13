import { SOURCE_LABEL, type CollectionListItem } from '../core/collections';
import type { ExpenseListItem } from '../core/funds';
import { View } from 'react-native';
import { todayIso } from '../core/common';
import { formatMoney } from '../core/money';
import { formatDate, formatDateShort } from '../core/share';
import type { AuditEntry } from '../core/types';
import { Card, Divider, ListItem, Money, Pill, Row, Text } from './components';
import { PhotoCount } from './photos';
import { space, useColors } from './theme';

export function CollectionRow({ item, onPress, hideEvent }: { item: CollectionListItem; onPress: () => void; hideEvent?: boolean }) {
  const who =
    item.source === 'rep' || item.source === 'imported'
      ? `${item.section_name ?? ''} · ${item.student_count} student${item.student_count === 1 ? '' : 's'}`
      : `${item.first_student ?? ''}${item.section_name ? ` · ${item.section_name}` : ''}`;
  const mismatch = item.source === 'rep' && item.amount_cents !== item.expected_cents;
  return (
    <ListItem
      onPress={onPress}
      muted={!!item.voided_at}
      title={hideEvent ? who : item.event_name}
      subtitle={
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          <Text variant="small">
            {formatDateShort(item.received_at)} · {hideEvent ? SOURCE_LABEL[item.source] : who}
          </Text>
          {item.voided_at ? <Pill label="Voided" tone="danger" /> : null}
          {!item.voided_at && mismatch ? <Pill label="Mismatch" tone="warning" /> : null}
          {!item.voided_at && item.source === 'adviser' && !item.turned_over ? <Pill label="With adviser" tone="neutral" /> : null}
        </Row>
      }
      right={<Money cents={item.amount_cents} style={item.voided_at ? { textDecorationLine: 'line-through' } : undefined} />}
    />
  );
}

export function ExpenseRow({ item, onPress }: { item: ExpenseListItem; onPress: () => void }) {
  return (
    <ListItem
      onPress={onPress}
      muted={!!item.voided_at}
      title={item.description}
      subtitle={
        <Row gap={6}>
          <Text variant="small">
            {formatDateShort(item.spent_at)} · {item.fund_name}
            {item.payee ? ` · ${item.payee}` : ''}
          </Text>
          <PhotoCount n={item.photo_count} />
          {item.voided_at ? <Pill label="Voided" tone="danger" /> : null}
        </Row>
      }
      right={<Money cents={-item.amount_cents} colorize style={item.voided_at ? { textDecorationLine: 'line-through' } : undefined} />}
    />
  );
}

export function HistoryList({ entries, empty = 'No changes recorded.' }: { entries: AuditEntry[]; empty?: string }) {
  const c = useColors();
  if (!entries.length) return <Text variant="small">{empty}</Text>;
  return (
    <Card>
      {entries.map((h, i) => (
        <View key={h.id}>
          {i > 0 ? <Divider /> : null}
          <View style={{ paddingHorizontal: space.lg, paddingVertical: space.md, gap: 2 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <Text variant="small" color={c.text} style={{ flex: 1 }}>{h.summary}</Text>
              {h.action === 'void' ? <Pill label="Voided" tone="danger" /> : null}
            </Row>
            {h.reason ? <Text variant="caption">Reason: {h.reason}</Text> : null}
            {h.action === 'update' ? <ChangeLine before={h.before_json} after={h.after_json} /> : null}
            <Text variant="caption">{formatTimestamp(h.at)}</Text>
          </View>
        </View>
      ))}
    </Card>
  );
}

const FIELD_LABELS: Record<string, string> = {
  full_name: 'Name',
  section_id: 'Section',
  student_no: 'Student ID',
  status: 'Status',
  amount_cents: 'Amount',
  received_at: 'Date',
  note: 'Note',
  name: 'Name',
  rep_name: 'Rep',
  year_level: 'Year',
  due_date: 'Deadline',
  budget_cents: 'Budget',
  notes: 'Notes',
  spent_at: 'Date',
  description: 'Description',
  payee: 'Paid to',
  opening_cents: 'Opening balance',
};

function show(key: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '(blank)';
  if (key.endsWith('_cents') && typeof v === 'number') return formatMoney(v);
  if (key === 'section_id') return 'another section';
  return String(v);
}

function describeChange(before: string | null, after: string | null): string | null {
  if (!before || !after) return null;
  try {
    const b = JSON.parse(before) as Record<string, unknown>;
    const a = JSON.parse(after) as Record<string, unknown>;
    const parts = Object.keys(a)
      .filter((k) => FIELD_LABELS[k] && k !== 'section_id')
      .map((k) => `${FIELD_LABELS[k]}: ${show(k, b[k])} → ${show(k, a[k])}`);
    return parts.length ? parts.join('\n') : null;
  } catch {
    return null;
  }
}

function ChangeLine({ before, after }: { before: string | null; after: string | null }) {
  const text = describeChange(before, after);
  return text ? <Text variant="caption">{text}</Text> : null;
}

export function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  return `${formatDate(todayIso(d))}, ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}
