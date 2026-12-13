import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { listSections, yearLabel, yearLevels } from '@/core/semesters';
import { listStudents } from '@/core/students';
import type { StudentStatus } from '@/core/types';
import { useQuery, useSemester } from '@/state/store';
import { Chips, Divider, EmptyState, IconButton, ListItem, Pill, SearchBar, Segmented, Text } from '@/ui/components';
import { ReadOnlyBanner, TabHeader } from '@/ui/layout';
import { space, useColors } from '@/ui/theme';

export default function Students() {
  const router = useRouter();
  const c = useColors();
  const { semester, readOnly } = useSemester();
  const [query, setQuery] = useState('');
  const [year, setYear] = useState<number | null>(null);
  const [sectionId, setSectionId] = useState<number | null>(null);
  const [status, setStatus] = useState<StudentStatus | 'all'>('active');

  const levels = useQuery((db) => (semester ? yearLevels(db, semester.id) : []), [semester?.id]);
  const sections = useQuery((db) => (semester ? listSections(db, semester.id) : []), [semester?.id]);
  const students = useQuery(
    (db) => (semester ? listStudents(db, semester.id, { query, yearLevel: year, sectionId, status }) : []),
    [semester?.id, query, year, sectionId, status],
  );
  const shownSections = sections.filter((s) => !year || s.year_level === year);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TabHeader
        title="Students"
        subtitle={semester ? `${students.length} shown` : undefined}
        right={semester && !readOnly ? <IconButton icon="person-add-outline" label="Add student" onPress={() => router.push('/student-form')} /> : null}
      />
      {!semester ? (
        <EmptyState icon="people-outline" title="No students yet" body="Start a semester from the Home tab by importing your student list." />
      ) : (
        <FlatList
          data={students}
          keyExtractor={(s) => String(s.id)}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={20}
          windowSize={10}
          ListHeaderComponent={
            <View style={{ padding: space.lg, paddingTop: space.sm, gap: space.md }}>
              <ReadOnlyBanner />
              <SearchBar value={query} onChangeText={setQuery} placeholder="Search name or student ID" />
              <Segmented
                value={status}
                onChange={setStatus}
                options={[
                  { value: 'active', label: 'Active' },
                  { value: 'dropped', label: 'Dropped' },
                  { value: 'all', label: 'All' },
                ]}
              />
              {levels.length > 1 ? (
                <Chips
                  value={year}
                  onChange={(v) => {
                    setYear(v);
                    setSectionId(null);
                  }}
                  options={levels.map((l) => ({ value: l, label: yearLabel(l) }))}
                />
              ) : null}
              {shownSections.length > 1 ? <Chips value={sectionId} onChange={setSectionId} options={shownSections.map((s) => ({ value: s.id, label: s.name }))} /> : null}
            </View>
          }
          ItemSeparatorComponent={Divider}
          ListEmptyComponent={<Text variant="small" style={{ paddingHorizontal: space.lg }}>No students match.</Text>}
          renderItem={({ item }) => (
            <View style={{ backgroundColor: c.surface }}>
              <ListItem
                onPress={() => router.push({ pathname: '/student/[id]', params: { id: item.id } })}
                title={item.full_name}
                subtitle={`${item.section_name}${item.student_no ? ` · ${item.student_no}` : ''}`}
                right={item.status === 'dropped' ? <Pill label="Dropped" tone="danger" /> : undefined}
                chevron
              />
            </View>
          )}
          contentContainerStyle={{ paddingBottom: space.xxl }}
        />
      )}
    </View>
  );
}
