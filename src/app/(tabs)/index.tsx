import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { getSetting, todayIso } from '@/core/common';
import { formatMoneyShort, formatMoney } from '@/core/money';
import { eventSummaries, listHistory, overview } from '@/core/reports';
import { formatDateShort } from '@/core/share';
import { useQuery, useSemester } from '@/state/store';
import { Banner, Button, Card, EmptyState, IconButton, List, ListItem, ProgressBar, Row, Screen, SectionTitle, Stat, Text } from '@/ui/components';
import { ReadOnlyBanner, TabHeader } from '@/ui/layout';
import { space, useColors } from '@/ui/theme';

const DAY = 24 * 60 * 60 * 1000;

export default function Home() {
  const router = useRouter();
  const c = useColors();
  const { semester, readOnly } = useSemester();
  const data = useQuery(
    (db) => {
      if (!semester) return null;
      return {
        o: overview(db, semester.id),
        events: eventSummaries(db, semester.id).slice(0, 4),
        recent: listHistory(db, { semesterId: semester.id, limit: 6 }),
        lastBackup: getSetting(db, 'last_backup_at'),
        now: Date.now(),
      };
    },
    [semester?.id],
  );

  if (!semester || !data) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <TabHeader title="Welcome" />
        <Screen>
          <EmptyState
            icon="school-outline"
            title="Start your first semester"
            body="Import your student list from Excel. Each sheet can be a year level, with names and sections. Existing payment columns can be imported too."
            action={
              <View style={{ gap: space.sm }}>
                <Button label="Import student list" variant="primary" icon="document-outline" onPress={() => router.push({ pathname: '/import', params: { mode: 'new' } })} />
                <Button label="Restore a backup" icon="cloud-download-outline" onPress={() => router.push('/backup')} />
              </View>
            }
          />
        </Screen>
      </View>
    );
  }

  const { o, events, recent, lastBackup, now } = data;
  const backupAge = lastBackup ? Math.floor((now - Date.parse(lastBackup)) / DAY) : null;
  const needsBackup = !readOnly && (backupAge === null ? o.collectedCents > 0 || o.spentCents > 0 : backupAge >= 7);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TabHeader
        title={semester.name}
        subtitle="Department contributions"
        right={<IconButton icon="swap-horizontal" label="Switch semester" onPress={() => router.push('/semesters')} />}
      />
      <Screen>
        <ReadOnlyBanner />
        {needsBackup ? (
          <Banner icon="cloud-upload-outline" onPress={() => router.push('/backup')} action="Back up">
            {backupAge === null ? "You haven't backed up yet." : `Last backup was ${backupAge} days ago.`}
          </Banner>
        ) : null}

        <View style={{ gap: space.sm }}>
          <Row gap={space.sm}>
            <Stat label="Cash in hand" value={formatMoneyShort(o.inHandCents)} tone={o.inHandCents < 0 ? 'danger' : 'accent'} />
            <Stat label="Held by adviser" value={formatMoneyShort(o.heldByAdviserCents)} />
          </Row>
          <Row gap={space.sm}>
            <Stat label="Total spent" value={formatMoneyShort(o.spentCents)} />
            <Stat label="Balance" value={formatMoneyShort(o.balanceCents)} tone={o.balanceCents < 0 ? 'danger' : undefined} />
          </Row>
          <Text variant="caption">Total collected this semester: {formatMoney(o.collectedCents)}</Text>
        </View>

        {!readOnly ? (
          <View style={{ gap: space.sm }}>
            <Button label="Record remittance" variant="primary" icon="people" onPress={() => router.push('/remit')} />
            <Row gap={space.sm}>
              <Button label="Payment" icon="person-outline" onPress={() => router.push('/pay')} style={{ flex: 1 }} />
              <Button label="Add expense" icon="receipt-outline" onPress={() => router.push('/expense-form')} style={{ flex: 1 }} />
            </Row>
          </View>
        ) : null}

        <SectionTitle action={<Button label="All events" variant="ghost" compact onPress={() => router.push('/events')} />}>Events</SectionTitle>
        {events.length === 0 ? (
          <Card style={{ padding: space.lg, gap: space.sm }}>
            <Text variant="small">No events yet. Create one to start collecting.</Text>
            {!readOnly ? <Button label="New event" icon="add" onPress={() => router.push('/event-form')} compact /> : null}
          </Card>
        ) : (
          <List
            items={events}
            keyOf={(e) => e.event.id}
            render={(e) => (
              <ListItem
                onPress={() => router.push({ pathname: '/event/[id]', params: { id: e.event.id } })}
                title={e.event.name}
                subtitle={
                  <View style={{ gap: 6, marginTop: 4 }}>
                    <ProgressBar value={e.paidCount} total={e.activeStudents - e.exemptCount} />
                    <Text variant="caption">
                      {e.paidCount} of {e.activeStudents - e.exemptCount} paid · {e.unpaidCount} unpaid
                    </Text>
                  </View>
                }
                right={<Text variant="bodyStrong">{formatMoneyShort(e.collectedCents)}</Text>}
              />
            )}
          />
        )}

        <SectionTitle action={<Button label="History" variant="ghost" compact onPress={() => router.push('/history')} />}>Recent activity</SectionTitle>
        <List
          items={recent}
          keyOf={(h) => h.id}
          empty={<Text variant="small">Nothing recorded yet.</Text>}
          render={(h) => (
            <ListItem
              title={<Text variant="small" color={c.text} numberOfLines={2}>{h.summary}</Text>}
              subtitle={h.reason ? `Reason: ${h.reason}` : undefined}
              right={<Text variant="caption">{formatDateShort(todayIso(new Date(h.at)))}</Text>}
            />
          )}
        />
      </Screen>
    </View>
  );
}
