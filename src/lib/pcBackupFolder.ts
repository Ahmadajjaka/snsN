// Browser File System Access API helper for saving automatic backups directly to a chosen PC folder.
// Stores only the FileSystemDirectoryHandle in IndexedDB (never credentials or tokens).

const DB_NAME = 'drmaysam_fs_handles';
const STORE_NAME = 'handles';
const HANDLE_KEY = 'backup_dir_v1';

interface FsDirectoryHandleLike {
  name: string;
  queryPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<{
    createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
  }>;
  entries?: () => AsyncIterableIterator<[string, { kind: 'file' | 'directory' }]>;
  removeEntry?: (name: string) => Promise<void>;
}

export type BackupDirectoryHandle = FsDirectoryHandleLike;

export function isDirectoryPickerSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveBackupFolderHandle(handle: BackupDirectoryHandle): Promise<void> {
  const db = await openHandleDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(handle, HANDLE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function getSavedBackupFolderHandle(): Promise<BackupDirectoryHandle | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openHandleDb();
    const handle = await new Promise<BackupDirectoryHandle | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as BackupDirectoryHandle) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

export async function clearSavedBackupFolderHandle(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function pickBackupFolder(): Promise<BackupDirectoryHandle> {
  const picker = (window as unknown as { showDirectoryPicker?: (opts?: { mode?: string }) => Promise<BackupDirectoryHandle> }).showDirectoryPicker;
  if (!picker) {
    throw new Error('Folder picker is not supported in this browser environment');
  }
  const handle = await picker({ mode: 'readwrite' });
  await saveBackupFolderHandle(handle);
  return handle;
}

export async function checkFolderPermission(
  handle: BackupDirectoryHandle,
  requestIfNeeded: boolean,
): Promise<boolean> {
  try {
    if (handle.queryPermission) {
      const status = await handle.queryPermission({ mode: 'readwrite' });
      if (status === 'granted') return true;
    }
    if (requestIfNeeded && handle.requestPermission) {
      const reqStatus = await handle.requestPermission({ mode: 'readwrite' });
      return reqStatus === 'granted';
    }
    return false;
  } catch {
    return false;
  }
}

export async function writeSnapshotToPcFolder(
  handle: BackupDirectoryHandle,
  filename: string,
  jsonText: string,
  opts?: { keepCount?: number; isAuto?: boolean; requestPermission?: boolean },
): Promise<{ written: boolean; pruned: number }> {
  const granted = await checkFolderPermission(handle, opts?.requestPermission ?? true);
  if (!granted) {
    return { written: false, pruned: 0 };
  }

  const fileHandle = await handle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(jsonText);
  await writable.close();

  let pruned = 0;
  if (opts?.isAuto && opts.keepCount && opts.keepCount >= 1 && handle.entries && handle.removeEntry) {
    const autoFiles: string[] = [];
    for await (const [entryName, entry] of handle.entries()) {
      if (entry.kind === 'file' && entryName.startsWith('drmaysam_auto_') && entryName.endsWith('.json')) {
        autoFiles.push(entryName);
      }
    }
    autoFiles.sort((a, b) => b.localeCompare(a));
    for (const stale of autoFiles.slice(opts.keepCount)) {
      try {
        await handle.removeEntry(stale);
        pruned += 1;
      } catch {
        // ignore deletion errors
      }
    }
  }

  return { written: true, pruned };
}

export function downloadTextFile(filename: string, content: string, mime = 'application/json'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
