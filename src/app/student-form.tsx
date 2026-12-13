import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { listSections } from '@/core/semesters';
import { createStudent, getStudent, updateStudent } from '@/core/students';
import { getDb, run, useQuery, useSemester } from '@/state/store';
import { Button, EmptyState, Footer, Screen } from '@/ui/components';
import { SelectField, TextField } from '@/ui/fields';
import { Title } from '@/ui/layout';

export default function StudentForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { semester } = useSemester();
  const [initial] = useState(() => (id ? getStudent(getDb(), Number(id)) : null));
  const [name, setName] = useState(initial?.full_name ?? '');
  const [sectionId, setSectionId] = useState<number | null>(initial?.section_id ?? null);
  const [studentNo, setStudentNo] = useState(initial?.student_no ?? '');
  const sections = useQuery((db) => (semester ? listSections(db, semester.id) : []), [semester?.id]);

  if (!semester) return <EmptyState icon="school-outline" title="No semester yet" />;

  const save = () => {
    const input = { fullName: name, sectionId: sectionId ?? 0, studentNo, status: initial?.status ?? ('active' as const) };
    const ok = run((db) => {
      if (initial) updateStudent(db, initial.id, input);
      else createStudent(db, semester.id, input);
      return true;
    });
    if (ok) router.back();
  };

  return (
    <Screen footer={<Footer><Button label={initial ? 'Save changes' : 'Add student'} variant="primary" onPress={save} /></Footer>}>
      <Title title={initial ? 'Edit student' : 'Add student'} />
      <TextField label="Full name" value={name} onChangeText={setName} placeholder="Dela Cruz, Juan" autoCapitalize="words" hint="Use the same format as your list, e.g. Last name, First name." />
      <SelectField
        label="Section"
        value={sectionId}
        onChange={setSectionId}
        options={sections.map((s) => ({ value: s.id, label: s.name, subtitle: s.rep_name ? `Rep: ${s.rep_name}` : undefined }))}
        hint={sections.length === 0 ? 'Add a section first from More → Sections and reps.' : undefined}
      />
      <TextField label="Student ID (optional)" value={studentNo} onChangeText={setStudentNo} placeholder="2024-00123" autoCapitalize="characters" hint="Helps tell apart students with the same name." />
    </Screen>
  );
}
