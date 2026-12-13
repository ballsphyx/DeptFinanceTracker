import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { getSetting, setSetting } from '@/core/common';
import { getCurrencySymbol, setCurrencySymbol } from '@/core/money';
import { run, useQuery, useSemester } from '@/state/store';
import { List, ListItem, Screen, SectionTitle, Text, type IconName } from '@/ui/components';
import { askText } from '@/ui/dialogs';
import { TabHeader } from '@/ui/layout';
import { space, useColors } from '@/ui/theme';

export default function More() {
  const router = useRouter();
  const c = useColors();
  const { semester, readOnly } = useSemester();
  const lastBackup = useQuery((db) => getSetting(db, 'last_backup_at'), []);
  const symbol = useQuery(() => getCurrencySymbol(), []);

  const icon = (name: IconName) => <Ionicons name={name} size={22} color={c.accent} />;

  const changeCurrency = async () => {
    const v = await askText({ title: 'Currency symbol', placeholder: '₱', initial: symbol, confirmLabel: 'Save' });
    if (!v) return;
    run((db) => {
      setSetting(db, 'currency_symbol', v.slice(0, 4));
      setCurrencySymbol(v.slice(0, 4));
    });
  };

  const items: { section: string; rows: { icon: IconName; title: string; subtitle?: string; onPress: () => void; hidden?: boolean }[] }[] = [
    {
      section: 'Reports',
      rows: [
        { icon: 'bar-chart-outline', title: 'Reports and export', subtitle: 'Totals, reps, unpaid lists, Excel', onPress: () => router.push('/reports'), hidden: !semester },
        { icon: 'time-outline', title: 'History of changes', subtitle: 'Everything recorded, edited or voided', onPress: () => router.push('/history') },
      ],
    },
    {
      section: 'Semester',
      rows: [
        { icon: 'grid-outline', title: 'Sections and reps', onPress: () => router.push('/sections'), hidden: !semester },
        { icon: 'person-add-outline', title: 'Add students from Excel', subtitle: 'Adds new names to this semester', onPress: () => router.push({ pathname: '/import', params: { mode: 'append' } }), hidden: !semester || readOnly },
        { icon: 'school-outline', title: 'Semesters', subtitle: 'Start a new semester or view past ones', onPress: () => router.push('/semesters') },
      ],
    },
    {
      section: 'Data',
      rows: [
        {
          icon: 'cloud-upload-outline',
          title: 'Backup and restore',
          subtitle: lastBackup ? `Last backup ${new Date(lastBackup).toLocaleDateString()}` : 'No backup yet',
          onPress: () => router.push('/backup'),
        },
        { icon: 'cash-outline', title: 'Currency symbol', subtitle: symbol, onPress: changeCurrency },
      ],
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TabHeader title="More" />
      <Screen>
        {items.map((g) => (
          <View key={g.section} style={{ gap: space.sm }}>
            <SectionTitle>{g.section}</SectionTitle>
            <List
              items={g.rows.filter((r) => !r.hidden)}
              keyOf={(r) => r.title}
              render={(r) => <ListItem left={icon(r.icon)} title={r.title} subtitle={r.subtitle} onPress={r.onPress} chevron />}
            />
          </View>
        ))}
        <Text variant="caption" style={{ textAlign: 'center' }}>
          Contributions {Constants.expoConfig?.version ?? ''} · Your data stays on this phone. Back it up regularly.
        </Text>
      </Screen>
    </View>
  );
}
