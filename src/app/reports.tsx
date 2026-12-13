import { useState } from 'react';
import { View } from 'react-native';
import { todayIso } from '@/core/common';
import { buildExportWorkbook, workbookToBase64 } from '@/core/exporter';
import { formatMoney } from '@/core/money';
import { eventSummaries, overview, repSummaries, unpaidStudents } from '@/core/reports';
import { formatDateShort, unpaidListText } from '@/core/share';
import { shareText, shareXlsx } from '@/platform/files';
import { getDb, showError, useQuery, useSemester } from '@/state/store';
import { Button, Card, Divider, EmptyState, KeyValue, Pill, Row, Screen, SectionTitle, Segmented, Text } from '@/ui/components';
import { Toggle } from '@/ui/fields';
import { Title } from '@/ui/layout';
import { space, useColors } from '@/ui/theme';

type Tab = 'totals' | 'reps' | 'export';

export default function Reports() {
  const c = useColors();
  const { semester } = useSemester();
  const [tab, setTab] = useState<Tab>('totals');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const data = useQuery(
    (db) => (semester ? { o: overview(db, semester.id), events: eventSummaries(db, semester.id), reps: repSummaries(db, semester.id) } : null),
    [semester?.id],
  );
  if (!semester || !data) return <EmptyState icon="bar-chart-outline" title="No semester yet" />;
  const { o, events, reps } = data;

  const exportExcel = async () => {
    setBusy(true);
    try {
      const ids = events.map((e) => e.event.id).filter((id) => !excluded.has(id));
      const b64 = workbookToBase64(buildExportWorkbook(getDb(), semester.id, ids));
      await shareXlsx(b64, `${semester.name} contributions ${todayIso()}`);
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  const shareUnpaid = async (eventId: number) => {
    try {
      const ev = events.find((e) => e.event.id === eventId)!.event;
      await shareText(unpaidListText(ev, unpaidStudents(getDb(), eventId), todayIso()));
    } catch (e) {
      showError(e);
    }
  };

  return (
    <Screen>
      <Title title="Reports" />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'totals', label: 'Totals' },
          { value: 'reps', label: 'Reps' },
          { value: 'export', label: 'Export' },
        ]}
      />

      {tab === 'totals' ? (
        <>
          <SectionTitle>Overall</SectionTitle>
          <Card style={{ paddingVertical: space.sm }}>
            <KeyValue label="Total collected" value={formatMoney(o.collectedCents)} />
            {o.openingCents ? <KeyValue label="Carried over" value={formatMoney(o.openingCents)} /> : null}
            <KeyValue label="Total spent" value={formatMoney(-o.spentCents)} />
            <KeyValue label="Balance" value={formatMoney(o.balanceCents)} valueColor={o.balanceCents < 0 ? c.danger : undefined} />
            <Divider />
            <KeyValue label="Cash in hand" value={formatMoney(o.inHandCents)} />
            <KeyValue label="Held by adviser" value={formatMoney(o.heldByAdviserCents)} />
          </Card>
          <SectionTitle>Per event</SectionTitle>
          {events.length === 0 ? <Text variant="small">No events yet.</Text> : null}
          {events.map((e) => (
            <Card key={e.event.id} style={{ paddingVertical: space.sm }}>
              <Row style={{ justifyContent: 'space-between', paddingHorizontal: space.lg, paddingVertical: space.xs }}>
                <Text variant="h3" style={{ flex: 1 }}>{e.event.name}</Text>
                <Text variant="small">{formatMoney(e.event.amount_cents)} each</Text>
              </Row>
              <KeyValue label="Paid / expected" value={`${e.paidCount} / ${e.activeStudents - e.exemptCount}`} />
              <KeyValue label="Collected" value={formatMoney(e.collectedCents)} />
              <KeyValue label="Still to collect" value={formatMoney(e.outstandingCents)} valueColor={e.outstandingCents ? c.warning : undefined} />
              <KeyValue label="Spent" value={formatMoney(-e.spentCents)} />
              <KeyValue label="Fund balance" value={formatMoney(e.balanceCents)} valueColor={e.balanceCents < 0 ? c.danger : undefined} />
              {e.unpaidCount ? (
                <View style={{ paddingHorizontal: space.lg, paddingTop: space.xs }}>
                  <Button label={`Share ${e.unpaidCount} unpaid`} icon="share-social-outline" variant="ghost" compact onPress={() => shareUnpaid(e.event.id)} style={{ alignSelf: 'flex-start' }} />
                </View>
              ) : null}
            </Card>
          ))}
        </>
      ) : null}

      {tab === 'reps' ? (
        <>
          <Text variant="small">How much each section's rep has turned over this semester. Tap a section for the breakdown per event.</Text>
          <Card>
            {reps.map((r, i) => (
              <View key={r.sectionId}>
                {i > 0 ? <Divider /> : null}
                <View style={{ padding: space.lg, gap: space.xs }}>
                  <Row style={{ justifyContent: 'space-between' }} >
                    <View style={{ flex: 1 }}>
                      <Text variant="bodyStrong" >{r.sectionName}</Text>
                      <Text variant="small">
                        {r.repName || 'No rep set'} · {r.remittanceCount} remittance{r.remittanceCount === 1 ? '' : 's'}
                        {r.lastRemittance ? ` · last ${formatDateShort(r.lastRemittance)}` : ''}
                      </Text>
                    </View>
                    <Text variant="bodyStrong">{formatMoney(r.totalCents)}</Text>
                  </Row>
                  {r.mismatchCount ? <Pill label={`${r.mismatchCount} with a mismatch`} tone="warning" /> : null}
                  {r.byEvent.length ? (
                    <Button
                      label={expanded === r.sectionId ? 'Hide breakdown' : 'Show breakdown'}
                      variant="ghost"
                      compact
                      onPress={() => setExpanded(expanded === r.sectionId ? null : r.sectionId)}
                      style={{ alignSelf: 'flex-start' }}
                    />
                  ) : null}
                  {expanded === r.sectionId
                    ? r.byEvent.map((b) => (
                        <Row key={b.eventId} style={{ justifyContent: 'space-between' }}>
                          <Text variant="small">
                            {b.eventName} ({b.count}×)
                          </Text>
                          <Text variant="small" color={c.text}>{formatMoney(b.totalCents)}</Text>
                        </Row>
                      ))
                    : null}
                </View>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {tab === 'export' ? (
        <>
          <Text variant="small">
            Creates an Excel file with a summary sheet, one sheet per year level (names down, events across, marked PAID or EXEMPT), and the collections and expenses ledgers.
          </Text>
          <SectionTitle>Events to include</SectionTitle>
          <Card style={{ padding: space.lg, gap: space.sm }}>
            {events.length === 0 ? <Text variant="small">No events yet; the file will list students only.</Text> : null}
            {events.map((e) => (
              <Toggle
                key={e.event.id}
                label={e.event.name}
                value={!excluded.has(e.event.id)}
                onChange={(on) =>
                  setExcluded((s) => {
                    const n = new Set(s);
                    if (on) n.delete(e.event.id);
                    else n.add(e.event.id);
                    return n;
                  })
                }
              />
            ))}
          </Card>
          <Button label="Export to Excel" variant="primary" icon="download-outline" onPress={exportExcel} loading={busy} />
        </>
      ) : null}
    </Screen>
  );
}
