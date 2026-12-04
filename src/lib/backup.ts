import type { AppData } from './types';
import { getState, normalise, replaceAll, update } from './store';
import { allPhotos, savePhoto } from './photos';

export interface BackupFile {
  app: 'FORM';
  exportedAt: string;
  data: AppData;
  photos?: Record<string, string>;
}

export async function makeBackup(includePhotos: boolean): Promise<Blob> {
  const file: BackupFile = { app: 'FORM', exportedAt: new Date().toISOString(), data: getState() };
  if (includePhotos) {
    try {
      file.photos = await allPhotos();
    } catch {
      /* photos unavailable — still export data */
    }
  }
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

export async function downloadBackup(includePhotos: boolean): Promise<void> {
  const blob = await makeBackup(includePhotos);
  const name = `FORM-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  // iPhone: the share sheet lets you "Save to Files" / iCloud Drive / AirDrop.
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'FORM backup' });
      update((d) => (d.settings.lastBackupAt = new Date().toISOString()));
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  update((d) => (d.settings.lastBackupAt = new Date().toISOString()));
}

export function parseBackup(text: string): BackupFile {
  const parsed = JSON.parse(text);
  if (parsed?.app !== 'FORM' || !parsed.data) throw new Error('That file is not a FORM backup.');
  return parsed as BackupFile;
}

export async function restoreBackup(file: BackupFile): Promise<void> {
  if (file.photos) for (const [id, url] of Object.entries(file.photos)) await savePhoto(id, url);
  replaceAll(normalise(file.data));
}
