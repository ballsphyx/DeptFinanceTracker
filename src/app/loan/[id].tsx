import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { todayIso } from '@/core/common';
import { getLoan, repayLoan, voidLoan, voidRepayment } from '@/core/funds';
import { centsToInput, formatMoney, parseMoney } from '@/core/money';
import { listHistory } from '@/core/reports';
import { formatDate, formatDateShort } from '@/core/share';
import { run, useSafeQuery, useSemester } from '@/state/store';
import { Banner, Button, Card, EmptyState, KeyValue, List, ListItem, Money, Pill, Row, Screen, SectionTitle, Text } from '@/ui/components';
import { askReason } from '@/ui/dialogs';
import { DateField, MoneyField } from '@/ui/fields';
import { Title } from '@/ui/layout';
import { HistoryList } from '@/ui/rows';
import { space, useColors } from '@/ui/theme';

export default function LoanDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const { readOnly } = useSemester();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIso());
  const data = useSafeQuery((db) => ({ ...getLoan(db, Number(id)), history: listHistory(db, { entity: 'loan', entityId: Number(id) }) }), [id]);
  if (!data) return <EmptyState icon="alert-circle-outline" title="Loan not found" />;
  const { loan: l, repayments, history } = data;
  const voided = !!l.voided_at;
  const editable = !readOnly && !voided;
  const cents = parseMoney(amount);

  const repay = () => {
    if (!cents) return;
    const ok = run((db) => repayLoan(db, l.id, cents, date));
    if (ok) setAmount('');
  };

  return (
    <Screen>
      <Title title="Loan" />
      {voided ? <Banner tone="danger" icon="close-circle-outline">Voided. Reason: {l.void_reason}</Banner> : null}
      <View style={{ alignItems: 'center', gap: 4, paddingVertical: space.sm }}>
        <Text variant="small">
          {l.from_name} → {l.to_name}
        </Text>
        <Money cents={l.amount_cents} variant="h1" style={voided ? { textDecorationLine: 'line-through', color: c.muted } : undefined} />
        {!voided ? l.outstanding_cents ? <Pill label={`${formatMoney(l.outstanding_cents)} still owed`} tone="warning" /> : <Pill label="Fully repaid" tone="success" icon="checkmark" /> : null}
      </View>
      <Card style={{ paddingVertical: space.sm }}>
        <KeyValue label="Lent by" value={l.from_name} />
        <KeyValue label="Borrowed by" value={l.to_name} />
        <KeyValue label="Date" value={formatDate(l.lent_at)} />
        <KeyValue label="Repaid" value={formatMoney(l.repaid_cents)} />
        <View style={{ paddingHorizontal: space.lg, paddingVertical: space.sm }}>
          <Text variant="small">Reason</Text>
          <Text variant="body">{l.reason}</Text>
        </View>
      </Card>

      {editable && l.outstanding_cents > 0 ? (
        <Card style={{ padding: space.lg, gap: space.md }}>
          <Text variant="h3">Record a repayment</Text>
          <MoneyField label={`Amount (up to ${formatMoney(l.outstanding_cents)})`} value={amount} onChangeText={setAmount} />
          <Button label="Repay in full" variant="ghost" compact onPress={() => setAmount(centsToInput(l.outstanding_cents))} style={{ alignSelf: 'flex-start' }} />
          <DateField label="Date" value={date} onChange={setDate} />
          <Button label="Save repayment" variant="primary" onPress={repay} disabled={!cents} />
        </Card>
      ) : null}

      <SectionTitle>Repayments</SectionTitle>
      <List
        items={repayments}
        keyOf={(r) => r.id}
        empty={<Text variant="small">None yet.</Text>}
        render={(r) => (
          <ListItem
            muted={!!r.voided_at}
            title={formatMoney(r.amount_cents)}
            subtitle={r.voided_at ? `Voided: ${r.void_reason}` : formatDateShort(r.repaid_at)}
            onLongPress={
              editable && !r.voided_at
                ? async () => {
                    const reason = await askReason('Void this repayment?');
                    if (reason) run((db) => voidRepayment(db, r.id, reason));
                  }
                : undefined
            }
          />
        )}
      />
      {editable && repayments.some((r) => !r.voided_at) ? <Text variant="caption">Long-press a repayment to void it.</Text> : null}

      {editable ? (
        <Row>
          <Button
            label="Void loan"
            variant="danger"
            icon="close-circle-outline"
            style={{ flex: 1 }}
            onPress={async () => {
              const reason = await askReason('Void this loan?', 'Use this only if it was recorded by mistake.');
              if (reason) run((db) => voidLoan(db, l.id, reason));
            }}
          />
        </Row>
      ) : null}
      <SectionTitle>History</SectionTitle>
      <HistoryList entries={history} />
    </Screen>
  );
}
