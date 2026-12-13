import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { listHeldByAdviser, listTurnovers } from '@/core/adviser';
import { listCollections } from '@/core/collections';
import { listExpenses, listFundSummaries, listLoans } from '@/core/funds';
import { formatMoney } from '@/core/money';
import { formatDateShort } from '@/core/share';
import type { CollectionSource } from '@/core/types';
import { useQuery, useSemester } from '@/state/store';
import { Button, Card, Chips, Divider, EmptyState, KeyValue, List, ListItem, Money, Row, Screen, SectionTitle, Segmented, Stat, Text } from '@/ui/components';
import { ReadOnlyBanner, TabHeader } from '@/ui/layout';
import { CollectionRow, ExpenseRow } from '@/ui/rows';
import { space, useColors } from '@/ui/theme';

type Tab = 'collections' | 'expenses' | 'funds' | 'adviser';

export default function MoneyTab() {
  const c = useColors();
  const { semester } = useSemester();
  const [tab, setTab] = useState<Tab>('collections');

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TabHeader title="Money" subtitle={semester?.name} />
      {!semester ? (
        <EmptyState icon="wallet-outline" title="No semester yet" body="Start a semester from the Home tab first." />
      ) : (
        <>
          <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm, gap: space.sm }}>
            <ReadOnlyBanner />
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: 'collections', label: 'In' },
                { value: 'expenses', label: 'Out' },
                { value: 'funds', label: 'Funds' },
                { value: 'adviser', label: 'Adviser' },
              ]}
            />
          </View>
          {tab === 'collections' ? <Collections semesterId={semester.id} /> : null}
          {tab === 'expenses' ? <Expenses semesterId={semester.id} /> : null}
          {tab === 'funds' ? <Funds semesterId={semester.id} /> : null}
          {tab === 'adviser' ? <Adviser semesterId={semester.id} /> : null}
        </>
      )}
    </View>
  );
}

function Collections({ semesterId }: { semesterId: number }) {
  const router = useRouter();
  const c = useColors();
  const { readOnly } = useSemester();
  const [source, setSource] = useState<CollectionSource | null>(null);
  const [voided, setVoided] = useState(false);
  const rows = useQuery((db) => listCollections(db, semesterId, { source: source ?? undefined, includeVoided: voided }), [semesterId, source, voided]);
  const total = rows.filter((r) => !r.voided_at).reduce((s, r) => s + r.amount_cents, 0);
  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => String(r.id)}
      ItemSeparatorComponent={Divider}
      initialNumToRender={20}
      ListHeaderComponent={
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.md }}>
          <Chips
            value={source}
            onChange={setSource}
            options={[
              { value: 'rep', label: 'Reps' },
              { value: 'direct', label: 'To me' },
              { value: 'adviser', label: 'Via adviser' },
              { value: 'imported', label: 'Imported' },
            ]}
          />
          <Row style={{ justifyContent: 'space-between' }}>
            <Text variant="small">
              {rows.length} record{rows.length === 1 ? '' : 's'} · {formatMoney(total)}
            </Text>
            <Button label={voided ? 'Hide voided' : 'Show voided'} variant="ghost" compact onPress={() => setVoided(!voided)} />
          </Row>
          {!readOnly ? (
            <Row gap={space.sm}>
              <Button label="Remittance" icon="people" variant="primary" onPress={() => router.push('/remit')} style={{ flex: 1 }} />
              <Button label="Payment" icon="person-outline" onPress={() => router.push('/pay')} style={{ flex: 1 }} />
            </Row>
          ) : null}
        </View>
      }
      ListEmptyComponent={<Text variant="small" style={{ paddingHorizontal: space.lg }}>No collections yet.</Text>}
      renderItem={({ item }) => (
        <View style={{ backgroundColor: c.surface }}>
          <CollectionRow item={item} onPress={() => router.push({ pathname: '/collection/[id]', params: { id: item.id } })} />
        </View>
      )}
      contentContainerStyle={{ paddingBottom: space.xxl }}
    />
  );
}


function Expenses({ semesterId }: { semesterId: number }) {
  const router = useRouter();
  const c = useColors();
  const { readOnly } = useSemester();
  const [voided, setVoided] = useState(false);
  const rows = useQuery((db) => listExpenses(db, semesterId, undefined, voided), [semesterId, voided]);
  const total = rows.filter((r) => !r.voided_at).reduce((s, r) => s + r.amount_cents, 0);
  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => String(r.id)}
      ItemSeparatorComponent={Divider}
      ListHeaderComponent={
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.md }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text variant="small">Total spent · {formatMoney(total)}</Text>
            <Button label={voided ? 'Hide voided' : 'Show voided'} variant="ghost" compact onPress={() => setVoided(!voided)} />
          </Row>
          {!readOnly ? <Button label="Add expense" icon="receipt-outline" variant="primary" onPress={() => router.push('/expense-form')} /> : null}
        </View>
      }
      ListEmptyComponent={<Text variant="small" style={{ paddingHorizontal: space.lg }}>No expenses yet.</Text>}
      renderItem={({ item }) => (
        <View style={{ backgroundColor: c.surface }}>
          <ExpenseRow item={item} onPress={() => router.push({ pathname: '/expense/[id]', params: { id: item.id } })} />
        </View>
      )}
      contentContainerStyle={{ paddingBottom: space.xxl }}
    />
  );
}


function Funds({ semesterId }: { semesterId: number }) {
  const router = useRouter();
  const c = useColors();
  const { readOnly } = useSemester();
  const funds = useQuery((db) => listFundSummaries(db, semesterId), [semesterId]);
  const loans = useQuery((db) => listLoans(db, semesterId).filter((l) => l.outstanding_cents > 0), [semesterId]);
  return (
    <Screen>
      <Text variant="small">Each event has its own fund. The General fund is for needs not tied to an event. Money lent between funds stays owed until it's repaid.</Text>
      {funds.map((f) => (
        <Card key={f.id} onPress={() => router.push({ pathname: '/fund/[id]', params: { id: f.id } })} style={{ paddingVertical: space.sm }}>
          <Row style={{ paddingHorizontal: space.lg, paddingTop: space.sm, justifyContent: 'space-between' }}>
            <Text variant="h3" style={{ flex: 1 }} numberOfLines={1}>{f.name}</Text>
            <Money cents={f.balance_cents} variant="h3" colorize />
          </Row>
          <KeyValue label={f.event_id ? 'Collected' : 'Opening balance'} value={formatMoney(f.event_id ? f.collected_cents : f.opening_cents)} />
          {f.spent_cents ? <KeyValue label="Spent" value={formatMoney(-f.spent_cents)} /> : null}
          {f.lent_out_cents ? <KeyValue label="Lent to other funds" value={formatMoney(-f.lent_out_cents)} valueColor={c.warning} /> : null}
          {f.borrowed_cents ? <KeyValue label="Borrowed (still owed)" value={formatMoney(f.borrowed_cents)} valueColor={c.warning} /> : null}
          {f.budget_cents ? <KeyValue label="Budget used" value={`${formatMoney(f.spent_cents)} of ${formatMoney(f.budget_cents)}`} valueColor={f.spent_cents > f.budget_cents ? c.danger : undefined} /> : null}
        </Card>
      ))}
      <SectionTitle>Money still owed between funds</SectionTitle>
      <List
        items={loans}
        keyOf={(l) => l.id}
        empty={<Text variant="small">Nothing is owed.</Text>}
        render={(l) => (
          <ListItem
            onPress={() => router.push({ pathname: '/loan/[id]', params: { id: l.id } })}
            title={`${l.to_name} owes ${l.from_name}`}
            subtitle={`${formatDateShort(l.lent_at)} · ${l.reason}`}
            right={<Money cents={l.outstanding_cents} />}
            chevron
          />
        )}
      />
      {!readOnly ? <Button label="Lend between funds" icon="swap-horizontal" onPress={() => router.push('/loan-form')} /> : null}
    </Screen>
  );
}

function Adviser({ semesterId }: { semesterId: number }) {
  const router = useRouter();
  const { readOnly } = useSemester();
  const held = useQuery((db) => listHeldByAdviser(db, semesterId), [semesterId]);
  const turnovers = useQuery((db) => listTurnovers(db, semesterId), [semesterId]);
  const total = held.reduce((s, h) => s + h.amount_cents, 0);
  return (
    <Screen>
      <Row gap={space.sm}>
        <Stat label="Held by adviser" value={formatMoney(total)} />
        <Stat label="Payments" value={String(held.length)} />
      </Row>
      {!readOnly && held.length > 0 ? <Button label="Record turnover" icon="arrow-down-circle-outline" variant="primary" onPress={() => router.push('/turnover')} /> : null}
      <SectionTitle>Not yet turned over</SectionTitle>
      <List
        items={held}
        keyOf={(h) => h.collection_id}
        empty={<Text variant="small">The adviser isn't holding any money.</Text>}
        render={(h) => (
          <ListItem
            onPress={() => router.push({ pathname: '/collection/[id]', params: { id: h.collection_id } })}
            title={h.student_name}
            subtitle={`${formatDateShort(h.received_at)} · ${h.event_name}${h.section_name ? ` · ${h.section_name}` : ''}`}
            right={<Money cents={h.amount_cents} />}
          />
        )}
      />
      <SectionTitle>Turnovers</SectionTitle>
      <List
        items={turnovers}
        keyOf={(t) => t.id}
        empty={<Text variant="small">None yet.</Text>}
        render={(t) => (
          <ListItem
            onPress={() => router.push({ pathname: '/turnover/[id]', params: { id: t.id } })}
            title={formatMoney(t.amount_cents)}
            subtitle={`${formatDateShort(t.received_at)} · ${t.item_count} payment${t.item_count === 1 ? '' : 's'}`}
            chevron
          />
        )}
      />
    </Screen>
  );
}
