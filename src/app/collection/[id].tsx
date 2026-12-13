import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { addAttachments, getCollection, SOURCE_LABEL, voidCollection, voidPayment } from '@/core/collections';
import { formatMoney } from '@/core/money';
import { listHistory } from '@/core/reports';
import { todayIso } from '@/core/common';
import { formatDate } from '@/core/share';
import { run, useSafeQuery, useSemester } from '@/state/store';
import { Banner, Button, Card, EmptyState, KeyValue, List, ListItem, Money, Pill, Row, Screen, SectionTitle, Text } from '@/ui/components';
import { askReason } from '@/ui/dialogs';
import { Title } from '@/ui/layout';
import { PhotoStrip } from '@/ui/photos';
import { HistoryList } from '@/ui/rows';
import { space, useColors } from '@/ui/theme';

export default function CollectionDetail() {
  const { id, justSaved } = useLocalSearchParams<{ id: string; justSaved?: string }>();
  const router = useRouter();
  const c = useColors();
  const { readOnly } = useSemester();
  const data = useSafeQuery((db) => {
    const d = getCollection(db, Number(id));
    return { ...d, history: listHistory(db, { entity: 'collection', entityId: Number(id) }) };
  }, [id]);

  if (!data) return <EmptyState icon="alert-circle-outline" title="Not found" />;
  const { collection: col, payments, attachments, history, turnoverId } = data;
  const voided = !!col.voided_at;
  const editable = !readOnly && !voided;
  const active = payments.filter((p) => !p.voided_at);
  const isGroup = col.source === 'rep' || col.source === 'imported';
  const mismatch = col.amount_cents !== col.expected_cents;

  const doVoid = async () => {
    const reason = await askReason(
      'Void this collection?',
      `The ${active.length} student${active.length === 1 ? '' : 's'} in it will go back to unpaid. It stays in the history.`,
    );
    if (reason) run((db) => voidCollection(db, col.id, reason));
  };

  const removeStudent = async (paymentId: number, name: string) => {
    const reason = await askReason(`Remove ${name}?`, "They'll go back to unpaid. If money was returned, edit the amount received afterwards.", 'Remove');
    if (reason) run((db) => voidPayment(db, paymentId, reason));
  };

  return (
    <Screen>
      <Title title={SOURCE_LABEL[col.source]} />
      {justSaved && !voided ? <Banner tone="accent" icon="checkmark-circle-outline">Saved. These students are now marked paid.</Banner> : null}
      {voided ? (
        <Banner tone="danger" icon="close-circle-outline">
          Voided on {formatDate(todayIso(new Date(col.voided_at!)))}. Reason: {col.void_reason}
        </Banner>
      ) : null}

      <View style={{ alignItems: 'center', gap: 2, paddingVertical: space.sm }}>
        <Money cents={col.amount_cents} variant="h1" style={voided ? { textDecorationLine: 'line-through', color: c.muted } : undefined} />
        <Text variant="small">
          {col.event_name} · {formatDate(col.received_at)}
        </Text>
        <Row gap={6} style={{ marginTop: 4 }}>
          {mismatch && isGroup ? <Pill label={`Expected ${formatMoney(col.expected_cents)}`} tone="warning" /> : null}
          {col.source === 'adviser' ? <Pill label={col.turned_over ? 'Turned over' : 'Still with adviser'} tone={col.turned_over ? 'success' : 'neutral'} /> : null}
        </Row>
      </View>

      <Card style={{ paddingVertical: space.sm }}>
        <KeyValue label="Type" value={SOURCE_LABEL[col.source]} />
        {col.section_name ? <KeyValue label="Section" value={col.section_name} /> : null}
        {col.rep_name ? <KeyValue label="Rep" value={col.rep_name} /> : null}
        {isGroup ? <KeyValue label="Students" value={String(active.length)} /> : null}
        {isGroup ? <KeyValue label="Expected" value={formatMoney(col.expected_cents)} /> : null}
        <KeyValue label="Received" value={formatMoney(col.amount_cents)} />
        {mismatch && isGroup ? (
          <KeyValue label="Difference" value={formatMoney(col.amount_cents - col.expected_cents, { sign: true })} valueColor={c.warning} />
        ) : null}
        {col.note ? (
          <View style={{ paddingHorizontal: space.lg, paddingVertical: space.sm, gap: 2 }}>
            <Text variant="small">Note</Text>
            <Text variant="body">{col.note}</Text>
          </View>
        ) : null}
      </Card>

      {turnoverId ? <Button label="View adviser turnover" variant="ghost" onPress={() => router.push({ pathname: '/turnover/[id]', params: { id: turnoverId } })} /> : null}

      {col.source === 'rep' || attachments.length ? (
        <>
          <SectionTitle>Photos</SectionTitle>
          <PhotoStrip
            files={attachments.map((a) => a.file_name)}
            readOnly={!editable}
            onAdd={(names) => run((db) => addAttachments(db, 'collection', col.id, names))}
          />
        </>
      ) : null}

      <SectionTitle>{isGroup ? `Students (${active.length})` : 'Student'}</SectionTitle>
      {isGroup && editable && active.length > 1 ? <Text variant="caption">Long-press a student to remove them from this remittance.</Text> : null}
      <List
        items={payments}
        keyOf={(p) => p.id}
        render={(p) => (
          <ListItem
            title={p.full_name}
            muted={!!p.voided_at}
            subtitle={p.voided_at ? `Removed: ${p.void_reason}` : p.student_no ?? undefined}
            onPress={() => router.push({ pathname: '/student/[id]', params: { id: p.student_id } })}
            onLongPress={editable && !p.voided_at && active.length > 1 ? () => removeStudent(p.id, p.full_name) : undefined}
            chevron
          />
        )}
      />

      {editable ? (
        <Row gap={space.sm}>
          <Button label="Edit" icon="create-outline" onPress={() => router.push({ pathname: '/collection-edit', params: { id: col.id } })} style={{ flex: 1 }} />
          <Button label="Void" icon="close-circle-outline" variant="danger" onPress={doVoid} style={{ flex: 1 }} />
        </Row>
      ) : null}

      <SectionTitle>History</SectionTitle>
      <HistoryList entries={history} />
    </Screen>
  );
}
