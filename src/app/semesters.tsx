import { useRouter } from 'expo-router';
import { getCurrentSemester, listSemesters, renameSemester, setCurrentSemester } from '@/core/semesters';
import { formatDate } from '@/core/share';
import { todayIso } from '@/core/common';
import { run, useQuery } from '@/state/store';
import { Banner, Button, List, ListItem, Pill, Row, Screen, SectionTitle } from '@/ui/components';
import { askText } from '@/ui/dialogs';
import { Title } from '@/ui/layout';
import { Ionicons } from '@expo/vector-icons';
import { space, useColors } from '@/ui/theme';

export default function Semesters() {
  const router = useRouter();
  const c = useColors();
  const semesters = useQuery((db) => listSemesters(db), []);
  const current = useQuery((db) => getCurrentSemester(db), []);

  const rename = async (id: number, name: string) => {
    const v = await askText({ title: 'Rename semester', initial: name, confirmLabel: 'Save' });
    if (v) run((db) => renameSemester(db, id, v));
  };

  return (
    <Screen>
      <Title title="Semesters" />
      <Banner tone="accent" icon="information-circle-outline">
        Starting a new semester imports a fresh student list. The current semester becomes read-only but stays viewable here.
      </Banner>
      <Button label="Start a new semester" variant="primary" icon="add" onPress={() => router.push({ pathname: '/import', params: { mode: 'new' } })} />
      <SectionTitle>All semesters</SectionTitle>
      <List
        items={semesters}
        keyOf={(s) => s.id}
        render={(s) => (
          <ListItem
            left={<Ionicons name={s.id === current?.id ? 'radio-button-on' : 'radio-button-off'} size={22} color={s.id === current?.id ? c.accent : c.muted} />}
            title={s.name}
            subtitle={`Started ${formatDate(todayIso(new Date(s.created_at)))}`}
            right={<Row gap={space.xs}>{s.archived_at ? <Pill label="Read-only" /> : <Pill label="Open" tone="success" />}</Row>}
            onPress={() => {
              run((db) => setCurrentSemester(db, s.id));
              router.back();
            }}
            onLongPress={() => rename(s.id, s.name)}
          />
        )}
      />
      {semesters.length ? <Banner tone="neutral">Tap a semester to view it. Long-press to rename.</Banner> : null}
    </Screen>
  );
}
