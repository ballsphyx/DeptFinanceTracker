import { Stack, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSemester } from '../state/store';
import { Banner, Text } from './components';
import { space, useColors } from './theme';

/** Large-title header used by the tab screens. */
export function TabHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + space.md, paddingHorizontal: space.lg, paddingBottom: space.sm, backgroundColor: c.bg, flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
      <View style={{ flex: 1 }}>
        {subtitle ? <Text variant="small" numberOfLines={1}>{subtitle}</Text> : null}
        <Text variant="h1" numberOfLines={1}>{title}</Text>
      </View>
      {right ? <View style={{ flexDirection: 'row', alignItems: 'center' }}>{right}</View> : null}
    </View>
  );
}

/** Sets the title (and optional header buttons) of a stack screen. */
export function Title({ title, right }: { title: string; right?: ReactNode }) {
  return <Stack.Screen options={{ title, headerRight: right ? () => right : undefined }} />;
}

/** Shown on every screen while viewing an archived semester. */
export function ReadOnlyBanner() {
  const { readOnly, semester } = useSemester();
  const router = useRouter();
  if (!readOnly || !semester) return null;
  return (
    <Banner tone="neutral" icon="lock-closed-outline" onPress={() => router.push('/semesters')} action="Switch">
      {semester.name} is a past semester and can't be changed.
    </Banner>
  );
}
