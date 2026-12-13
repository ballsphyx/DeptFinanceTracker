import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { applyImport, buildPlan, guessMapping, parseWorkbook, readWorkbook, type ParsedSheet, type SheetMapping } from '@/core/importer';
import { formatMoney, parseMoney } from '@/core/money';
import { getOpenSemester, yearLabel } from '@/core/semesters';
import { pickSpreadsheet } from '@/platform/files';
import { run, showError, useQuery, useSemester } from '@/state/store';
import { Banner, Button, Card, Divider, EmptyState, Footer, KeyValue, Row, Screen, SectionTitle, Text } from '@/ui/components';
import { confirm } from '@/ui/dialogs';
import { MoneyField, SelectField, TextField, Toggle } from '@/ui/fields';
import { Title } from '@/ui/layout';
import { space, useColors } from '@/ui/theme';

const NONE = -1;

function suggestSemesterName(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = d.getMonth(); // 0-based
  // Philippine school year: Aug–Dec is 1st sem, Jan–May 2nd sem, Jun–Jul midyear.
  if (m >= 7) return `1st Sem ${y}–${String(y + 1).slice(2)}`;
  if (m <= 4) return `2nd Sem ${y - 1}–${String(y).slice(2)}`;
  return `Midyear ${y}`;
}

export default function ImportScreen() {
  const { mode: modeParam } = useLocalSearchParams<{ mode?: string }>();
  const mode: 'new' | 'append' = modeParam === 'append' ? 'append' : 'new';
  const router = useRouter();
  const { semester } = useSemester();
  const openSemester = useQuery((db) => getOpenSemester(db), []);
  const [fileName, setFileName] = useState<string | null>(null);
  const [sheets, setSheets] = useState<ParsedSheet[]>([]);
  const [maps, setMaps] = useState<SheetMapping[]>([]);
  const [semName, setSemName] = useState(suggestSemesterName());
  const [opening, setOpening] = useState('');
  const [loading, setLoading] = useState(false);

  const plan = useMemo(() => (sheets.length ? buildPlan(sheets, mode === 'append' ? maps.map((m) => ({ ...m, eventCols: [] })) : maps) : null), [sheets, maps, mode]);

  const pick = async () => {
    setLoading(true);
    try {
      const f = await pickSpreadsheet();
      if (!f) return;
      const parsed = parseWorkbook(readWorkbook(f.base64));
      if (!parsed.some((s) => s.rows.length)) throw new Error('That file has no rows.');
      setFileName(f.name);
      setSheets(parsed);
      setMaps(parsed.map(guessMapping));
    } catch (e) {
      showError(e);
    } finally {
      setLoading(false);
    }
  };

  const update = (i: number, patch: Partial<SheetMapping>) => setMaps((ms) => ms.map((m, j) => (j === i ? { ...m, ...patch } : m)));

  const doImport = async () => {
    if (!plan) return;
    const openingCents = opening.trim() ? parseMoney(opening) : 0;
    if (openingCents === null) return showError(new Error('Opening balance is not a valid amount.'));
    if (mode === 'new' && openSemester) {
      const ok = await confirm(
        'Start a new semester?',
        `${openSemester.name} will become read-only. You can still view it from More → Semesters.`,
        'Start semester',
      );
      if (!ok) return;
    }
    const res = run((db) =>
      applyImport(db, plan, mode === 'new' ? { mode, semesterName: semName, openingCents } : { mode, semesterId: semester?.id }),
    );
    if (res) {
      await confirm(
        'Import finished',
        mode === 'new'
          ? `Added ${res.studentsCreated} students in ${res.sectionsCreated} sections${res.eventsCreated ? `, ${res.eventsCreated} events and ${res.paymentsImported} payments` : ''}. Next, set the rep for each section.`
          : `Added ${res.studentsCreated} students.${res.studentsSkipped ? ` ${res.studentsSkipped} were already in the list.` : ''}`,
        'OK',
      );
      if (mode === 'new') router.replace('/sections');
      else router.back();
    }
  };

  if (mode === 'append' && (!semester || semester.archived_at)) {
    return <EmptyState icon="lock-closed-outline" title="Can't add students" body="Switch to the open semester first." />;
  }

  return (
    <Screen
      footer={
        plan ? (
          <Footer>
            <Button
              label={mode === 'new' ? `Start semester with ${plan.students.length} students` : `Add ${plan.students.length} students`}
              variant="primary"
              onPress={doImport}
              disabled={plan.errors.length > 0 || (mode === 'new' && !semName.trim())}
            />
          </Footer>
        ) : undefined
      }
    >
      <Title title={mode === 'new' ? 'New semester' : 'Add students'} />
      {!fileName ? (
        <>
          <Text variant="h2">{mode === 'new' ? 'Import your student list' : 'Add students from Excel'}</Text>
          <Text variant="small">
            Pick an Excel (.xlsx) or CSV file. Each sheet can be a year level (for example "1st Year"). Each row needs a name; a section column is recommended. Optional: student ID and status (Active or Dropped).
          </Text>
          {mode === 'new' ? (
            <Text variant="small">
              Columns for events (like "Org Fee") are imported too: cells that say PAID, ✓ or an amount count as paid; blank, "unpaid" or "x" count as unpaid; "exempt" counts as exempt.
            </Text>
          ) : (
            <Text variant="small">Students already in this semester (same name and section, or same student ID) are skipped.</Text>
          )}
          <Button label="Choose file" variant="primary" icon="document-outline" onPress={pick} loading={loading} />
        </>
      ) : (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{fileName}</Text>
            <Button label="Change file" variant="ghost" compact onPress={pick} />
          </Row>

          {maps.map((m, i) => (
            <SheetCard key={m.sheetName} sheet={sheets[i]} m={m} onChange={(p) => update(i, p)} showEvents={mode === 'new'} />
          ))}

          {plan ? (
            <>
              <SectionTitle>Summary</SectionTitle>
              <Card style={{ paddingVertical: space.sm }}>
                <KeyValue label="Students" value={String(plan.students.length)} />
                <KeyValue label="Dropped" value={String(plan.students.filter((s) => s.status === 'dropped').length)} />
                <KeyValue label="Sections" value={String(plan.sections.length)} />
                {mode === 'new'
                  ? plan.events.map((e) => (
                      <KeyValue key={e.name} label={`${e.name} (${formatMoney(e.amountCents)})`} value={`${e.paid.length} paid${e.exempt.length ? `, ${e.exempt.length} exempt` : ''}`} />
                    ))
                  : null}
              </Card>
              {plan.sections.length ? (
                <Text variant="caption">
                  Sections: {plan.sections.map((s) => `${s.name} (${yearLabel(s.yearLevel)})`).join(', ')}
                </Text>
              ) : null}
              {plan.errors.map((e) => (
                <Banner key={e} tone="danger" icon="alert-circle-outline">{e}</Banner>
              ))}
              {plan.duplicateNames.length ? (
                <Banner tone="warning" icon="people-outline">
                  Same name appears more than once: {plan.duplicateNames.slice(0, 8).join('; ')}
                  {plan.duplicateNames.length > 8 ? ` and ${plan.duplicateNames.length - 8} more` : ''}. They'll be kept as separate students; check their sections.
                </Banner>
              ) : null}
              {plan.warnings.slice(0, 5).map((w) => (
                <Banner key={w} tone="warning">{w}</Banner>
              ))}
              {plan.warnings.length > 5 ? <Text variant="caption">And {plan.warnings.length - 5} more warnings.</Text> : null}

              {mode === 'new' ? (
                <>
                  <SectionTitle>Semester</SectionTitle>
                  <TextField label="Semester name" value={semName} onChangeText={setSemName} />
                  <MoneyField label="Money carried over (optional)" value={opening} onChangeText={setOpening} hint="Cash already on hand at the start, e.g. leftover from last semester. It goes into the General fund." />
                </>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}

function SheetCard({ sheet, m, onChange, showEvents }: { sheet: ParsedSheet; m: SheetMapping; onChange: (p: Partial<SheetMapping>) => void; showEvents: boolean }) {
  const c = useColors();
  const cols = [{ value: NONE, label: '(none)' }, ...sheet.headers.map((h, i) => ({ value: i, label: h }))];
  const v = (n: number | null) => (n === null ? NONE : n);
  const n = (x: number) => (x === NONE ? null : x);
  const split = m.nameCol === null;
  const dataRows = sheet.rows.slice(m.headerRow + 1);
  const sample = dataRows.slice(0, 3);

  return (
    <Card style={{ padding: space.lg, gap: space.md }}>
      <Toggle label={`Sheet: ${m.sheetName}`} description={`${dataRows.length} rows`} value={m.include} onChange={(include) => onChange({ include })} />
      {m.include ? (
        <>
          {sample.length ? (
            <View style={{ backgroundColor: c.surfaceAlt, borderRadius: 8, padding: space.sm, gap: 2 }}>
              <Text variant="caption">First rows:</Text>
              {sample.map((r, i) => (
                <Text key={i} variant="caption" color={c.text} numberOfLines={1}>{r.filter(Boolean).join(' · ')}</Text>
              ))}
            </View>
          ) : null}
          <SelectField
            label="Names are in"
            value={split ? 'split' : 'one'}
            onChange={(x) =>
              onChange(x === 'one' ? { nameCol: m.lastNameCol ?? 0, lastNameCol: null, firstNameCol: null, middleNameCol: null } : { nameCol: null, lastNameCol: m.nameCol ?? 0, firstNameCol: null })
            }
            options={[
              { value: 'one', label: 'One column' },
              { value: 'split', label: 'Separate last and first name columns' },
            ]}
          />
          {split ? (
            <>
              <SelectField label="Last name column" value={v(m.lastNameCol)} onChange={(x) => onChange({ lastNameCol: n(x) })} options={cols} />
              <SelectField label="First name column" value={v(m.firstNameCol)} onChange={(x) => onChange({ firstNameCol: n(x) })} options={cols} />
              <SelectField label="Middle name column" value={v(m.middleNameCol)} onChange={(x) => onChange({ middleNameCol: n(x) })} options={cols} />
            </>
          ) : (
            <SelectField label="Name column" value={v(m.nameCol)} onChange={(x) => onChange({ nameCol: n(x) })} options={cols.slice(1)} />
          )}
          <SelectField label="Section column" value={v(m.sectionCol)} onChange={(x) => onChange({ sectionCol: n(x) })} options={cols} />
          {m.sectionCol === null ? (
            <TextField label="Section for everyone on this sheet" value={m.defaultSection} onChangeText={(t) => onChange({ defaultSection: t })} />
          ) : null}
          <SelectField label="Year level column" value={v(m.yearCol)} onChange={(x) => onChange({ yearCol: n(x) })} options={cols} />
          {m.yearCol === null ? (
            <SelectField
              label="Year level of this sheet"
              value={m.yearLevel}
              onChange={(y) => onChange({ yearLevel: y })}
              options={[1, 2, 3, 4, 5, 6].map((y) => ({ value: y, label: yearLabel(y) }))}
            />
          ) : null}
          <SelectField label="Student ID column" value={v(m.idCol)} onChange={(x) => onChange({ idCol: n(x) })} options={cols} />
          <SelectField label="Status column" value={v(m.statusCol)} onChange={(x) => onChange({ statusCol: n(x) })} options={cols} />

          {showEvents && m.eventCols.length ? (
            <>
              <Divider />
              <Text variant="bodyStrong">Event columns</Text>
              <Text variant="caption">Turn off any column that isn't an event. Enter the amount each student pays.</Text>
              {m.eventCols.map((ec, j) => {
                const set = (p: Partial<typeof ec>) => onChange({ eventCols: m.eventCols.map((x, k) => (k === j ? { ...x, ...p } : x)) });
                return (
                  <View key={ec.col} style={{ gap: space.sm }}>
                    <Toggle label={sheet.headers[ec.col]} value={ec.include} onChange={(include) => set({ include })} />
                    {ec.include ? (
                      <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
                        <View style={{ flex: 3 }}>
                          <TextField label="Event name" value={ec.name} onChangeText={(name) => set({ name })} />
                        </View>
                        <View style={{ flex: 2 }}>
                          <MoneyField label="Amount" value={ec.amountText} onChangeText={(amountText) => set({ amountText })} />
                        </View>
                      </Row>
                    ) : null}
                  </View>
                );
              })}
            </>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

