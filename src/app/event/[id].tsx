import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { listCollections } from '@/core/collections';
import { todayIso } from '@/core/common';
import { listExpenses, listLoans } from '@/core/funds';
import { formatMoney, formatMoneyShort } from '@/core/money';
import { eventSummary, sectionProgress, unpaidStudents } from '@/core/reports';
import { formatDate, unpaidListText } from '@/core/share';
import { shareText } from '@/platform/files';
import { getDb, showError, useSafeQuery, useSemester } from '@/state/store';
import { Button, Card, Divider, EmptyState, IconButton, KeyValue, List, ListItem, Money, ProgressBar, Row, Screen, SectionTitle, Segmented, Stat, Text } from '@/ui/components';
import { ReadOnlyBanner, Title } from '@/ui/layout';
import { CollectionRow, ExpenseRow } from '@/ui/rows';
import { space, useColors } from '@/ui/theme';

type Tab = 'sections' | 'collections' | 'fund';

export default function EventDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const c = useColors();
  const { readOnly } = useSemester();
  const [tab, setTab] = useState<Tab>('sections');
  const data = useSafeQuery((db) => {
    const s = eventSummary(db, Number(id));
    if (!s) return null;
    return {
      s,
      sections: sectionProgress(db, s.event.id),
      collections: listCollections(db, s.event.semester_id, { eventId: s.event.id }),
      expenses: listExpenses(db, s.event.semester_id, s.fundId),
      loans: listLoans(db, s.event.semester_id, s.fundId),
    };
  }, [id]);

  if (!data) return <EmptyState icon="alert-circle-outline" title="Event not found" />;
  const { s, sections, collections, expenses, loans } = data;
  const ev = s.event;
  const expectedStudents = s.activeStudents - s.exemptCount;

  const shareAll = async () => {
    try {
      await shareText(unpaidListText(ev, unpaidStudents(getDb(), ev.id), todayIso()));
    } catch (e) {
      showError(e);
    }
  };

  return (
    <Screen>
      <Title title={ev.name} right={!readOnly ? <IconButton icon="create-outline" label="Edit event" onPress={() => router.push({ pathname: '/event-form', params: { id: ev.id } })} /> : undefined} />
      <ReadOnlyBanner />
      <View style={{ gap: space.sm }}>
        <Text variant="small">
          {formatMoney(ev.amount_cents)} per student{ev.due_date ? ` · deadline ${formatDate(ev.due_date)}` : ''}
        </Text>
        <ProgressBar value={s.paidCount} total={expectedStudents} height={10} />
        <Text variant="small">
          {s.paidCount} of {expectedStudents} paid · {s.unpaidCount} unpaid{s.exemptCount ? ` · ${s.exemptCount} exempt` : ''}
        </Text>
        {ev.notes ? <Text variant="small">{ev.notes}</Text> : null}
      </View>
      <Row gap={space.sm}>
        <Stat label="Collected" value={formatMoneyShort(s.collectedCents)} />
        <Stat label="Outstanding" value={formatMoneyShort(s.outstandingCents)} />
        <Stat label="Fund balance" value={formatMoneyShort(s.balanceCents)} tone={s.balanceCents < 0 ? 'danger' : undefined} />
      </Row>
      {!readOnly ? (
        <Row gap={space.sm}>
          <Button label="Remittance" variant="primary" icon="people" onPress={() => router.push({ pathname: '/remit', params: { eventId: ev.id } })} style={{ flex: 1 }} />
          <Button label="Share unpaid" icon="share-social-outline" onPress={shareAll} style={{ flex: 1 }} />
        </Row>
      ) : (
        <Button label="Share unpaid list" icon="share-social-outline" onPress={shareAll} />
      )}

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'sections', label: 'By section' },
          { value: 'collections', label: `Collections (${collections.length})` },
          { value: 'fund', label: 'Fund' },
        ]}
      />

      {tab === 'sections' ? (
        <Card>
          {sections.map((p, i) => {
            const exp = p.active - p.exempt;
            return (
              <View key={p.sectionId}>
                {i > 0 ? <Divider /> : null}
                <ListItem
                  onPress={() => router.push({ pathname: '/event-section', params: { eventId: ev.id, sectionId: p.sectionId } })}
                  title={
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Text variant="bodyStrong">{p.sectionName}</Text>
                      <Text variant="small">
                        {p.paid}/{exp}
                      </Text>
                    </Row>
                  }
                  subtitle={
                    <View style={{ gap: 6, marginTop: 4 }}>
                      <ProgressBar value={p.paid} total={exp} />
                      <Text variant="caption">
                        {p.unpaid === 0 && exp > 0 ? 'Everyone paid' : `${p.unpaid} unpaid`}
                        {p.repName ? ` · ${p.repName}` : ''} · {formatMoney(p.collectedCents)}
                      </Text>
                    </View>
                  }
                  chevron
                />
              </View>
            );
          })}
        </Card>
      ) : null}

      {tab === 'collections' ? (
        <List
          items={collections}
          keyOf={(r) => r.id}
          empty={<Text variant="small">Nothing collected yet.</Text>}
          render={(r) => <CollectionRow item={r} hideEvent onPress={() => router.push({ pathname: '/collection/[id]', params: { id: r.id } })} />}
        />
      ) : null}

      {tab === 'fund' ? (
        <>
          <Card style={{ paddingVertical: space.sm }}>
            <KeyValue label="Collected" value={formatMoney(s.collectedCents)} />
            <KeyValue label="Spent" value={formatMoney(-s.spentCents)} />
            {s.lentOutCents ? <KeyValue label="Lent to other funds" value={formatMoney(-s.lentOutCents)} valueColor={c.warning} /> : null}
            {s.borrowedCents ? <KeyValue label="Borrowed from other funds" value={formatMoney(s.borrowedCents)} valueColor={c.warning} /> : null}
            <KeyValue label="Balance" value={<Money cents={s.balanceCents} colorize />} />
            {ev.budget_cents ? (
              <KeyValue label="Budget used" value={`${formatMoney(s.spentCents)} of ${formatMoney(ev.budget_cents)}`} valueColor={s.spentCents > ev.budget_cents ? c.danger : undefined} />
            ) : null}
          </Card>
          {!readOnly ? <Button label="Add expense" icon="receipt-outline" onPress={() => router.push({ pathname: '/expense-form', params: { fundId: s.fundId } })} /> : null}
          <SectionTitle>Expenses</SectionTitle>
          <List
            items={expenses}
            keyOf={(x) => x.id}
            empty={<Text variant="small">No expenses yet.</Text>}
            render={(x) => <ExpenseRow item={x} onPress={() => router.push({ pathname: '/expense/[id]', params: { id: x.id } })} />}
          />
          {loans.length ? (
            <>
              <SectionTitle>Loans</SectionTitle>
              <List
                items={loans}
                keyOf={(l) => l.id}
                render={(l) => (
                  <ListItem
                    onPress={() => router.push({ pathname: '/loan/[id]', params: { id: l.id } })}
                    title={l.from_fund_id === s.fundId ? `Lent to ${l.to_name}` : `Borrowed from ${l.from_name}`}
                    subtitle={l.outstanding_cents ? `${formatMoney(l.outstanding_cents)} still owed` : 'Fully repaid'}
                    right={<Money cents={l.amount_cents} />}
                    chevron
                  />
                )}
              />
            </>
          ) : null}
          <Button label="Open fund" variant="ghost" onPress={() => router.push({ pathname: '/fund/[id]', params: { id: s.fundId } })} />
        </>
      ) : null}
    </Screen>
  );
}
