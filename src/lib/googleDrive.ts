import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, type User } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const SCOPES = ['https://www.googleapis.com/auth/drive.file'];

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

// Keep OAuth access token strictly in memory — never in localStorage or sessionStorage
let cachedAccessToken: string | null = null;
let cachedUser: User | null = null;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedAccessToken = null;
    cachedUser = null;
  } else {
    cachedUser = user;
  }
});

export interface DriveBackupFile {
  id: string;
  name: string;
  size?: string;
  modifiedTime: string;
  createdTime?: string;
}

export function getGoogleDriveSession(): { user: User | null; connected: boolean } {
  return {
    user: cachedUser,
    connected: Boolean(cachedAccessToken && cachedUser),
  };
}

export async function connectGoogleDrive(): Promise<{ user: User; accessToken: string }> {
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not retrieve Google Drive access token');
  }
  cachedAccessToken = credential.accessToken;
  cachedUser = result.user;
  return { user: result.user, accessToken: cachedAccessToken };
}

export async function switchGoogleDriveAccount(): Promise<{ user: User; accessToken: string }> {
  cachedAccessToken = null;
  cachedUser = null;
  await auth.signOut();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not retrieve Google Drive access token');
  }
  cachedAccessToken = credential.accessToken;
  cachedUser = result.user;
  return { user: result.user, accessToken: cachedAccessToken };
}

export async function disconnectGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  cachedUser = null;
  await auth.signOut();
}

function requireToken(): string {
  if (!cachedAccessToken) {
    throw new Error('Google Drive is not connected. Please sign in with Google first.');
  }
  return cachedAccessToken;
}

async function ensureBackupFolder(folderName: string): Promise<string> {
  const token = requireToken();
  const safeName = folderName.replace(/'/g, "\\'");
  const q = encodeURIComponent(`name='${safeName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const listRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (listRes.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Drive session expired. Please reconnect.');
  }
  if (!listRes.ok) {
    throw new Error('Failed to search Google Drive folders');
  }
  const data = (await listRes.json()) as { files?: Array<{ id: string; name: string }> };
  if (data.files && data.files.length > 0) {
    return data.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error('Failed to create backup folder in Google Drive');
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function uploadBackupToDrive(
  folderName: string,
  fileName: string,
  snapshotObj: unknown,
): Promise<DriveBackupFile> {
  const token = requireToken();
  const folderId = await ensureBackupFolder(folderName);

  const metadata = {
    name: fileName,
    mimeType: 'application/json',
    parents: [folderId],
  };

  const boundary = `drmaysam_${Date.now()}`;
  const jsonBody = JSON.stringify(snapshotObj, null, 2);
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${jsonBody}\r\n` +
    `--${boundary}--`;

  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,modifiedTime', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Drive session expired. Please reconnect.');
  }
  if (!res.ok) {
    throw new Error('Failed to upload backup to Google Drive');
  }
  return (await res.json()) as DriveBackupFile;
}

export async function listDriveBackups(folderName: string): Promise<DriveBackupFile[]> {
  const token = requireToken();
  const folderId = await ensureBackupFolder(folderName);
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false and mimeType='application/json'`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&fields=files(id,name,size,modifiedTime,createdTime)&pageSize=25`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Drive session expired. Please reconnect.');
  }
  if (!res.ok) {
    throw new Error('Failed to list Google Drive backups');
  }
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return data.files || [];
}

export async function downloadDriveBackup(fileId: string): Promise<unknown> {
  const token = requireToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Drive session expired. Please reconnect.');
  }
  if (!res.ok) {
    throw new Error('Failed to download backup from Google Drive');
  }
  return await res.json();
}

export async function deleteDriveBackup(fileId: string): Promise<void> {
  const token = requireToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Drive session expired. Please reconnect.');
  }
  if (!res.ok) {
    throw new Error('Failed to delete backup from Google Drive');
  }
}
