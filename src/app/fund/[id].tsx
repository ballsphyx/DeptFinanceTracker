import { useLocalSearchParams, useRouter } from 'expo-router';
import { getFundSummary, listExpenses, listLoans, setOpeningBalance } from '@/core/funds';
import { centsToInput, formatMoney, parseMoney } from '@/core/money';
import { listHistory } from '@/core/reports';
import { showError, run, useSafeQuery, useSemester } from '@/state/store';
import { Button, Card, EmptyState, KeyValue, List, ListItem, Money, Row, Screen, SectionTitle, Text } from '@/ui/components';
import { askText } from '@/ui/dialogs';
import { Title } from '@/ui/layout';
import { ExpenseRow, HistoryList } from '@/ui/rows';
import { space, useColors } from '@/ui/theme';
import { UserError } from '@/core/common';

export default function FundDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const c = useColors();
  const { readOnly } = useSemester();
  const data = useSafeQuery((db) => {
    const f = getFundSummary(db, Number(id));
    return { f, expenses: listExpenses(db, f.semester_id, f.id), loans: listLoans(db, f.semester_id, f.id), history: listHistory(db, { entity: 'fund', entityId: f.id }) };
  }, [id]);
  if (!data) return <EmptyState icon="alert-circle-outline" title="Fund not found" />;
  const { f, expenses, loans, history } = data;

  const editOpening = async () => {
    const v = await askText({ title: 'Opening balance', message: 'Money already in this fund at the start of the semester, such as leftover from last semester.', initial: centsToInput(f.opening_cents), keyboard: 'decimal-pad', confirmLabel: 'Next' });
    if (v === null) return;
    const cents = parseMoney(v);
    if (cents === null) return showError(new UserError('Enter a valid amount.'));
    const reason = await askText({ title: 'Reason for the change', placeholder: 'Leftover from 1st semester', confirmLabel: 'Save' });
    if (reason) run((db) => setOpeningBalance(db, f.id, cents, reason));
  };

  return (
    <Screen>
      <Title title={f.name} />
      <Card style={{ paddingVertical: space.sm }}>
        <Row style={{ justifyContent: 'space-between', paddingHorizontal: space.lg, paddingVertical: space.sm }}>
          <Text variant="h3">Balance</Text>
          <Money cents={f.balance_cents} variant="h2" colorize />
        </Row>
        {f.opening_cents || !f.event_id ? <KeyValue label="Opening balance" value={formatMoney(f.opening_cents)} /> : null}
        {f.event_id ? <KeyValue label="Collected" value={formatMoney(f.collected_cents)} /> : null}
        <KeyValue label="Spent" value={formatMoney(-f.spent_cents)} />
        {f.lent_out_cents ? <KeyValue label="Lent out (still owed to this fund)" value={formatMoney(-f.lent_out_cents)} valueColor={c.warning} /> : null}
        {f.borrowed_cents ? <KeyValue label="Borrowed (this fund still owes)" value={formatMoney(f.borrowed_cents)} valueColor={c.warning} /> : null}
        {f.budget_cents ? <KeyValue label="Budget" value={`${formatMoney(f.spent_cents)} of ${formatMoney(f.budget_cents)} used`} valueColor={f.spent_cents > f.budget_cents ? c.danger : undefined} /> : null}
      </Card>
      {!readOnly ? (
        <Row gap={space.sm}>
          <Button label="Add expense" icon="receipt-outline" onPress={() => router.push({ pathname: '/expense-form', params: { fundId: f.id } })} style={{ flex: 1 }} />
          <Button label="Lend" icon="swap-horizontal" onPress={() => router.push({ pathname: '/loan-form', params: { fromFundId: f.id } })} style={{ flex: 1 }} />
        </Row>
      ) : null}
      {!readOnly && !f.event_id ? <Button label="Set opening balance" variant="ghost" onPress={editOpening} /> : null}
      {f.event_id ? <Button label="Open event" variant="ghost" onPress={() => router.push({ pathname: '/event/[id]', params: { id: f.event_id! } })} /> : null}

      <SectionTitle>Expenses</SectionTitle>
      <List items={expenses} keyOf={(x) => x.id} empty={<Text variant="small">No expenses yet.</Text>} render={(x) => <ExpenseRow item={x} onPress={() => router.push({ pathname: '/expense/[id]', params: { id: x.id } })} />} />

      <SectionTitle>Loans</SectionTitle>
      <List
        items={loans}
        keyOf={(l) => l.id}
        empty={<Text variant="small">No loans.</Text>}
        render={(l) => (
          <ListItem
            onPress={() => router.push({ pathname: '/loan/[id]', params: { id: l.id } })}
            title={l.from_fund_id === f.id ? `Lent to ${l.to_name}` : `Borrowed from ${l.from_name}`}
            subtitle={l.outstanding_cents ? `${formatMoney(l.outstanding_cents)} still owed · ${l.reason}` : `Fully repaid · ${l.reason}`}
            right={<Money cents={l.amount_cents} />}
            chevron
          />
        )}
      />
      {history.length ? (
        <>
          <SectionTitle>History</SectionTitle>
          <HistoryList entries={history} />
        </>
      ) : null}
    </Screen>
  );
}
