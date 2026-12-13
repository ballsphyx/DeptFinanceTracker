import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { photoUri } from '@/platform/files';
import { IconButton } from '@/ui/components';

export default function PhotoViewer() {
  const { file } = useLocalSearchParams<{ file: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Image source={{ uri: photoUri(file) }} style={{ flex: 1 }} contentFit="contain" />
      <View style={{ position: 'absolute', top: insets.top + 8, right: 8, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 24 }}>
        <IconButton icon="close" label="Close" color="#fff" onPress={() => router.back()} />
      </View>
    </View>
  );
}
