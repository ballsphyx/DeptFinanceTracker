import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { createSection, getSection, updateSection } from '@/core/students';
import { getDb, run, useSemester } from '@/state/store';
import { Button, EmptyState, Footer, Screen } from '@/ui/components';
import { SelectField, TextField } from '@/ui/fields';
import { Title } from '@/ui/layout';
import { yearLabel } from '@/core/semesters';

export default function SectionForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { semester } = useSemester();
  const [initial] = useState(() => (id ? getSection(getDb(), Number(id)) : null));
  const [name, setName] = useState(initial?.name ?? '');
  const [year, setYear] = useState<number | null>(initial?.year_level ?? null);
  const [rep, setRep] = useState(initial?.rep_name ?? '');
  if (!semester) return <EmptyState icon="school-outline" title="No semester yet" />;

  const save = () => {
    const input = { name, yearLevel: year ?? 0, repName: rep };
    const ok = run((db) => {
      if (initial) updateSection(db, initial.id, input);
      else createSection(db, semester.id, input);
      return true;
    });
    if (ok) router.back();
  };

  return (
    <Screen footer={<Footer><Button label={initial ? 'Save' : 'Add section'} variant="primary" onPress={save} /></Footer>}>
      <Title title={initial ? initial.name : 'Add section'} />
      <TextField label="Representative" value={rep} onChangeText={setRep} placeholder="Juan Dela Cruz" autoCapitalize="words" autoFocus={!!initial} hint="The student who collects from this section this semester." />
      <TextField label="Section name" value={name} onChangeText={setName} placeholder="BSIT 2-A" autoCapitalize="characters" />
      <SelectField label="Year level" value={year} onChange={setYear} options={[1, 2, 3, 4, 5, 6].map((y) => ({ value: y, label: yearLabel(y) }))} />
    </Screen>
  );
}
