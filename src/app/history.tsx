import { useState } from 'react';
import { listHistory } from '@/core/reports';
import { useQuery, useSemester } from '@/state/store';
import { Button, Chips, Screen, Text } from '@/ui/components';
import { Title } from '@/ui/layout';
import { HistoryList } from '@/ui/rows';

const KINDS = [
  { value: 'collection', label: 'Collections' },
  { value: 'expense', label: 'Expenses' },
  { value: 'student', label: 'Students' },
  { value: 'exemption', label: 'Exemptions' },
  { value: 'loan', label: 'Loans' },
  { value: 'turnover', label: 'Adviser' },
  { value: 'event', label: 'Events' },
  { value: 'section', label: 'Sections' },
];

export default function History() {
  const { semester } = useSemester();
  const [kind, setKind] = useState<string | null>(null);
  const [limit, setLimit] = useState(100);
  const entries = useQuery(
    (db) => listHistory(db, { semesterId: semester?.id, entity: kind ?? undefined, limit }),
    [semester?.id, kind, limit],
  );
  return (
    <Screen>
      <Title title="History" />
      <Text variant="small">Every change is kept here, newest first. Nothing involving money is ever deleted; corrections show up as voids with a reason.</Text>
      <Chips value={kind} onChange={setKind} options={KINDS} />
      <HistoryList entries={entries} />
      {entries.length >= limit ? <Button label="Show more" variant="ghost" onPress={() => setLimit(limit + 200)} /> : null}
    </Screen>
  );
}
