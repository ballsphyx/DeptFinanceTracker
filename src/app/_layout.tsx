import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getDb } from '@/state/store';
import { Text } from '@/ui/components';
import { DialogHost } from '@/ui/dialogs';
import { space, useColors, useIsDark } from '@/ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

function initDb(): string {
  try {
    getDb();
    return 'ready';
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export default function RootLayout() {
  const c = useColors();
  const dark = useIsDark();
  const [state] = useState<string>(initDb);

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.bg).catch(() => undefined);
  }, [c.bg]);

  if (state !== 'ready') {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', padding: space.xl, gap: space.md }}>
        <Text variant="h2">The app couldn't open its data</Text>
        <Text variant="small">{state}</Text>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.bg },
          headerTintColor: c.text,
          headerTitleStyle: { fontWeight: '700' },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: c.bg },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="photo" options={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: '#000' } }} />
      </Stack>
      <DialogHost />
    </SafeAreaProvider>
  );
}
