import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { todayIso } from '@/core/common';
import { formatMoney } from '@/core/money';
import { eventSummaries } from '@/core/reports';
import { formatDate } from '@/core/share';
import { useQuery, useSemester } from '@/state/store';
import { Button, Card, EmptyState, IconButton, Pill, ProgressBar, Row, Screen, Text } from '@/ui/components';
import { ReadOnlyBanner, TabHeader } from '@/ui/layout';
import { space, useColors } from '@/ui/theme';

export default function Events() {
  const router = useRouter();
  const c = useColors();
  const { semester, readOnly } = useSemester();
  const events = useQuery((db) => (semester ? eventSummaries(db, semester.id) : []), [semester?.id]);
  const today = todayIso();

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TabHeader
        title="Events"
        subtitle={semester?.name}
        right={semester && !readOnly ? <IconButton icon="add-circle-outline" label="New event" onPress={() => router.push('/event-form')} /> : null}
      />
      <Screen>
        <ReadOnlyBanner />
        {!semester ? (
          <EmptyState icon="calendar-outline" title="No semester yet" body="Start a semester from the Home tab first." />
        ) : events.length === 0 ? (
          <EmptyState
            icon="calendar-outline"
            title="Create your first event"
            body="An event is anything students contribute to, like an org fee or sportsfest. Every student pays the same amount."
            action={!readOnly ? <Button label="New event" variant="primary" icon="add" onPress={() => router.push('/event-form')} /> : undefined}
          />
        ) : (
          events.map((e) => {
            const expectedStudents = e.activeStudents - e.exemptCount;
            const overdue = e.event.due_date && e.event.due_date < today && e.unpaidCount > 0;
            return (
              <Card key={e.event.id} onPress={() => router.push({ pathname: '/event/[id]', params: { id: e.event.id } })} style={{ padding: space.lg, gap: space.sm }}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="h3">{e.event.name}</Text>
                    <Text variant="small">
                      {formatMoney(e.event.amount_cents)} each
                      {e.event.due_date ? ` · due ${formatDate(e.event.due_date)}` : ''}
                    </Text>
                  </View>
                  {e.unpaidCount === 0 && expectedStudents > 0 ? <Pill label="Complete" tone="success" icon="checkmark" /> : overdue ? <Pill label="Past due" tone="danger" /> : null}
                </Row>
                <ProgressBar value={e.paidCount} total={expectedStudents} height={8} />
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text variant="small">
                    {e.paidCount}/{expectedStudents} paid{e.exemptCount ? ` · ${e.exemptCount} exempt` : ''}
                  </Text>
                  <Text variant="bodyStrong">{formatMoney(e.collectedCents)}</Text>
                </Row>
              </Card>
            );
          })
        )}
      </Screen>
    </View>
  );
}
