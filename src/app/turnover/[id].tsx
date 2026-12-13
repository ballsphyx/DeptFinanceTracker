import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { getTurnover, voidTurnover } from '@/core/adviser';
import { formatMoney } from '@/core/money';
import { listHistory } from '@/core/reports';
import { formatDate, formatDateShort } from '@/core/share';
import { run, useSafeQuery, useSemester } from '@/state/store';
import { Banner, Button, Card, EmptyState, KeyValue, List, ListItem, Money, Screen, SectionTitle, Text } from '@/ui/components';
import { askReason } from '@/ui/dialogs';
import { Title } from '@/ui/layout';
import { HistoryList } from '@/ui/rows';
import { space, useColors } from '@/ui/theme';

export default function TurnoverDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const c = useColors();
  const { readOnly } = useSemester();
  const data = useSafeQuery((db) => ({ ...getTurnover(db, Number(id)), history: listHistory(db, { entity: 'turnover', entityId: Number(id) }) }), [id]);
  if (!data) return <EmptyState icon="alert-circle-outline" title="Not found" />;
  const { turnover: t, items, history } = data;
  const voided = !!t.voided_at;

  return (
    <Screen>
      <Title title="Adviser turnover" />
      {voided ? <Banner tone="danger" icon="close-circle-outline">Voided. Reason: {t.void_reason}</Banner> : null}
      <View style={{ alignItems: 'center', paddingVertical: space.sm, gap: 2 }}>
        <Money cents={t.amount_cents} variant="h1" style={voided ? { textDecorationLine: 'line-through', color: c.muted } : undefined} />
        <Text variant="small">Received {formatDate(t.received_at)}</Text>
      </View>
      {t.note ? (
        <Card style={{ paddingVertical: space.sm }}>
          <KeyValue label="Note" value={t.note} />
        </Card>
      ) : null}
      <SectionTitle>Payments ({items.length})</SectionTitle>
      <List
        items={items}
        keyOf={(i) => i.collection_id}
        render={(i) => (
          <ListItem
            onPress={() => router.push({ pathname: '/collection/[id]', params: { id: i.collection_id } })}
            title={i.student_name}
            subtitle={`${i.event_name} · paid ${formatDateShort(i.received_at)}`}
            right={<Text variant="bodyStrong">{formatMoney(i.amount_cents)}</Text>}
          />
        )}
      />
      {!readOnly && !voided ? (
        <Button
          label="Void turnover"
          variant="danger"
          icon="close-circle-outline"
          onPress={async () => {
            const reason = await askReason('Void this turnover?', 'These payments will show as still held by the adviser.');
            if (reason) run((db) => voidTurnover(db, t.id, reason));
          }}
        />
      ) : null}
      <SectionTitle>History</SectionTitle>
      <HistoryList entries={history} />
    </Screen>
  );
}
