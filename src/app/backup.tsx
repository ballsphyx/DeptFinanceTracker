import { useRouter } from 'expo-router';
import { useState } from 'react';
import { buildBackupZip, dumpData, parseBackupZip, restoreData } from '@/core/backup';
import { getSetting, nowIso, setSetting, todayIso } from '@/core/common';
import { setCurrencySymbol } from '@/core/money';
import { formatDate } from '@/core/share';
import { pickBackupFile, readAllPhotos, replaceAllPhotos, shareBackup } from '@/platform/files';
import { getDb, invalidate, showError, useQuery } from '@/state/store';
import { Banner, Button, Card, Screen, SectionTitle, Text } from '@/ui/components';
import { confirm } from '@/ui/dialogs';
import { Title } from '@/ui/layout';
import { space } from '@/ui/theme';

export default function Backup() {
  const router = useRouter();
  const [busy, setBusy] = useState<'backup' | 'restore' | null>(null);
  const lastBackup = useQuery((db) => getSetting(db, 'last_backup_at'), []);

  const backup = async () => {
    setBusy('backup');
    try {
      const db = getDb();
      const data = dumpData(db);
      const zip = buildBackupZip(data, readAllPhotos());
      await shareBackup(zip, `contributions-backup-${todayIso()}`);
      // The share sheet can't tell us where it was saved; record the attempt.
      setSetting(db, 'last_backup_at', nowIso());
      invalidate();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    setBusy('restore');
    try {
      const bytes = await pickBackupFile();
      if (!bytes) return;
      const { data, photos } = parseBackupZip(bytes);
      const semesters = (data.tables.semesters ?? []).length;
      const students = (data.tables.students ?? []).length;
      const ok = await confirm(
        'Replace everything with this backup?',
        `Backup from ${formatDate(todayIso(new Date(data.exportedAt)))} with ${semesters} semester${semesters === 1 ? '' : 's'} and ${students} students. All data currently on this phone will be replaced. This can't be undone.`,
        'Replace',
        true,
      );
      if (!ok) return;
      const db = getDb();
      restoreData(db, data);
      setCurrencySymbol(getSetting(db, 'currency_symbol') ?? '₱');
      replaceAllPhotos(photos);
      invalidate();
      await confirm('Backup restored', 'Your data has been restored.', 'OK');
      router.dismissAll();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <Title title="Backup and restore" />
      <Text variant="small">
        Everything is stored only on this phone. If the phone is lost or the app is uninstalled, the data is gone unless you have a backup. Save backups somewhere off the phone, like Google Drive or by sending them to yourself.
      </Text>
      <Banner tone={lastBackup ? 'accent' : 'warning'} icon={lastBackup ? 'checkmark-circle-outline' : 'alert-circle-outline'}>
        {lastBackup ? `Last backup: ${formatDate(todayIso(new Date(lastBackup)))}` : 'No backup made yet.'}
      </Banner>
      <SectionTitle>Back up</SectionTitle>
      <Card style={{ padding: space.lg, gap: space.md }}>
        <Text variant="small">Creates one .zip file with all records and photos, then opens the share menu so you can save it.</Text>
        <Button label="Create backup" variant="primary" icon="cloud-upload-outline" onPress={backup} loading={busy === 'backup'} disabled={busy !== null} />
      </Card>
      <SectionTitle>Restore</SectionTitle>
      <Card style={{ padding: space.lg, gap: space.md }}>
        <Text variant="small">Use this on a new phone, or to undo a mistake by going back to an earlier backup. It replaces all data on this phone.</Text>
        <Button label="Restore from backup" icon="cloud-download-outline" variant="danger" onPress={restore} loading={busy === 'restore'} disabled={busy !== null} />
      </Card>
    </Screen>
  );
}
