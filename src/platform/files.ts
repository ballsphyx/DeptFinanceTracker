import { Directory, File, Paths } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';
import { UserError } from '../core/common';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// ---------- photos ----------

export function photosDir(): Directory {
  const dir = new Directory(Paths.document, 'photos');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function photoUri(fileName: string): string {
  return new File(photosDir(), fileName).uri;
}

function newPhotoName(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.jpg`;
}

/** Shrinks to at most 1600px and saves into the app's photo folder. Returns the file name. */
async function storePhoto(uri: string, width: number, height: number): Promise<string> {
  const MAX = 1600;
  const ctx = ImageManipulator.manipulate(uri, { maxWidth: MAX * 2, maxHeight: MAX * 2 });
  if (width > MAX || height > MAX) ctx.resize(width >= height ? { width: MAX, height: null } : { width: null, height: MAX });
  const ref = await ctx.renderAsync();
  const out = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
  const name = newPhotoName();
  const src = new File(out.uri);
  src.move(new File(photosDir(), name));
  return name;
}

export async function takePhoto(): Promise<string | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new UserError('Allow camera access in your phone settings to take photos.');
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
  if (res.canceled || !res.assets?.length) return null;
  return storePhoto(res.assets[0].uri, res.assets[0].width, res.assets[0].height);
}

export async function pickPhotos(): Promise<string[]> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsMultipleSelection: true, selectionLimit: 10 });
  if (res.canceled || !res.assets?.length) return [];
  const names: string[] = [];
  for (const a of res.assets) names.push(await storePhoto(a.uri, a.width, a.height));
  return names;
}

/** Deletes photo files that were taken but never saved with a record. */
export function discardPhotos(names: string[]): void {
  for (const n of names) {
    const f = new File(photosDir(), n);
    if (f.exists) f.delete();
  }
}

export function readAllPhotos(): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  for (const item of photosDir().list()) {
    if (item instanceof File) out[item.name] = item.bytesSync();
  }
  return out;
}

export function replaceAllPhotos(photos: Record<string, Uint8Array>): void {
  const dir = photosDir();
  dir.delete();
  const fresh = photosDir();
  for (const [name, bytes] of Object.entries(photos)) {
    const f = new File(fresh, name);
    f.create({ overwrite: true });
    f.write(bytes);
  }
}

// ---------- documents ----------

export async function pickSpreadsheet(): Promise<{ name: string; base64: string } | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: [XLSX_MIME, 'application/vnd.ms-excel', 'text/csv', 'text/comma-separated-values', 'application/octet-stream'],
    copyToCacheDirectory: true,
  });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  const file = new File(a.uri);
  return { name: a.name, base64: await file.base64() };
}

export async function pickBackupFile(): Promise<Uint8Array | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/zip', 'application/octet-stream', '*/*'], copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.length) return null;
  return new File(res.assets[0].uri).bytes();
}

function exportsDir(): Directory {
  const dir = new Directory(Paths.cache, 'exports');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function safeFileName(s: string): string {
  return s.replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').slice(0, 60) || 'file';
}

async function shareFile(file: File, mimeType: string, dialogTitle: string) {
  if (!(await Sharing.isAvailableAsync())) throw new UserError('Sharing is not available on this phone.');
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle });
}

export async function shareXlsx(base64: string, fileName: string): Promise<void> {
  const f = new File(exportsDir(), `${safeFileName(fileName)}.xlsx`);
  f.create({ overwrite: true });
  f.write(base64, { encoding: 'base64' });
  await shareFile(f, XLSX_MIME, 'Share report');
}

export async function shareBackup(bytes: Uint8Array, fileName: string): Promise<void> {
  const f = new File(exportsDir(), `${safeFileName(fileName)}.zip`);
  f.create({ overwrite: true });
  f.write(bytes);
  await shareFile(f, 'application/zip', 'Save backup');
}

export async function shareText(message: string): Promise<void> {
  await Share.share({ message });
}
