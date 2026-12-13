import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { useColors } from '@/ui/theme';

type Icon = ComponentProps<typeof Ionicons>['name'];

const TABS: { name: string; title: string; icon: Icon; active: Icon }[] = [
  { name: 'index', title: 'Home', icon: 'home-outline', active: 'home' },
  { name: 'students', title: 'Students', icon: 'people-outline', active: 'people' },
  { name: 'events', title: 'Events', icon: 'calendar-outline', active: 'calendar' },
  { name: 'money', title: 'Money', icon: 'wallet-outline', active: 'wallet' },
  { name: 'more', title: 'More', icon: 'ellipsis-horizontal-circle-outline', active: 'ellipsis-horizontal-circle' },
];

export default function TabLayout() {
  const c = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarIcon: ({ focused, color, size }) => <Ionicons name={focused ? t.active : t.icon} color={color as string} size={size} />,
          }}
        />
      ))}
    </Tabs>
  );
}
