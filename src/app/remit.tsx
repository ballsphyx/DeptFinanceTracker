import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, FlatList, Pressable, View } from 'react-native';
import { recordRemittance } from '@/core/collections';
import { todayIso } from '@/core/common';
import { listEventRows } from '@/core/events';
import { centsToInput, formatMoney, parseMoney } from '@/core/money';
import { sectionProgress } from '@/core/reports';
import { listSections } from '@/core/semesters';
import { sectionRoster } from '@/core/students';
import { discardPhotos } from '@/platform/files';
import { run, useQuery, useSemester } from '@/state/store';
import { Banner, Button, Card, Checkbox, Divider, EmptyState, Footer, KeyValue, Pill, Row, Screen, SearchBar, Text } from '@/ui/components';
import { DateField, MoneyField, SelectField, TextField } from '@/ui/fields';
import { Title } from '@/ui/layout';
import { PhotoStrip } from '@/ui/photos';
import { space, useColors } from '@/ui/theme';

export default function RecordRemittance() {
  const params = useLocalSearchParams<{ eventId?: string; sectionId?: string }>();
  const router = useRouter();
  const c = useColors();
  const { semester, readOnly } = useSemester();

  const [step, setStep] = useState<1 | 2 | 3>(params.eventId && params.sectionId ? 2 : 1);
  const [eventId, setEventId] = useState<number | null>(params.eventId ? Number(params.eventId) : null);
  const [sectionId, setSectionId] = useState<number | null>(params.sectionId ? Number(params.sectionId) : null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [query, setQuery] = useState('');
  const [amount, setAmount] = useState('');
  const [amountTouched, setAmountTouched] = useState(false);
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const saved = useRef(false);
  const photosRef = useRef<string[]>([]);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  // Delete photos taken for a remittance that was never saved.
  useEffect(() => () => {
    if (!saved.current) discardPhotos(photosRef.current);
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step > 1) {
        setStep((s) => (s - 1) as 1 | 2);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [step]);

  const events = useQuery((db) => (semester ? listEventRows(db, semester.id) : []), [semester?.id]);
  const sections = useQuery((db) => (semester ? listSections(db, semester.id) : []), [semester?.id]);
  const progress = useQuery((db) => (eventId ? sectionProgress(db, eventId) : []), [eventId]);
  const roster = useQuery((db) => (eventId && sectionId ? sectionRoster(db, eventId, sectionId) : []), [eventId, sectionId]);

  const event = events.find((e) => e.id === eventId);
  const section = sections.find((s) => s.id === sectionId);
  const expected = (event?.amount_cents ?? 0) * ticked.size;
  const amountCents = amountTouched ? parseMoney(amount) : expected;
  const mismatch = amountCents !== null && amountCents !== expected;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? roster.filter((r) => r.full_name.toLowerCase().includes(q) || r.student_no?.toLowerCase().includes(q)) : roster;
  }, [roster, query]);
  const unpaid = roster.filter((r) => r.status_for_event === 'unpaid');

  if (!semester) return <EmptyState icon="school-outline" title="No semester yet" />;
  if (readOnly) return <Screen><Title title="Record remittance" /><Banner tone="neutral">This semester is read-only.</Banner></Screen>;
  if (!events.length) {
    return (
      <Screen>
        <Title title="Record remittance" />
        <EmptyState icon="calendar-outline" title="Create an event first" body="Remittances are recorded for an event." action={<Button label="New event" variant="primary" onPress={() => router.replace('/event-form')} />} />
      </Screen>
    );
  }

  const toggle = (id: number) => {
    setAmountTouched(false);
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const save = () => {
    if (!event || !section) return;
    if (amountCents === null) return;
    const id = run((db) =>
      recordRemittance(db, { eventId: event.id, sectionId: section.id, studentIds: [...ticked], amountCents, receivedAt: date, note, photos }),
    );
    if (id) {
      saved.current = true;
      router.replace({ pathname: '/collection/[id]', params: { id, justSaved: '1' } });
    }
  };

  // ---------- step 1: event and section ----------
  if (step === 1) {
    return (
      <Screen
        footer={
          <Footer>
            <Button label="Next: tick students" variant="primary" disabled={!event || !section} onPress={() => setStep(2)} />
          </Footer>
        }
      >
        <Title title="Record remittance" />
        <StepLabel n={1} text="Which event and section?" />
        <SelectField
          label="Event"
          value={eventId}
          onChange={(v) => {
            setEventId(v);
            setTicked(new Set());
          }}
          options={events.map((e) => ({ value: e.id, label: e.name, subtitle: `${formatMoney(e.amount_cents)} each` }))}
        />
        <SelectField
          label="Section"
          value={sectionId}
          searchable
          onChange={(v) => {
            setSectionId(v);
            setTicked(new Set());
          }}
          options={sections.map((s) => {
            const p = progress.find((x) => x.sectionId === s.id);
            return {
              value: s.id,
              label: s.name,
              subtitle: [s.rep_name ? `Rep: ${s.rep_name}` : 'No rep set', p ? `${p.unpaid} unpaid` : null].filter(Boolean).join(' · '),
            };
          })}
        />
        {section ? (
          <Card style={{ paddingVertical: space.sm }}>
            <KeyValue label="Representative" value={section.rep_name || 'Not set'} valueColor={section.rep_name ? undefined : c.muted} />
            {event ? <KeyValue label="Amount per student" value={formatMoney(event.amount_cents)} /> : null}
          </Card>
        ) : null}
        {section && !section.rep_name ? (
          <Banner tone="neutral" icon="information-circle-outline" onPress={() => router.push({ pathname: '/section-form', params: { id: section.id } })} action="Set rep">
            This section has no rep yet. Setting one keeps the rep's name on each remittance.
          </Banner>
        ) : null}
      </Screen>
    );
  }

  // ---------- step 2: tick students ----------
  if (step === 2) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Title title={section?.name ?? 'Tick students'} />
        <FlatList
          data={shown}
          keyExtractor={(r) => String(r.id)}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={25}
          ItemSeparatorComponent={Divider}
          ListHeaderComponent={
            <View style={{ padding: space.lg, gap: space.md }}>
              <StepLabel n={2} text={`Tick the students on ${section?.rep_name ? `${section.rep_name}'s` : "the rep's"} list`} />
              <Text variant="small">
                {event?.name} · {formatMoney(event?.amount_cents ?? 0)} each · {unpaid.length} of {roster.length} unpaid
              </Text>
              <SearchBar value={query} onChangeText={setQuery} placeholder="Search name" />
              <Row style={{ justifyContent: 'space-between' }}>
                <Button
                  label={ticked.size === unpaid.length && unpaid.length > 0 ? 'Clear all' : 'Select all unpaid'}
                  variant="ghost"
                  compact
                  onPress={() => {
                    setAmountTouched(false);
                    setTicked(ticked.size === unpaid.length ? new Set() : new Set(unpaid.map((u) => u.id)));
                  }}
                />
              </Row>
            </View>
          }
          ListEmptyComponent={<Text variant="small" style={{ padding: space.lg }}>No students in this section.</Text>}
          renderItem={({ item }) => {
            const disabled = item.status_for_event !== 'unpaid';
            const checked = ticked.has(item.id);
            return (
              <Pressable
                disabled={disabled}
                onPress={() => toggle(item.id)}
                android_ripple={{ color: c.surfaceAlt }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 56, backgroundColor: checked ? c.accentSoft : c.surface }}
              >
                <Checkbox checked={checked} disabled={disabled} />
                <View style={{ flex: 1 }}>
                  <Text variant="body" color={disabled ? c.muted : c.text}>{item.full_name}</Text>
                  {item.student_no ? <Text variant="caption">{item.student_no}</Text> : null}
                </View>
                {item.status_for_event === 'paid' ? <Pill label="Paid" tone="success" icon="checkmark" /> : null}
                {item.status_for_event === 'exempt' ? <Pill label="Exempt" /> : null}
              </Pressable>
            );
          }}
          contentContainerStyle={{ paddingBottom: space.lg }}
        />
        <Footer>
          <Row style={{ justifyContent: 'space-between' }}>
            <View>
              <Text variant="bodyStrong">{ticked.size} ticked</Text>
              <Text variant="small">Expected {formatMoney(expected)}</Text>
            </View>
            <Row gap={space.sm}>
              <Button label="Back" variant="ghost" onPress={() => setStep(1)} compact />
              <Button
                label="Next"
                variant="primary"
                disabled={ticked.size === 0}
                onPress={() => {
                  if (!amountTouched) setAmount(centsToInput(expected));
                  setStep(3);
                }}
              />
            </Row>
          </Row>
        </Footer>
      </View>
    );
  }

  // ---------- step 3: amount, date, photos ----------
  return (
    <Screen
      footer={
        <Footer>
          <Row gap={space.sm}>
            <Button label="Back" variant="ghost" onPress={() => setStep(2)} />
            <Button label="Save remittance" variant="primary" icon="checkmark" onPress={save} disabled={amountCents === null || (mismatch && !note.trim())} style={{ flex: 1 }} />
          </Row>
        </Footer>
      }
    >
      <Title title="Amount and photo" />
      <StepLabel n={3} text="How much did the rep hand over?" />
      <Card style={{ paddingVertical: space.sm }}>
        <KeyValue label="Event" value={event?.name ?? ''} />
        <KeyValue label="Section" value={`${section?.name ?? ''}${section?.rep_name ? ` · ${section.rep_name}` : ''}`} />
        <KeyValue label="Students" value={`${ticked.size} × ${formatMoney(event?.amount_cents ?? 0)}`} />
        <KeyValue label="Expected" value={formatMoney(expected)} />
      </Card>
      <MoneyField
        label="Amount received"
        value={amountTouched ? amount : centsToInput(expected)}
        onChangeText={(t) => {
          setAmountTouched(true);
          setAmount(t);
        }}
        error={amountCents === null ? 'Enter a valid amount.' : undefined}
      />
      {mismatch && amountCents !== null ? (
        <Banner tone="warning" icon="alert-circle-outline">
          {amountCents < expected ? `${formatMoney(expected - amountCents)} short` : `${formatMoney(amountCents - expected)} over`}. Add a note on what you agreed with the rep.
        </Banner>
      ) : null}
      <TextField label={mismatch ? 'Note (required)' : 'Note'} value={note} onChangeText={setNote} placeholder={mismatch ? 'Rep will hand over the rest on Monday' : 'Optional'} multiline />
      <DateField label="Date received" value={date} onChange={setDate} />
      <View style={{ gap: 6 }}>
        <Text variant="small" style={{ fontWeight: '600', color: c.text }}>Photo of the rep's list</Text>
        <PhotoStrip files={photos} onAdd={(n) => setPhotos((p) => [...p, ...n])} />
      </View>
    </Screen>
  );
}

function StepLabel({ n, text }: { n: number; text: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 2 }}>
      <Text variant="label" color={c.accent}>Step {n} of 3</Text>
      <Text variant="h2">{text}</Text>
    </View>
  );
}
