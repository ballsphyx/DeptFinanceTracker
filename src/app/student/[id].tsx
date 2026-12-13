import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { SOURCE_LABEL } from '@/core/collections';
import { formatMoney } from '@/core/money';
import { studentHistory } from '@/core/reports';
import { formatDateShort } from '@/core/share';
import { getStudent, markExempt, setStudentStatus, studentEventStatuses, voidExemption } from '@/core/students';
import type { CollectionSource } from '@/core/types';
import { run, useSafeQuery, useSemester } from '@/state/store';
import { Button, Card, Divider, EmptyState, IconButton, Pill, Row, Screen, SectionTitle, StatusPill, Text } from '@/ui/components';
import { askReason, askText } from '@/ui/dialogs';
import { ReadOnlyBanner, Title } from '@/ui/layout';
import { HistoryList } from '@/ui/rows';
import { space, useColors } from '@/ui/theme';

export default function StudentDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const c = useColors();
  const { readOnly } = useSemester();
  const data = useSafeQuery(
    (db) => ({ student: getStudent(db, Number(id)), statuses: studentEventStatuses(db, Number(id)), history: studentHistory(db, Number(id)) }),
    [id],
  );
  if (!data) return <EmptyState icon="alert-circle-outline" title="Student not found" />;
  const { student: st, statuses, history } = data;
  const editable = !readOnly;
  const owed = statuses.filter((s) => s.status === 'unpaid').reduce((a, s) => a + s.event.amount_cents, 0);

  const exempt = async (eventId: number, eventName: string) => {
    const reason = await askText({ title: `Exempt from ${eventName}?`, message: `${st.full_name} won't be expected to pay.`, placeholder: 'Reason (e.g. scholar, medical leave)', confirmLabel: 'Exempt' });
    if (reason) run((db) => markExempt(db, st.id, eventId, reason));
  };
  const unexempt = async (exemptionId: number) => {
    const reason = await askReason('Remove exemption?', 'The student will be expected to pay again.', 'Remove');
    if (reason) run((db) => voidExemption(db, exemptionId, reason));
  };
  const toggleDropped = async () => {
    const dropping = st.status === 'active';
    const reason = await askText({
      title: dropping ? `Mark ${st.full_name} as dropped?` : `Reactivate ${st.full_name}?`,
      message: dropping ? "They'll be left out of unpaid lists. Their payments are kept." : undefined,
      placeholder: 'Reason (optional)',
      required: false,
      confirmLabel: dropping ? 'Mark dropped' : 'Reactivate',
      destructive: dropping,
    });
    if (reason === null) return;
    run((db) => setStudentStatus(db, st.id, dropping ? 'dropped' : 'active', reason));
  };

  return (
    <Screen>
      <Title title="Student" right={editable ? <IconButton icon="create-outline" label="Edit student" onPress={() => router.push({ pathname: '/student-form', params: { id: st.id } })} /> : undefined} />
      <ReadOnlyBanner />
      <View style={{ gap: 4 }}>
        <Text variant="h1" selectable>{st.full_name}</Text>
        <Row gap={6}>
          <Text variant="small">
            {st.section_name}
            {st.student_no ? ` · ${st.student_no}` : ''}
          </Text>
          {st.status === 'dropped' ? <Pill label="Dropped" tone="danger" /> : null}
        </Row>
        {owed > 0 && st.status === 'active' ? <Text variant="small" color={c.warning}>Still owes {formatMoney(owed)}</Text> : null}
      </View>

      <SectionTitle>Events</SectionTitle>
      {statuses.length === 0 ? <Text variant="small">No events yet.</Text> : null}
      <Card>
        {statuses.map((s, i) => (
          <View key={s.event.id}>
            {i > 0 ? <Divider /> : null}
            <View style={{ padding: space.lg, gap: space.sm }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{s.event.name}</Text>
                  <Text variant="small">
                    {formatMoney(s.event.amount_cents)}
                    {s.status === 'paid' && s.paidAt ? ` · ${SOURCE_LABEL[s.source as CollectionSource]}${s.repName ? ` (${s.repName})` : ''} · ${formatDateShort(s.paidAt)}` : ''}
                    {s.status === 'exempt' ? ` · ${s.exemptReason}` : ''}
                  </Text>
                </View>
                <StatusPill status={s.status} />
              </Row>
              {s.status === 'paid' && s.collectionId ? (
                <Button label="View payment" variant="ghost" compact onPress={() => router.push({ pathname: '/collection/[id]', params: { id: s.collectionId! } })} style={{ alignSelf: 'flex-start' }} />
              ) : null}
              {editable && s.status === 'unpaid' && st.status === 'active' ? (
                <Row gap={space.sm}>
                  <Button label="Record payment" compact icon="cash-outline" onPress={() => router.push({ pathname: '/pay', params: { studentId: st.id, eventId: s.event.id } })} />
                  <Button label="Exempt" compact variant="ghost" onPress={() => exempt(s.event.id, s.event.name)} />
                </Row>
              ) : null}
              {editable && s.status === 'exempt' && s.exemptionId ? (
                <Button label="Remove exemption" compact variant="ghost" onPress={() => unexempt(s.exemptionId!)} style={{ alignSelf: 'flex-start' }} />
              ) : null}
            </View>
          </View>
        ))}
      </Card>

      {editable ? (
        <Button
          label={st.status === 'active' ? 'Mark as dropped' : 'Reactivate student'}
          variant={st.status === 'active' ? 'danger' : 'secondary'}
          icon={st.status === 'active' ? 'person-remove-outline' : 'person-add-outline'}
          onPress={toggleDropped}
        />
      ) : null}

      <SectionTitle>History</SectionTitle>
      <HistoryList entries={history} />
    </Screen>
  );
}
