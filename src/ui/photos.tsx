import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { pickPhotos, photoUri, takePhoto } from '../platform/files';
import { showError } from '../state/store';
import { Text } from './components';
import { radius, space, useColors } from './theme';

const SIZE = 76;

/** Thumbnails with buttons to take or pick photos. Tapping a photo opens it full screen. */
export function PhotoStrip({ files, onAdd, readOnly }: { files: string[]; onAdd?: (names: string[]) => void; readOnly?: boolean }) {
  const c = useColors();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const add = async (fn: () => Promise<string[] | string | null>) => {
    setBusy(true);
    try {
      const r = await fn();
      const names = r === null ? [] : Array.isArray(r) ? r : [r];
      if (names.length) onAdd?.(names);
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  const tile = { width: SIZE, height: SIZE, borderRadius: radius.sm };
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
      {files.map((f) => (
        <Pressable key={f} onPress={() => router.push({ pathname: '/photo', params: { file: f } })}>
          <Image source={{ uri: photoUri(f) }} style={[tile, { backgroundColor: c.surfaceAlt }]} contentFit="cover" />
        </Pressable>
      ))}
      {!readOnly && onAdd ? (
        <>
          <AddTile icon="camera-outline" label="Camera" onPress={() => add(takePhoto)} busy={busy} />
          <AddTile icon="images-outline" label="Gallery" onPress={() => add(pickPhotos)} busy={busy} />
        </>
      ) : null}
      {readOnly && files.length === 0 ? <Text variant="small">No photos.</Text> : null}
    </ScrollView>
  );
}

function AddTile({ icon, label, onPress, busy }: { icon: 'camera-outline' | 'images-outline'; label: string; onPress: () => void; busy: boolean }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      style={{ width: SIZE, height: SIZE, borderRadius: radius.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: c.muted, alignItems: 'center', justifyContent: 'center', gap: 2 }}
    >
      {busy ? <ActivityIndicator color={c.accent} /> : <Ionicons name={icon} size={22} color={c.textSecondary} />}
      <Text variant="caption">{label}</Text>
    </Pressable>
  );
}

export function PhotoCount({ n }: { n: number }) {
  const c = useColors();
  if (!n) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      <Ionicons name="image-outline" size={13} color={c.muted} />
      <Text variant="caption">{n}</Text>
    </View>
  );
}
