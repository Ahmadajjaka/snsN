import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BACKUPS_DIR, DB_PATH, db, runTransaction } from './db.ts';

export const BACKUP_TABLES = [
  'roles',
  'users',
  'patients',
  'medical_histories',
  'teeth',
  'dental_conditions',
  'treatment_catalog',
  'appointments',
  'treatments',
  'treatment_plans',
  'treatment_sessions',
  'plan_installments',
  'invoices',
  'payments',
  'expenses',
  'cashbox_transactions',
  'suppliers',
  'inventory_items',
  'attachments',
  'prescriptions',
  'lab_orders',
  'consent_forms',
  'audit_logs',
  'settings',
] as const;

export interface BackupSnapshot {
  app: 'DR MAYSAM Dental Clinic ERP';
  version: string;
  createdAt: string;
  checksumSha256: string;
  counts: Record<string, number>;
  tables: Record<string, Array<Record<string, unknown>>>;
}

export interface BackupFileEntry {
  filename: string;
  relativePath: string;
  subfolder: string;
  kind: 'json' | 'sqlite';
  isAuto: boolean;
  sizeBytes: number;
  modifiedAt: string;
}

export interface AutoBackupConfig {
  enabled: boolean;
  intervalDays: number;
  keepCount: number;
  subfolder: string;
  lastAutoBackup: string;
}

export function sanitizeSubfolder(raw?: string): string {
  const cleaned = (raw || '').trim().replace(/^\/+|\/+$/g, '');
  if (!cleaned) return '';
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(cleaned)) {
    throw new Error('Backup subfolder must use only letters, numbers, dashes, or underscores (max 40 chars)');
  }
  return cleaned;
}

export function resolveSafeBackupDir(subfolder = ''): string {
  const safeSub = sanitizeSubfolder(subfolder);
  const targetDir = safeSub ? path.resolve(BACKUPS_DIR, safeSub) : BACKUPS_DIR;
  if (targetDir !== BACKUPS_DIR && !targetDir.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Backup directory path traversal denied');
  }
  fs.mkdirSync(targetDir, { recursive: true });
  return targetDir;
}

function assertSafeFilename(filename: string, subfolder = ''): string {
  const base = path.basename(filename);
  if (base !== filename || !/^[a-zA-Z0-9._-]+\.(json|db)$/.test(base)) {
    throw new Error('Invalid backup filename');
  }
  const dir = resolveSafeBackupDir(subfolder);
  const resolved = path.resolve(dir, base);
  if (!resolved.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Path traversal denied');
  }
  return resolved;
}

export function assertSafeRelativeBackupPath(relPath: string): string {
  const normalized = relPath.replace(/\\/g, '/').trim().replace(/^\/+/, '');
  const parts = normalized.split('/');
  if (parts.length === 1) {
    return assertSafeFilename(parts[0], '');
  }
  if (parts.length === 2) {
    return assertSafeFilename(parts[1], parts[0]);
  }
  throw new Error('Invalid backup path');
}

export function buildJsonSnapshot(): BackupSnapshot {
  const tables: Record<string, Array<Record<string, unknown>>> = {};
  const counts: Record<string, number> = {};

  for (const table of BACKUP_TABLES) {
    const rows = db.prepare(`SELECT * FROM ${table}`).all() as Array<Record<string, unknown>>;
    tables[table] = rows;
    counts[table] = rows.length;
  }

  const payload = JSON.stringify(tables);
  const checksumSha256 = crypto.createHash('sha256').update(payload).digest('hex');

  return {
    app: 'DR MAYSAM Dental Clinic ERP',
    version: '1.3.0',
    createdAt: new Date().toISOString(),
    checksumSha256,
    counts,
    tables,
  };
}

export function createLocalBackup(): { filename: string; sizeBytes: number; createdAt: string; checksumSha256: string } {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `drmaysam_backup_${stamp}.json`;
  const target = assertSafeFilename(filename);
  const snapshot = buildJsonSnapshot();
  const content = JSON.stringify(snapshot, null, 2);
  fs.writeFileSync(target, content, 'utf8');

  // Also refresh a raw SQLite copy for desktop portability
  const sqliteCopyName = `drmaysam_clinic_${stamp}.db`;
  const sqliteTarget = assertSafeFilename(sqliteCopyName);
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    fs.copyFileSync(DB_PATH, sqliteTarget);
  } catch {
    // JSON snapshot already succeeded
  }

  db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)').run(
    'last_local_backup',
    snapshot.createdAt,
    snapshot.createdAt,
  );

  const stat = fs.statSync(target);
  return {
    filename,
    sizeBytes: stat.size,
    createdAt: snapshot.createdAt,
    checksumSha256: snapshot.checksumSha256,
  };
}

export function getAutoBackupConfig(): AutoBackupConfig {
  const rows = db
    .prepare(
      `SELECT key, value FROM settings WHERE key IN ('auto_backup_enabled','auto_backup_interval_days','auto_backup_keep_count','auto_backup_subfolder','last_auto_backup')`,
    )
    .all() as Array<{ key: string; value: string }>;
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  const intervalDays = Math.max(1, Math.min(365, Math.round(Number(map.auto_backup_interval_days || '7') || 7)));
  const keepCount = Math.max(1, Math.min(30, Math.round(Number(map.auto_backup_keep_count || '3') || 3)));
  let subfolder = 'auto';
  try {
    subfolder = sanitizeSubfolder(map.auto_backup_subfolder ?? 'auto');
  } catch {
    subfolder = 'auto';
  }
  return {
    enabled: map.auto_backup_enabled !== 'false',
    intervalDays,
    keepCount,
    subfolder,
    lastAutoBackup: map.last_auto_backup || '',
  };
}

export function pruneAutoBackups(subfolder: string, keepCount: number): number {
  const dir = resolveSafeBackupDir(subfolder);
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('drmaysam_auto_') && (f.endsWith('.json') || f.endsWith('.db')))
    .map((f) => {
      const full = path.resolve(dir, f);
      const stat = fs.statSync(full);
      const stampMatch = f.match(/^drmaysam_auto_(.+)\.(json|db)$/);
      return {
        filename: f,
        full,
        stamp: stampMatch ? stampMatch[1] : f,
        mtimeMs: stat.mtimeMs,
      };
    });

  // Group .json and .db pairs by timestamp so retention counts full backup sets
  const groups = new Map<string, Array<{ full: string; mtimeMs: number }>>();
  for (const item of files) {
    const list = groups.get(item.stamp) || [];
    list.push({ full: item.full, mtimeMs: item.mtimeMs });
    groups.set(item.stamp, list);
  }

  const orderedGroups = [...groups.entries()].sort((a, b) => {
    const maxA = Math.max(...a[1].map((x) => x.mtimeMs));
    const maxB = Math.max(...b[1].map((x) => x.mtimeMs));
    return maxB - maxA;
  });

  let deleted = 0;
  for (const [, entries] of orderedGroups.slice(Math.max(1, keepCount))) {
    for (const entry of entries) {
      if (entry.full.startsWith(BACKUPS_DIR + path.sep) && fs.existsSync(entry.full)) {
        fs.unlinkSync(entry.full);
        deleted += 1;
      }
    }
  }
  return deleted;
}

export function createAutoBackupIfDue(force = false): {
  created: boolean;
  reason?: string;
  filename?: string;
  relativePath?: string;
  sizeBytes?: number;
  createdAt?: string;
  prunedFiles?: number;
  config: AutoBackupConfig;
} {
  const config = getAutoBackupConfig();
  if (!force && !config.enabled) {
    return { created: false, reason: 'disabled', config };
  }
  if (!force && config.lastAutoBackup) {
    const lastMs = new Date(config.lastAutoBackup).getTime();
    const intervalMs = config.intervalDays * 24 * 60 * 60 * 1000;
    if (Number.isFinite(lastMs) && Date.now() - lastMs < intervalMs) {
      return { created: false, reason: 'not_due', config };
    }
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `drmaysam_auto_${stamp}.json`;
  const target = assertSafeFilename(filename, config.subfolder);
  const snapshot = buildJsonSnapshot();
  fs.writeFileSync(target, JSON.stringify(snapshot, null, 2), 'utf8');

  const sqliteName = `drmaysam_auto_${stamp}.db`;
  const sqliteTarget = assertSafeFilename(sqliteName, config.subfolder);
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    fs.copyFileSync(DB_PATH, sqliteTarget);
  } catch {
    // JSON auto-backup already saved
  }

  const prunedFiles = pruneAutoBackups(config.subfolder, config.keepCount);
  const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)');
  stmt.run('last_auto_backup', snapshot.createdAt, snapshot.createdAt);
  stmt.run('last_local_backup', snapshot.createdAt, snapshot.createdAt);

  const stat = fs.statSync(target);
  const relativePath = config.subfolder ? `${config.subfolder}/${filename}` : filename;
  return {
    created: true,
    filename,
    relativePath,
    sizeBytes: stat.size,
    createdAt: snapshot.createdAt,
    prunedFiles,
    config: { ...config, lastAutoBackup: snapshot.createdAt },
  };
}

export function createRawDatabaseExportTemp(): { tempPath: string; downloadName: string } {
  const safeTmpDir = path.resolve(path.dirname(DB_PATH), 'tmp_exports');
  fs.mkdirSync(safeTmpDir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  const rand = crypto.randomBytes(4).toString('hex');
  const tempPath = path.resolve(safeTmpDir, `drmaysam_export_${stamp}_${rand}.db`);
  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  fs.copyFileSync(DB_PATH, tempPath);
  return {
    tempPath,
    downloadName: `drmaysam_clinic_${stamp}.db`,
  };
}

export function listAllBackups(activeSubfolder = ''): BackupFileEntry[] {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  const results: BackupFileEntry[] = [];
  const scanDir = (dir: string, subfolder: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!subfolder && /^[a-zA-Z0-9_-]{1,40}$/.test(entry.name)) {
          scanDir(path.resolve(dir, entry.name), entry.name);
        }
        continue;
      }
      if (!entry.isFile()) continue;
      if (!entry.name.endsWith('.json') && !entry.name.endsWith('.db')) continue;
      const full = path.resolve(dir, entry.name);
      const stat = fs.statSync(full);
      results.push({
        filename: entry.name,
        relativePath: subfolder ? `${subfolder}/${entry.name}` : entry.name,
        subfolder,
        kind: entry.name.endsWith('.db') ? 'sqlite' : 'json',
        isAuto: entry.name.startsWith('drmaysam_auto_'),
        sizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
      });
    }
  };
  scanDir(BACKUPS_DIR, '');
  if (activeSubfolder) {
    try {
      const safe = sanitizeSubfolder(activeSubfolder);
      if (safe) resolveSafeBackupDir(safe);
    } catch {
      // ignore invalid subfolder query
    }
  }
  return results.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

export function listLocalBackups(): Array<{ filename: string; kind: 'json' | 'sqlite'; sizeBytes: number; modifiedAt: string }> {
  return listAllBackups().map((e) => ({
    filename: e.relativePath,
    kind: e.kind,
    sizeBytes: e.sizeBytes,
    modifiedAt: e.modifiedAt,
  }));
}

export function getLocalBackupPath(filenameOrRelPath: string): string {
  const full = assertSafeRelativeBackupPath(filenameOrRelPath);
  if (!fs.existsSync(full)) {
    throw new Error('Backup file not found');
  }
  return full;
}

export function deleteLocalBackup(filenameOrRelPath: string): void {
  const full = assertSafeRelativeBackupPath(filenameOrRelPath);
  if (!fs.existsSync(full)) {
    throw new Error('Backup file not found');
  }
  fs.unlinkSync(full);
}

export function restoreFromJsonSnapshot(rawSnapshot: unknown): { restoredTables: number; totalRows: number } {
  if (!rawSnapshot || typeof rawSnapshot !== 'object') {
    throw new Error('Invalid backup format');
  }
  const snap = rawSnapshot as Partial<BackupSnapshot>;
  if (snap.app !== 'DR MAYSAM Dental Clinic ERP' || !snap.tables || typeof snap.tables !== 'object') {
    throw new Error('Backup file does not belong to DR MAYSAM Dental Clinic ERP');
  }

  // Verify checksum if present
  if (snap.checksumSha256) {
    const computed = crypto.createHash('sha256').update(JSON.stringify(snap.tables)).digest('hex');
    if (computed !== snap.checksumSha256) {
      throw new Error('Backup checksum verification failed (file may be modified or corrupted)');
    }
  }

  let totalRows = 0;
  let restoredTables = 0;

  db.exec('PRAGMA foreign_keys = OFF;');
  try {
    runTransaction(() => {
      // Clear tables in reverse dependency order
      for (const table of [...BACKUP_TABLES].reverse()) {
        if (Array.isArray(snap.tables![table])) {
          db.exec(`DELETE FROM ${table};`);
        }
      }

      for (const table of BACKUP_TABLES) {
        const rows = snap.tables![table];
        if (!Array.isArray(rows) || rows.length === 0) continue;

        const validCols = new Set(
          (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((c) => c.name),
        );

        const first = rows[0];
        if (!first || typeof first !== 'object') continue;
        const cols = Object.keys(first).filter((k) => validCols.has(k));
        if (cols.length === 0) continue;

        const placeholders = cols.map(() => '?').join(', ');
        const stmt = db.prepare(`INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`);

        for (const row of rows) {
          const vals = cols.map((col) => {
            const v = row[col];
            if (v === undefined) return null;
            if (typeof v === 'object' && v !== null) return JSON.stringify(v);
            return v as string | number | null;
          });
          stmt.run(...vals);
          totalRows += 1;
        }
        restoredTables += 1;
      }
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }

  return { restoredTables, totalRows };
}

export function runIntegrityCheck(): { ok: boolean; result: string; sizeBytes: number; path: string } {
  const row = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
  const stat = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH) : { size: 0 };
  return {
    ok: row.integrity_check === 'ok',
    result: row.integrity_check,
    sizeBytes: stat.size,
    path: DB_PATH,
  };
}
