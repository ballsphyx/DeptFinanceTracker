import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { todayIso } from '@/core/common';
import { getEvent } from '@/core/events';
import { formatMoney } from '@/core/money';
import { unpaidStudents } from '@/core/reports';
import { formatDateShort, unpaidListText } from '@/core/share';
import { getSection, markExempt, sectionRoster } from '@/core/students';
import type { PayStatus } from '@/core/types';
import { shareText } from '@/platform/files';
import { getDb, run, showError, useSafeQuery, useSemester } from '@/state/store';
import { Button, Divider, EmptyState, ListItem, Row, Segmented, StatusPill, Text } from '@/ui/components';
import { askText } from '@/ui/dialogs';
import { Title } from '@/ui/layout';
import { space, useColors } from '@/ui/theme';

export default function EventSection() {
  const { eventId, sectionId } = useLocalSearchParams<{ eventId: string; sectionId: string }>();
  const router = useRouter();
  const c = useColors();
  const { readOnly } = useSemester();
  const [filter, setFilter] = useState<PayStatus | 'all'>('unpaid');
  const data = useSafeQuery(
    (db) => ({ event: getEvent(db, Number(eventId)), section: getSection(db, Number(sectionId)), roster: sectionRoster(db, Number(eventId), Number(sectionId)) }),
    [eventId, sectionId],
  );
  if (!data) return <EmptyState icon="alert-circle-outline" title="Not found" />;
  const { event, section, roster } = data;
  const counts = { paid: 0, unpaid: 0, exempt: 0 };
  roster.forEach((r) => counts[r.status_for_event]++);
  const shown = filter === 'all' ? roster : roster.filter((r) => r.status_for_event === filter);

  const share = async () => {
    try {
      await shareText(unpaidListText(event, unpaidStudents(getDb(), event.id, section.id), todayIso()));
    } catch (e) {
      showError(e);
    }
  };

  const exempt = async (studentId: number, name: string) => {
    const reason = await askText({ title: `Exempt ${name}?`, message: `From ${event.name}.`, placeholder: 'Reason', confirmLabel: 'Exempt' });
    if (reason) run((db) => markExempt(db, studentId, event.id, reason));
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Title title={section.name} />
      <FlatList
        data={shown}
        keyExtractor={(r) => String(r.id)}
        ItemSeparatorComponent={Divider}
        ListHeaderComponent={
          <View style={{ padding: space.lg, gap: space.md }}>
            <Text variant="small">
              {event.name} · {formatMoney(event.amount_cents)} each{section.rep_name ? ` · Rep: ${section.rep_name}` : ''}
            </Text>
            <Row gap={space.sm}>
              {!readOnly && counts.unpaid > 0 ? (
                <Button label="Remittance" variant="primary" icon="people" onPress={() => router.push({ pathname: '/remit', params: { eventId: event.id, sectionId: section.id } })} style={{ flex: 1 }} />
              ) : null}
              <Button label="Share unpaid" icon="share-social-outline" onPress={share} style={{ flex: 1 }} />
            </Row>
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'unpaid', label: `Unpaid ${counts.unpaid}` },
                { value: 'paid', label: `Paid ${counts.paid}` },
                { value: 'exempt', label: `Exempt ${counts.exempt}` },
                { value: 'all', label: 'All' },
              ]}
            />
            {!readOnly && filter === 'unpaid' && counts.unpaid > 0 ? <Text variant="caption">Long-press a student to mark them exempt.</Text> : null}
          </View>
        }
        ListEmptyComponent={
          <Text variant="small" style={{ paddingHorizontal: space.lg }}>
            {filter === 'unpaid' ? 'Everyone in this section has paid.' : 'Nobody here.'}
          </Text>
        }
        renderItem={({ item }) => (
          <View style={{ backgroundColor: c.surface }}>
            <ListItem
              title={item.full_name}
              subtitle={item.paid_at ? `Paid ${formatDateShort(item.paid_at)}` : item.student_no ?? undefined}
              right={<StatusPill status={item.status_for_event} />}
              onPress={() => router.push({ pathname: '/student/[id]', params: { id: item.id } })}
              onLongPress={!readOnly && item.status_for_event === 'unpaid' ? () => exempt(item.id, item.full_name) : undefined}
            />
          </View>
        )}
        contentContainerStyle={{ paddingBottom: space.xxl }}
      />
    </View>
  );
}
