import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { listHeldByAdviser, recordTurnover } from '@/core/adviser';
import { todayIso } from '@/core/common';
import { formatMoney } from '@/core/money';
import { formatDateShort } from '@/core/share';
import { run, useQuery, useSemester } from '@/state/store';
import { Banner, Button, Checkbox, Divider, EmptyState, Footer, Row, Screen, Text } from '@/ui/components';
import { DateField, TextField } from '@/ui/fields';
import { Title } from '@/ui/layout';
import { space, useColors } from '@/ui/theme';

export default function RecordTurnover() {
  const router = useRouter();
  const c = useColors();
  const { semester, readOnly } = useSemester();
  const held = useQuery((db) => (semester ? listHeldByAdviser(db, semester.id) : []), [semester?.id]);
  const [picked, setPicked] = useState<Set<number>>(() => new Set(held.map((h) => h.collection_id)));
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  if (!semester) return <EmptyState icon="school-outline" title="No semester yet" />;
  if (readOnly) return <Screen><Title title="Adviser turnover" /><Banner tone="neutral">This semester is read-only.</Banner></Screen>;
  const total = held.filter((h) => picked.has(h.collection_id)).reduce((s, h) => s + h.amount_cents, 0);

  const save = () => {
    const id = run((db) => recordTurnover(db, semester.id, { collectionIds: [...picked], receivedAt: date, note }));
    if (id) router.replace({ pathname: '/turnover/[id]', params: { id } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Title title="Adviser turnover" />
      <FlatList
        data={held}
        keyExtractor={(h) => String(h.collection_id)}
        ItemSeparatorComponent={Divider}
        ListHeaderComponent={
          <View style={{ padding: space.lg, gap: space.md }}>
            <Text variant="small">Tick the payments the adviser handed to you.</Text>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="small">{picked.size} of {held.length} picked</Text>
              <Button
                label={picked.size === held.length ? 'Clear all' : 'Select all'}
                variant="ghost"
                compact
                onPress={() => setPicked(picked.size === held.length ? new Set() : new Set(held.map((h) => h.collection_id)))}
              />
            </Row>
          </View>
        }
        ListEmptyComponent={<Text variant="small" style={{ padding: space.lg }}>The adviser isn't holding any payments.</Text>}
        renderItem={({ item }) => {
          const on = picked.has(item.collection_id);
          return (
            <Pressable
              onPress={() =>
                setPicked((p) => {
                  const n = new Set(p);
                  if (n.has(item.collection_id)) n.delete(item.collection_id);
                  else n.add(item.collection_id);
                  return n;
                })
              }
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, backgroundColor: on ? c.accentSoft : c.surface }}
            >
              <Checkbox checked={on} />
              <View style={{ flex: 1 }}>
                <Text variant="body">{item.student_name}</Text>
                <Text variant="small">
                  {item.event_name} · {formatDateShort(item.received_at)}
                  {item.section_name ? ` · ${item.section_name}` : ''}
                </Text>
              </View>
              <Text variant="bodyStrong">{formatMoney(item.amount_cents)}</Text>
            </Pressable>
          );
        }}
        ListFooterComponent={
          <View style={{ padding: space.lg, gap: space.md }}>
            <DateField label="Date received" value={date} onChange={setDate} />
            <TextField label="Note" value={note} onChangeText={setNote} placeholder="Optional" />
          </View>
        }
      />
      <Footer>
        <Button label={`Receive ${formatMoney(total)}`} variant="primary" icon="checkmark" onPress={save} disabled={picked.size === 0} />
      </Footer>
    </View>
  );
}
