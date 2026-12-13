import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { recordDirectPayment } from '@/core/collections';
import { todayIso } from '@/core/common';
import { listEventRows } from '@/core/events';
import { formatMoney } from '@/core/money';
import { listStudents, studentEventStatuses } from '@/core/students';
import { run, useQuery, useSemester } from '@/state/store';
import { Banner, Button, Card, EmptyState, Footer, KeyValue, Screen } from '@/ui/components';
import { ChoiceCards, DateField, SelectField, TextField } from '@/ui/fields';
import { Title } from '@/ui/layout';
import { space } from '@/ui/theme';

/** One student paying for one event, either to the treasurer or to the adviser. */
export default function SinglePayment() {
  const params = useLocalSearchParams<{ eventId?: string; studentId?: string }>();
  const router = useRouter();
  const { semester, readOnly } = useSemester();
  const [eventId, setEventId] = useState<number | null>(params.eventId ? Number(params.eventId) : null);
  const [studentId, setStudentId] = useState<number | null>(params.studentId ? Number(params.studentId) : null);
  const [receivedBy, setReceivedBy] = useState<'treasurer' | 'adviser'>('treasurer');
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');

  const events = useQuery((db) => (semester ? listEventRows(db, semester.id) : []), [semester?.id]);
  const students = useQuery((db) => (semester ? listStudents(db, semester.id) : []), [semester?.id]);
  const statuses = useQuery((db) => (studentId ? studentEventStatuses(db, studentId) : []), [studentId]);
  const event = events.find((e) => e.id === eventId);
  const status = statuses.find((s) => s.event.id === eventId)?.status;

  if (!semester) return <EmptyState icon="school-outline" title="No semester yet" />;
  if (readOnly) return <Screen><Title title="Single payment" /><Banner tone="neutral">This semester is read-only.</Banner></Screen>;

  const save = () => {
    if (!eventId || !studentId) return;
    const id = run((db) => recordDirectPayment(db, { eventId, studentId, receivedBy, receivedAt: date, note }));
    if (id) router.replace({ pathname: '/collection/[id]', params: { id, justSaved: '1' } });
  };

  return (
    <Screen footer={<Footer><Button label="Save payment" variant="primary" icon="checkmark" onPress={save} disabled={!eventId || !studentId || status !== 'unpaid'} /></Footer>}>
      <Title title="Single payment" />
      <SelectField
        label="Student"
        value={studentId}
        onChange={setStudentId}
        searchable
        title="Find student"
        options={students.map((s) => ({ value: s.id, label: s.full_name, subtitle: `${s.section_name}${s.student_no ? ` · ${s.student_no}` : ''}` }))}
      />
      <SelectField
        label="Event"
        value={eventId}
        onChange={setEventId}
        options={events.map((e) => {
          const st = statuses.find((s) => s.event.id === e.id)?.status;
          return {
            value: e.id,
            label: e.name,
            subtitle: `${formatMoney(e.amount_cents)}${st === 'paid' ? ' · already paid' : st === 'exempt' ? ' · exempt' : ''}`,
            disabled: st === 'paid' || st === 'exempt',
          };
        })}
      />
      {status === 'paid' ? <Banner tone="neutral">This student already paid for this event.</Banner> : null}
      {status === 'exempt' ? <Banner tone="neutral">This student is exempt from this event.</Banner> : null}
      <ChoiceCards
        value={receivedBy}
        onChange={setReceivedBy}
        options={[
          { value: 'treasurer', label: 'Paid to me', description: 'The money is with you', icon: 'wallet-outline' },
          { value: 'adviser', label: 'Paid to adviser', description: "Counts as paid; money stays with the adviser until turned over", icon: 'school-outline' },
        ]}
      />
      {event ? (
        <Card style={{ paddingVertical: space.sm }}>
          <KeyValue label="Amount" value={formatMoney(event.amount_cents)} />
        </Card>
      ) : null}
      <DateField label="Date paid" value={date} onChange={setDate} />
      <TextField label="Note" value={note} onChangeText={setNote} placeholder="Optional" />
    </Screen>
  );
}
