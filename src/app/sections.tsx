import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { listSections, yearLabel } from '@/core/semesters';
import { useQuery, useSemester } from '@/state/store';
import { Banner, EmptyState, IconButton, List, ListItem, Screen, SectionTitle, Text } from '@/ui/components';
import { ReadOnlyBanner, Title } from '@/ui/layout';
import { space, useColors } from '@/ui/theme';

export default function Sections() {
  const router = useRouter();
  const c = useColors();
  const { semester, readOnly } = useSemester();
  const sections = useQuery((db) => (semester ? listSections(db, semester.id) : []), [semester?.id]);
  if (!semester) return <EmptyState icon="school-outline" title="No semester yet" />;
  const levels = [...new Set(sections.map((s) => s.year_level))];
  const missingReps = sections.filter((s) => !s.rep_name).length;

  return (
    <Screen>
      <Title title="Sections and reps" right={!readOnly ? <IconButton icon="add" label="Add section" onPress={() => router.push('/section-form')} /> : undefined} />
      <ReadOnlyBanner />
      {missingReps && !readOnly ? (
        <Banner tone="neutral" icon="information-circle-outline">
          {missingReps} section{missingReps === 1 ? " doesn't" : "s don't"} have a rep yet. Tap a section to set one.
        </Banner>
      ) : null}
      {levels.map((l) => (
        <View key={l} style={{ gap: space.sm }}>
          <SectionTitle>{yearLabel(l)}</SectionTitle>
          <List
            items={sections.filter((s) => s.year_level === l)}
            keyOf={(s) => s.id}
            render={(s) => (
              <ListItem
                onPress={!readOnly ? () => router.push({ pathname: '/section-form', params: { id: s.id } }) : undefined}
                title={s.name}
                subtitle={
                  <Text variant="small" color={s.rep_name ? c.textSecondary : c.warning}>
                    {s.rep_name ? `Rep: ${s.rep_name}` : 'No rep set'} · {s.student_count} active
                  </Text>
                }
                chevron={!readOnly}
              />
            )}
          />
        </View>
      ))}
      {!sections.length ? <Text variant="small">No sections yet.</Text> : null}
    </Screen>
  );
}
