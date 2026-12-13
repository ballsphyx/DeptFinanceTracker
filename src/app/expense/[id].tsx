import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { addAttachments, listAttachments } from '@/core/collections';
import { todayIso } from '@/core/common';
import { getExpense, voidExpense } from '@/core/funds';
import { formatMoney } from '@/core/money';
import { listHistory } from '@/core/reports';
import { formatDate } from '@/core/share';
import { run, useSafeQuery, useSemester } from '@/state/store';
import { Banner, Button, Card, EmptyState, KeyValue, Money, Row, Screen, SectionTitle, Text } from '@/ui/components';
import { askReason } from '@/ui/dialogs';
import { Title } from '@/ui/layout';
import { PhotoStrip } from '@/ui/photos';
import { HistoryList } from '@/ui/rows';
import { space, useColors } from '@/ui/theme';

export default function ExpenseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const c = useColors();
  const { readOnly } = useSemester();
  const data = useSafeQuery(
    (db) => ({ x: getExpense(db, Number(id)), photos: listAttachments(db, 'expense', Number(id)), history: listHistory(db, { entity: 'expense', entityId: Number(id) }) }),
    [id],
  );
  if (!data) return <EmptyState icon="alert-circle-outline" title="Expense not found" />;
  const { x, photos, history } = data;
  const voided = !!x.voided_at;
  const editable = !readOnly && !voided;

  const doVoid = async () => {
    const reason = await askReason('Void this expense?', `${formatMoney(x.amount_cents)} goes back into ${x.fund_name}. It stays in the history.`);
    if (reason) run((db) => voidExpense(db, x.id, reason));
  };

  return (
    <Screen>
      <Title title="Expense" />
      {voided ? <Banner tone="danger" icon="close-circle-outline">Voided on {formatDate(todayIso(new Date(x.voided_at!)))}. Reason: {x.void_reason}</Banner> : null}
      <View style={{ alignItems: 'center', gap: 2, paddingVertical: space.sm }}>
        <Money cents={-x.amount_cents} variant="h1" style={voided ? { textDecorationLine: 'line-through', color: c.muted } : { color: c.danger }} />
        <Text variant="body">{x.description}</Text>
      </View>
      <Card style={{ paddingVertical: space.sm }}>
        <KeyValue label="Fund" value={x.fund_name} />
        <KeyValue label="Date" value={formatDate(x.spent_at)} />
        {x.payee ? <KeyValue label="Paid to" value={x.payee} /> : null}
      </Card>
      <SectionTitle>Receipt photos</SectionTitle>
      <PhotoStrip files={photos.map((p) => p.file_name)} readOnly={!editable} onAdd={(names) => run((db) => addAttachments(db, 'expense', x.id, names))} />
      {editable ? (
        <Row gap={space.sm}>
          <Button label="Edit" icon="create-outline" onPress={() => router.push({ pathname: '/expense-form', params: { id: x.id } })} style={{ flex: 1 }} />
          <Button label="Void" icon="close-circle-outline" variant="danger" onPress={doVoid} style={{ flex: 1 }} />
        </Row>
      ) : null}
      <SectionTitle>History</SectionTitle>
      <HistoryList entries={history} />
    </Screen>
  );
}
