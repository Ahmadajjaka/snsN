import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  buildJsonSnapshot,
  createAutoBackupIfDue,
  createLocalBackup,
  createRawDatabaseExportTemp,
  deleteLocalBackup,
  getAutoBackupConfig,
  getLocalBackupPath,
  listAllBackups,
  restoreFromJsonSnapshot,
  runIntegrityCheck,
  sanitizeSubfolder,
} from './server/backup.ts';
import {
  BACKUPS_DIR,
  DB_PATH,
  closeDatabaseSafely,
  db,
  generateId,
  getUserCount,
  hashPassword,
  initializeDatabase,
  logAudit,
  runTransaction,
  verifyPassword,
  wipeDatabaseAll,
} from './server/db.ts';
import { PRESET_CATEGORY_META, mergePresetsWithDefaults } from './shared/presets.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const dbInitInfo = initializeDatabase();

interface AuthUser {
  id: string;
  username: string;
  fullNameAr: string;
  fullNameEn: string;
  titleAr: string;
  titleEn: string;
  roleId: string;
  roleName: string;
  roleLabelAr: string;
  roleLabelEn: string;
  permissions: string[];
  avatarUrl: string;
  driveEmail: string;
}

interface AuthedRequest extends Request {
  user?: AuthUser;
  token?: string;
}

function getSettingsMap(): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>;
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

function convertToUsd(amount: number, currency: string, settings?: Record<string, string>): { amountUsd: number; rate: number } {
  const s = settings || getSettingsMap();
  if (currency === 'USD') return { amountUsd: amount, rate: 1 };
  if (currency === 'EUR') {
    const rate = Number(s.rate_eur || '0.92') || 0.92;
    return { amountUsd: Number((amount / rate).toFixed(2)), rate };
  }
  const rate = Number(s.rate_syp || '11500') || 11500;
  return { amountUsd: Number((amount / rate).toFixed(2)), rate };
}

function parseBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const tok = header.slice(7).trim();
  return tok.length >= 16 ? tok : null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = parseBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.full_name_ar, u.full_name_en, u.title_ar, u.title_en,
              u.role_id, u.avatar_url, u.drive_email, u.is_active,
              r.name as role_name, r.label_ar as role_label_ar, r.label_en as role_label_en, r.permissions_json,
              s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN roles r ON r.id = u.role_id
       WHERE s.token = ?`,
    )
    .get(token) as
    | {
        id: string;
        username: string;
        full_name_ar: string;
        full_name_en: string;
        title_ar: string;
        title_en: string;
        role_id: string;
        avatar_url: string;
        drive_email: string;
        is_active: number;
        role_name: string;
        role_label_ar: string;
        role_label_en: string;
        permissions_json: string;
        expires_at: string;
      }
    | undefined;

  if (!row || !row.is_active || new Date(row.expires_at).getTime() < Date.now()) {
    res.status(401).json({ error: 'Session expired or invalid' });
    return;
  }

  req.token = token;
  req.user = {
    id: row.id,
    username: row.username,
    fullNameAr: row.full_name_ar,
    fullNameEn: row.full_name_en,
    titleAr: row.title_ar,
    titleEn: row.title_en,
    roleId: row.role_id,
    roleName: row.role_name,
    roleLabelAr: row.role_label_ar,
    roleLabelEn: row.role_label_en,
    permissions: JSON.parse(row.permissions_json) as string[],
    avatarUrl: row.avatar_url,
    driveEmail: row.drive_email || '',
  };
  next();
}

function hasPermission(user: AuthUser | undefined, perm: string): boolean {
  if (!user) return false;
  if (user.permissions.includes('*')) return true;
  return user.permissions.includes(perm);
}

function requireRole(allowedRoles: string[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !allowedRoles.includes(req.user.roleName)) {
      res.status(403).json({ error: 'Insufficient permissions for this action' });
      return;
    }
    next();
  };
}

function nextSequentialCode(table: string, col: string, prefix: string, pad = 4): string {
  const row = db.prepare(`SELECT COUNT(*) as cnt FROM ${table}`).get() as { cnt: number };
  let n = row.cnt + 1;
  while (true) {
    const candidate = `${prefix}${String(n).padStart(pad, '0')}`;
    const exists = db.prepare(`SELECT 1 FROM ${table} WHERE ${col} = ?`).get(candidate);
    if (!exists) return candidate;
    n += 1;
  }
}

function sanitizeImageOrPdfDataUrl(url: string): boolean {
  if (url.startsWith('/src/assets/images/')) return true;
  if (/^data:(image\/(jpeg|png|webp|gif)|application\/pdf);base64,[A-Za-z0-9+/=]+$/.test(url)) {
    // 12 MB binary ≈ 16.78M base64 chars + header
    return url.length <= 17_000_000;
  }
  return false;
}

const app = express();
app.use(express.json({ limit: '30mb' }));

// Health check (real startup initialization endpoint for splash screen)
app.get('/api/health', (_req, res) => {
  try {
    const ping = db.prepare('SELECT COUNT(*) as patients FROM patients').get() as { patients: number };
    const appts = db.prepare('SELECT COUNT(*) as appointments FROM appointments').get() as { appointments: number };
    const settings = getSettingsMap();
    res.json({
      ok: true,
      version: settings.version || '1.3.0',
      database: {
        engine: 'SQLite (node:sqlite WAL)',
        tables: dbInitInfo.tables,
        integrity: dbInitInfo.integrity,
        patients: ping.patients,
        appointments: appts.appointments,
      },
      defaultLanguage: settings.default_language || 'ar',
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

// Lightweight in-memory rate limiter for public auth/recovery routes
const authAttempts = new Map<string, { count: number; resetAt: number }>();
function checkAuthRateLimit(req: Request, res: Response, bucket: string, max = 12, windowMs = 60_000): boolean {
  const key = `${bucket}:${req.ip || 'local'}`;
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    authAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= max) {
    res.status(429).json({ error: 'Too many attempts. Please wait a minute and try again.' });
    return false;
  }
  entry.count += 1;
  return true;
}

// Public login metadata (usernames & roles only — never passwords)
app.get('/api/auth/hints', (_req, res) => {
  const settings = getSettingsMap();
  const users = db
    .prepare(
      `SELECT u.username, u.full_name_ar, u.full_name_en, r.name as role_name, r.label_ar, r.label_en
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.is_active = 1
       ORDER BY u.created_at ASC`,
    )
    .all();
  res.json({
    version: settings.version || '2.0.0',
    setupRequired: getUserCount() === 0,
    clinicNameAr: settings.clinic_name_ar || 'DR MAYSAM Dental Clinic',
    clinicNameEn: settings.clinic_name_en || 'DR MAYSAM Dental Clinic',
    accounts: users,
  });
});

// First-run owner account setup (atomically locks once any user account exists)
app.post('/api/auth/setup-owner', (req, res) => {
  if (!checkAuthRateLimit(req, res, 'setup', 10, 60_000)) return;
  if (getUserCount() > 0) {
    res.status(403).json({ error: 'Clinic owner account is already configured.' });
    return;
  }
  const schema = z.object({
    clinicNameAr: z.string().trim().min(2).max(160).optional().default('عيادة د. ميسم لطب وتجميل الأسنان'),
    clinicNameEn: z.string().trim().min(2).max(160).optional().default('DR MAYSAM Dental Clinic'),
    phone: z.string().trim().max(60).optional().default(''),
    fullNameAr: z.string().trim().min(2).max(120),
    fullNameEn: z.string().trim().min(2).max(120).optional().default(''),
    username: z
      .string()
      .trim()
      .min(3)
      .max(40)
      .regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, numbers, dots, underscores, or dashes only'),
    password: z.string().min(6).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup fields' });
    return;
  }
  const d = parsed.data;
  const userId = generateId('usr');
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const nowIso = now.toISOString();
  const exp = new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString();

  try {
    runTransaction(() => {
      if (getUserCount() > 0) {
        throw new Error('ALREADY_CONFIGURED');
      }
      db.prepare(
        `INSERT INTO users (id, username, password_hash, full_name_ar, full_name_en, title_ar, title_en, role_id, avatar_url, drive_email, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'role_admin', '', '', 1, ?)`,
      ).run(
        userId,
        d.username,
        hashPassword(d.password),
        d.fullNameAr,
        d.fullNameEn || d.fullNameAr,
        'مدير العيادة / طبيب الأسنان',
        'Clinic Owner / Lead Dentist',
        nowIso,
      );
      const upsertSetting = db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)');
      upsertSetting.run('clinic_name_ar', d.clinicNameAr, nowIso);
      upsertSetting.run('clinic_name_en', d.clinicNameEn, nowIso);
      if (d.phone) upsertSetting.run('phone', d.phone, nowIso);
      db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(token, userId, nowIso, exp);
      logAudit(userId, d.fullNameAr, 'OWNER_SETUP', 'User', userId, `إعداد حساب المالك الأول: ${d.username}`);
    });
  } catch (err) {
    if ((err as Error).message === 'ALREADY_CONFIGURED') {
      res.status(403).json({ error: 'Clinic owner account is already configured.' });
      return;
    }
    res.status(400).json({ error: (err as Error).message });
    return;
  }

  res.status(201).json({
    token,
    user: {
      id: userId,
      username: d.username,
      fullNameAr: d.fullNameAr,
      fullNameEn: d.fullNameEn || d.fullNameAr,
      titleAr: 'مدير العيادة / طبيب الأسنان',
      titleEn: 'Clinic Owner / Lead Dentist',
      roleId: 'role_admin',
      roleName: 'Admin',
      roleLabelAr: 'مدير النظام / طبيبة رئيسية',
      roleLabelEn: 'Admin / Lead Dentist',
      permissions: ['*'],
      avatarUrl: '',
      driveEmail: '',
    },
  });
});

// Forgot password -> Delete account from outside Login screen (requires exact username + typed confirmation phrase)
app.post('/api/auth/forgot-delete-account', (req, res) => {
  if (!checkAuthRateLimit(req, res, 'forgot_delete', 8, 60_000)) return;
  const schema = z.object({
    username: z.string().trim().min(1).max(60),
    confirmText: z.string().trim().min(1).max(60),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Username and confirmation text are required.' });
    return;
  }
  const { username, confirmText } = parsed.data;
  const normalizedConfirm = confirmText.trim().toUpperCase();
  const validPhrases = ['DELETE ACCOUNT', 'حذف الحساب'];
  if (!validPhrases.includes(normalizedConfirm) && !validPhrases.includes(confirmText.trim())) {
    res.status(400).json({ error: 'Confirmation phrase does not match.' });
    return;
  }

  const target = db
    .prepare('SELECT id, username, full_name_ar FROM users WHERE username = ?')
    .get(username) as { id: string; username: string; full_name_ar: string } | undefined;

  if (!target) {
    res.status(404).json({ error: 'No account found with that exact username.' });
    return;
  }

  runTransaction(() => {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id);
    db.prepare('DELETE FROM users WHERE id = ?').run(target.id);
    logAudit(
      null,
      'Login Recovery',
      'ACCOUNT_DELETED_RECOVERY',
      'User',
      target.username,
      `حذف الحساب من شاشة تسجيل الدخول بعد تأكيد اسم المستخدم وعبارة التأكيد (${target.username})`,
    );
  });

  res.json({
    ok: true,
    deletedUsername: target.username,
    setupRequired: getUserCount() === 0,
  });
});

// Login
app.post('/api/auth/login', (req, res) => {
  const schema = z.object({
    username: z.string().trim().min(1),
    password: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Username and password are required' });
    return;
  }
  const { username, password } = parsed.data;
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.password_hash, u.full_name_ar, u.full_name_en, u.title_ar, u.title_en,
              u.role_id, u.avatar_url, u.drive_email, u.is_active,
              r.name as role_name, r.label_ar as role_label_ar, r.label_en as role_label_en, r.permissions_json
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE LOWER(u.username) = LOWER(?)`,
    )
    .get(username) as
    | {
        id: string;
        username: string;
        password_hash: string;
        full_name_ar: string;
        full_name_en: string;
        title_ar: string;
        title_en: string;
        role_id: string;
        avatar_url: string;
        drive_email: string;
        is_active: number;
        role_name: string;
        role_label_ar: string;
        role_label_en: string;
        permissions_json: string;
      }
    | undefined;

  if (!row || !row.is_active || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid username or password' });
    return;
  }

  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const exp = new Date(now.getTime() + 12 * 60 * 60 * 1000);
  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    token,
    row.id,
    now.toISOString(),
    exp.toISOString(),
  );
  logAudit(row.id, row.full_name_ar, 'LOGIN', 'Session', row.id, `تسجيل دخول المستخدم ${row.username}`);

  res.json({
    token,
    user: {
      id: row.id,
      username: row.username,
      fullNameAr: row.full_name_ar,
      fullNameEn: row.full_name_en,
      titleAr: row.title_ar,
      titleEn: row.title_en,
      roleId: row.role_id,
      roleName: row.role_name,
      roleLabelAr: row.role_label_ar,
      roleLabelEn: row.role_label_en,
      permissions: JSON.parse(row.permissions_json),
      avatarUrl: row.avatar_url,
      driveEmail: row.drive_email || '',
    },
  });
});

// Protected routes below
app.use('/api', (req, res, next) => {
  if (
    req.path === '/health' ||
    req.path === '/auth/login' ||
    req.path === '/auth/hints' ||
    req.path === '/auth/setup-owner' ||
    req.path === '/auth/forgot-delete-account'
  ) {
    next();
    return;
  }
  requireAuth(req as AuthedRequest, res, next);
});

app.get('/api/auth/me', (req: AuthedRequest, res) => {
  res.json({ user: req.user, settings: getSettingsMap() });
});

app.post('/api/auth/logout', (req: AuthedRequest, res) => {
  if (req.token) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.token);
  }
  if (req.user) {
    logAudit(req.user.id, req.user.fullNameAr, 'LOGOUT', 'Session', req.user.id, `تسجيل خروج ${req.user.username}`);
  }
  res.json({ ok: true });
});

app.post('/api/auth/change-password', (req: AuthedRequest, res) => {
  const schema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'New password must be at least 8 characters' });
    return;
  }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string };
  if (!verifyPassword(parsed.data.currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(parsed.data.newPassword), req.user!.id);
  if (req.user!.roleName === 'Admin') {
    db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)').run(
      'default_password_active',
      'false',
      new Date().toISOString(),
    );
  }
  logAudit(req.user!.id, req.user!.fullNameAr, 'PASSWORD_CHANGED', 'User', req.user!.id, 'تحديث كلمة المرور بنجاح');
  res.json({ ok: true });
});

app.put('/api/auth/drive-preference', (req: AuthedRequest, res) => {
  const schema = z.object({
    driveEmail: z.union([z.literal(''), z.string().trim().email().max(180)]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid email address for Google Drive preference' });
    return;
  }
  const email = parsed.data.driveEmail;
  db.prepare('UPDATE users SET drive_email = ? WHERE id = ?').run(email, req.user!.id);
  logAudit(
    req.user!.id,
    req.user!.fullNameAr,
    'DRIVE_PREFERENCE_UPDATED',
    'User',
    req.user!.id,
    email ? `تحديد حساب النسخ الاحتياطي الاختياري: ${email}` : 'إزالة حساب النسخ الاحتياطي المرتبط بالمستخدم',
  );
  res.json({ ok: true, driveEmail: email });
});

// Global Search
app.get('/api/search', (req: AuthedRequest, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    res.json({ patients: [], invoices: [], appointments: [], inventory: [] });
    return;
  }
  const like = `%${q}%`;
  const patients = db
    .prepare('SELECT id, patient_code, full_name, phone FROM patients WHERE full_name LIKE ? OR patient_code LIKE ? OR phone LIKE ? LIMIT 6')
    .all(like, like, like);
  const invoices = db
    .prepare(
      `SELECT i.id, i.invoice_number, i.total, i.currency, i.status, p.full_name as patient_name
       FROM invoices i JOIN patients p ON p.id = i.patient_id
       WHERE i.invoice_number LIKE ? OR p.full_name LIKE ? LIMIT 5`,
    )
    .all(like, like);
  const appointments = db
    .prepare(
      `SELECT a.id, a.treatment_type, a.start_datetime, a.status, p.full_name as patient_name
       FROM appointments a JOIN patients p ON p.id = a.patient_id
       WHERE p.full_name LIKE ? OR a.treatment_type LIKE ? ORDER BY a.start_datetime DESC LIMIT 5`,
    )
    .all(like, like);
  const inventory = db
    .prepare('SELECT id, sku, name, quantity, min_threshold FROM inventory_items WHERE name LIKE ? OR sku LIKE ? LIMIT 5')
    .all(like, like);
  res.json({ patients, invoices, appointments, inventory });
});

// Dashboard Live KPIs & Charts
app.get('/api/dashboard', (_req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);

  const totalPatients = (db.prepare('SELECT COUNT(*) as cnt FROM patients').get() as { cnt: number }).cnt;
  const todayAppointments = (
    db.prepare('SELECT COUNT(*) as cnt FROM appointments WHERE substr(start_datetime, 1, 10) = ?').get(today) as { cnt: number }
  ).cnt;
  const waitingPatients = (
    db
      .prepare("SELECT COUNT(*) as cnt FROM appointments WHERE substr(start_datetime, 1, 10) = ? AND status IN ('Arrived','Confirmed')")
      .get(today) as { cnt: number }
  ).cnt;
  const completedTreatments = (
    db.prepare("SELECT COUNT(*) as cnt FROM treatments WHERE status = 'completed'").get() as { cnt: number }
  ).cnt;
  const todayRevenueUsd = (
    db.prepare('SELECT COALESCE(SUM(amount_usd), 0) as total FROM payments WHERE payment_date = ?').get(today) as { total: number }
  ).total;
  const monthlyRevenueUsd = (
    db.prepare('SELECT COALESCE(SUM(amount_usd), 0) as total FROM payments WHERE substr(payment_date, 1, 7) = ?').get(monthPrefix) as { total: number }
  ).total;
  const totalRevenueUsd = (
    db.prepare('SELECT COALESCE(SUM(amount_usd), 0) as total FROM payments').get() as { total: number }
  ).total;
  const totalExpensesUsd = (
    db.prepare('SELECT COALESCE(SUM(amount_usd), 0) as total FROM expenses').get() as { total: number }
  ).total;

  // Outstanding debts aggregated directly in SQL (fast even at 70k+ invoices)
  const invAggRows = db
    .prepare(
      `SELECT currency, COALESCE(SUM(MAX(0, total - paid_amount)), 0) as remaining
       FROM invoices WHERE status != 'cancelled' GROUP BY currency`,
    )
    .all() as Array<{ currency: string; remaining: number }>;
  const settings = getSettingsMap();
  let outstandingDebtsUsd = 0;
  for (const r of invAggRows) {
    outstandingDebtsUsd += convertToUsd(Number(r.remaining || 0), r.currency, settings).amountUsd;
  }

  // Monthly revenue & expenses series (last 6 months)
  const monthlySeries: Array<{ month: string; label: string; revenue: number; expenses: number }> = [];
  const now = new Date();
  const monthNamesAr = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const rev = (
      db.prepare('SELECT COALESCE(SUM(amount_usd), 0) as t FROM payments WHERE substr(payment_date, 1, 7) = ?').get(key) as { t: number }
    ).t;
    const exp = (
      db.prepare('SELECT COALESCE(SUM(amount_usd), 0) as t FROM expenses WHERE substr(expense_date, 1, 7) = ?').get(key) as { t: number }
    ).t;
    monthlySeries.push({
      month: key,
      label: monthNamesAr[d.getMonth()],
      revenue: Math.round(rev),
      expenses: Math.round(exp),
    });
  }

  const apptStatuses = db
    .prepare('SELECT status, COUNT(*) as count FROM appointments GROUP BY status')
    .all() as Array<{ status: string; count: number }>;

  const upcomingAppointments = db
    .prepare(
      `SELECT a.*, p.full_name as patient_name, p.patient_code, p.phone as patient_phone
       FROM appointments a JOIN patients p ON p.id = a.patient_id
       WHERE substr(a.start_datetime, 1, 10) >= ? AND a.status NOT IN ('Cancelled')
       ORDER BY a.start_datetime ASC LIMIT 8`,
    )
    .all(today);

  const recentOperations = db
    .prepare('SELECT * FROM cashbox_transactions ORDER BY tx_date DESC, created_at DESC LIMIT 8')
    .all();

  const lowStockItems = db
    .prepare('SELECT id, name, quantity, min_threshold, unit FROM inventory_items WHERE quantity <= min_threshold ORDER BY quantity ASC LIMIT 5')
    .all();

  const soonDate = new Date();
  soonDate.setDate(soonDate.getDate() + 30);
  const expiringItems = db
    .prepare("SELECT id, name, expiry_date, quantity FROM inventory_items WHERE expiry_date != '' AND expiry_date <= ? ORDER BY expiry_date ASC LIMIT 5")
    .all(soonDate.toISOString().slice(0, 10));

  const todayIso = new Date().toISOString().slice(0, 10);
  const overdueLabCount = (
    db
      .prepare("SELECT COUNT(*) as cnt FROM lab_orders WHERE status NOT IN ('fitted','cancelled') AND due_date != '' AND due_date < ?")
      .get(todayIso) as { cnt: number }
  ).cnt;
  const readyLabCount = (
    db
      .prepare("SELECT COUNT(*) as cnt FROM lab_orders WHERE status = 'received'")
      .get() as { cnt: number }
  ).cnt;
  const overdueInvoicesCount = (
    db
      .prepare("SELECT COUNT(*) as cnt FROM invoices WHERE status IN ('unpaid','partial')")
      .get() as { cnt: number }
  ).cnt;

  res.json({
    kpis: {
      totalPatients,
      todayAppointments,
      waitingPatients,
      completedTreatments,
      todayRevenueUsd: Number(todayRevenueUsd.toFixed(2)),
      monthlyRevenueUsd: Number(monthlyRevenueUsd.toFixed(2)),
      totalRevenueUsd: Number(totalRevenueUsd.toFixed(2)),
      totalExpensesUsd: Number(totalExpensesUsd.toFixed(2)),
      netProfitUsd: Number((totalRevenueUsd - totalExpensesUsd).toFixed(2)),
      outstandingDebtsUsd: Number(outstandingDebtsUsd.toFixed(2)),
      overdueLabCount,
      readyLabCount,
      overdueInvoicesCount,
    },
    monthlySeries,
    apptStatuses,
    upcomingAppointments,
    recentOperations,
    alerts: {
      lowStockItems,
      expiringItems,
      overdueLabCount,
      readyLabCount,
    },
  });
});

// ======================== PATIENTS ========================
app.get('/api/patients', (req, res) => {
  const q = String(req.query.q || '').trim();
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
  const offset = Math.max(0, Number(req.query.offset || 0));

  let where = '';
  const params: Array<string | number> = [];
  if (q) {
    where = 'WHERE p.full_name LIKE ? OR p.patient_code LIKE ? OR p.phone LIKE ?';
    const like = `%${q}%`;
    params.push(like, like, like);
  }

  const total = (db.prepare(`SELECT COUNT(*) as cnt FROM patients p ${where}`).get(...params) as { cnt: number }).cnt;
  const rows = db
    .prepare(
      `SELECT p.*,
              COALESCE((SELECT SUM(i.total - i.paid_amount) FROM invoices i WHERE i.patient_id = p.id AND i.status != 'cancelled' AND i.currency = 'USD'), 0) as balance_usd,
              (SELECT MAX(a.start_datetime) FROM appointments a WHERE a.patient_id = p.id) as last_visit,
              (SELECT allergies FROM medical_histories mh WHERE mh.patient_id = p.id) as allergies
       FROM patients p
       ${where}
       ORDER BY p.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);

  res.json({ total, patients: rows });
});

app.get('/api/patients/:id', (req, res) => {
  const id = req.params.id;
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(id);
  if (!patient) {
    res.status(404).json({ error: 'Patient not found' });
    return;
  }
  const medicalHistory = db.prepare('SELECT * FROM medical_histories WHERE patient_id = ?').get(id) || null;
  const appointments = db
    .prepare('SELECT * FROM appointments WHERE patient_id = ? ORDER BY start_datetime DESC')
    .all(id);
  const teeth = db.prepare('SELECT * FROM teeth WHERE patient_id = ? ORDER BY fdi_number ASC').all(id);
  const dentalConditions = db
    .prepare('SELECT * FROM dental_conditions WHERE patient_id = ? ORDER BY recorded_at DESC')
    .all(id);
  const treatments = db
    .prepare('SELECT * FROM treatments WHERE patient_id = ? ORDER BY treatment_date DESC')
    .all(id);
  const plansRaw = db
    .prepare('SELECT * FROM treatment_plans WHERE patient_id = ? ORDER BY created_at DESC')
    .all(id) as Array<Record<string, unknown>>;
  const plans = plansRaw.map((pl) => ({
    ...pl,
    sessions: db
      .prepare('SELECT * FROM treatment_sessions WHERE plan_id = ? ORDER BY session_order ASC')
      .all(pl.id as string),
  }));
  const invoices = db
    .prepare('SELECT * FROM invoices WHERE patient_id = ? ORDER BY issue_date DESC')
    .all(id);
  const payments = db
    .prepare('SELECT * FROM payments WHERE patient_id = ? ORDER BY payment_date DESC')
    .all(id);
  const attachments = db
    .prepare('SELECT * FROM attachments WHERE patient_id = ? ORDER BY taken_date DESC, created_at DESC')
    .all(id);
  const prescriptions = db
    .prepare('SELECT * FROM prescriptions WHERE patient_id = ? ORDER BY issue_date DESC')
    .all(id);
  const consents = db
    .prepare('SELECT * FROM consent_forms WHERE patient_id = ? ORDER BY issue_date DESC, created_at DESC')
    .all(id);
  const labOrders = db
    .prepare('SELECT * FROM lab_orders WHERE patient_id = ? ORDER BY sent_date DESC, created_at DESC')
    .all(id);

  const visitClassification = computeVisitClassification(id, new Date().toISOString().slice(0, 10));

  res.json({
    patient,
    medicalHistory,
    appointments,
    teeth,
    dentalConditions,
    treatments,
    plans,
    invoices,
    payments,
    attachments,
    prescriptions,
    consents,
    labOrders,
    visitClassification,
  });
});

app.get('/api/patients/:id/medical-summary', (req, res) => {
  const id = req.params.id;
  const patient = db.prepare('SELECT id FROM patients WHERE id = ?').get(id);
  if (!patient) {
    res.status(404).json({ error: 'Patient not found' });
    return;
  }
  const medicalHistory = db.prepare('SELECT * FROM medical_histories WHERE patient_id = ?').get(id) || null;
  res.json({ patientId: id, medicalHistory });
});

function parseYmdUtcMs(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function getNumericSetting(key: string, fallback: number): number {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  if (!row) return fallback;
  const n = Number(row.value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function computeVisitClassification(patientId: string, rawTargetDate: string, excludeApptId?: string) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawTargetDate) ? rawTargetDate : todayStr;
  const thresholdDays = Math.max(1, Math.round(getNumericSetting('visit_threshold_days', 20)));
  const consultationPriceUsd = getNumericSetting('consultation_price_usd', 15);
  const followupPriceUsd = getNumericSetting('followup_price_usd', 0);

  const apptRow = excludeApptId
    ? (db
        .prepare(
          `SELECT MAX(substr(start_datetime, 1, 10)) as last_date
           FROM appointments
           WHERE patient_id = ? AND id != ? AND status NOT IN ('Cancelled', 'No Show') AND substr(start_datetime, 1, 10) <= ?`,
        )
        .get(patientId, excludeApptId, targetDate) as { last_date: string | null })
    : (db
        .prepare(
          `SELECT MAX(substr(start_datetime, 1, 10)) as last_date
           FROM appointments
           WHERE patient_id = ? AND status NOT IN ('Cancelled', 'No Show') AND substr(start_datetime, 1, 10) <= ?`,
        )
        .get(patientId, targetDate) as { last_date: string | null });

  const txRow = db
    .prepare(
      `SELECT MAX(substr(treatment_date, 1, 10)) as last_date
       FROM treatments
       WHERE patient_id = ? AND status != 'cancelled' AND substr(treatment_date, 1, 10) <= ?`,
    )
    .get(patientId, targetDate) as { last_date: string | null };

  const candidates = [apptRow?.last_date, txRow?.last_date].filter(Boolean) as string[];
  candidates.sort();
  const lastVisitDate = candidates.length > 0 ? candidates[candidates.length - 1] : null;

  let daysSinceLastVisit: number | null = null;
  if (lastVisitDate) {
    const tMs = parseYmdUtcMs(targetDate);
    const lMs = parseYmdUtcMs(lastVisitDate);
    if (tMs !== null && lMs !== null) {
      daysSinceLastVisit = Math.max(0, Math.floor((tMs - lMs) / 86_400_000));
    }
  }

  const isFirstVisit = lastVisitDate === null || daysSinceLastVisit === null;
  const isConsultation = isFirstVisit || daysSinceLastVisit! > thresholdDays;

  return {
    patientId,
    targetDate,
    lastVisitDate,
    daysSinceLastVisit,
    thresholdDays,
    visitType: isConsultation ? 'consultation' : 'followup',
    labelAr: isConsultation ? 'معاينة' : 'مراجعة',
    labelEn: isConsultation ? 'Consultation' : 'Follow-up',
    suggestedPriceUsd: isConsultation ? consultationPriceUsd : followupPriceUsd,
    consultationPriceUsd,
    followupPriceUsd,
    isFirstVisit,
  };
}

app.get('/api/patients/:id/visit-classification', (req, res) => {
  const patient = db.prepare('SELECT id FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) {
    res.status(404).json({ error: 'Patient not found' });
    return;
  }
  const targetDate = String(req.query.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const excludeApptId = req.query.excludeApptId ? String(req.query.excludeApptId) : undefined;
  res.json(computeVisitClassification(req.params.id, targetDate, excludeApptId));
});

app.post('/api/patients', (req: AuthedRequest, res) => {
  const schema = z.object({
    fullName: z.string().trim().min(2),
    gender: z.enum(['female', 'male']),
    birthDate: z.string().min(4),
    phone: z.string().trim().min(5),
    address: z.string().optional().default(''),
    notes: z.string().optional().default(''),
    allergies: z.string().optional().default(''),
    medications: z.string().optional().default(''),
    chronicDiseases: z.string().optional().default(''),
    bloodGroup: z.string().optional().default(''),
    medicalNotes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid patient details', details: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const id = generateId('pat');
  const code = nextSequentialCode('patients', 'patient_code', 'P-', 6);
  const now = new Date().toISOString();

  runTransaction(() => {
    db.prepare(
      `INSERT INTO patients (id, patient_code, full_name, gender, birth_date, phone, address, avatar_url, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`,
    ).run(id, code, d.fullName, d.gender, d.birthDate, d.phone, d.address, d.notes, now, now);

    db.prepare(
      `INSERT INTO medical_histories (patient_id, allergies, medications, chronic_diseases, blood_group, smoking, pregnant, medical_notes, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)`,
    ).run(id, d.allergies, d.medications, d.chronicDiseases, d.bloodGroup, d.medicalNotes, now);

    logAudit(req.user!.id, req.user!.fullNameAr, 'PATIENT_CREATED', 'Patient', id, `إضافة ملف المريض ${d.fullName} (${code})`);
  });

  res.status(201).json({ id, patient_code: code });
});

app.put('/api/patients/:id', (req: AuthedRequest, res) => {
  const schema = z.object({
    fullName: z.string().trim().min(2),
    gender: z.enum(['female', 'male']),
    birthDate: z.string().min(4),
    phone: z.string().trim().min(5),
    address: z.string().optional().default(''),
    notes: z.string().optional().default(''),
    avatarUrl: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid patient update payload' });
    return;
  }
  const existing = db.prepare('SELECT id, avatar_url FROM patients WHERE id = ?').get(req.params.id) as
    | { id: string; avatar_url: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Patient not found' });
    return;
  }
  const d = parsed.data;
  const avatar = d.avatarUrl !== undefined && (d.avatarUrl === '' || sanitizeImageOrPdfDataUrl(d.avatarUrl))
    ? d.avatarUrl
    : existing.avatar_url;

  db.prepare(
    `UPDATE patients SET full_name = ?, gender = ?, birth_date = ?, phone = ?, address = ?, notes = ?, avatar_url = ?, updated_at = ?
     WHERE id = ?`,
  ).run(d.fullName, d.gender, d.birthDate, d.phone, d.address, d.notes, avatar, new Date().toISOString(), req.params.id);

  logAudit(req.user!.id, req.user!.fullNameAr, 'PATIENT_UPDATED', 'Patient', req.params.id, `تعديل بيانات المريض ${d.fullName}`);
  res.json({ ok: true });
});

app.put('/api/patients/:id/medical-history', (req: AuthedRequest, res) => {
  const schema = z.object({
    allergies: z.string().default(''),
    medications: z.string().default(''),
    chronicDiseases: z.string().default(''),
    bloodGroup: z.string().default(''),
    smoking: z.boolean().default(false),
    pregnant: z.boolean().default(false),
    medicalNotes: z.string().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid medical history payload' });
    return;
  }
  const d = parsed.data;
  db.prepare(
    `INSERT OR REPLACE INTO medical_histories (patient_id, allergies, medications, chronic_diseases, blood_group, smoking, pregnant, medical_notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(req.params.id, d.allergies, d.medications, d.chronicDiseases, d.bloodGroup, d.smoking ? 1 : 0, d.pregnant ? 1 : 0, d.medicalNotes, new Date().toISOString());

  logAudit(req.user!.id, req.user!.fullNameAr, 'MEDICAL_HISTORY_UPDATED', 'Patient', req.params.id, 'تحديث التاريخ الطبي والحساسيات');
  res.json({ ok: true });
});

app.delete('/api/patients/:id', requireRole(['Admin', 'Doctor']), (req: AuthedRequest, res) => {
  const existing = db.prepare('SELECT full_name FROM patients WHERE id = ?').get(req.params.id) as { full_name: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Patient not found' });
    return;
  }
  db.prepare('DELETE FROM patients WHERE id = ?').run(req.params.id);
  logAudit(req.user!.id, req.user!.fullNameAr, 'PATIENT_DELETED', 'Patient', req.params.id, `حذف ملف المريض ${existing.full_name}`);
  res.json({ ok: true });
});

// ======================== ODONTOGRAM ========================
app.get('/api/patients/:id/odontogram', (req, res) => {
  const patientId = req.params.id;
  const teeth = db.prepare('SELECT * FROM teeth WHERE patient_id = ? ORDER BY fdi_number ASC').all(patientId);
  const conditions = db
    .prepare('SELECT * FROM dental_conditions WHERE patient_id = ? ORDER BY recorded_at DESC')
    .all(patientId);
  const treatments = db
    .prepare('SELECT * FROM treatments WHERE patient_id = ? ORDER BY treatment_date DESC, created_at DESC')
    .all(patientId);
  const planRows = db
    .prepare('SELECT * FROM treatment_plans WHERE patient_id = ? ORDER BY created_at DESC')
    .all(patientId) as Array<Record<string, unknown>>;
  const plans = planRows.map((pl) => ({
    ...pl,
    sessions: db
      .prepare('SELECT * FROM treatment_sessions WHERE plan_id = ? ORDER BY session_order ASC')
      .all(pl.id as string),
  }));
  const invoices = db
    .prepare("SELECT * FROM invoices WHERE patient_id = ? AND status != 'cancelled' ORDER BY issue_date DESC, created_at DESC")
    .all(patientId);
  const attachments = db
    .prepare('SELECT * FROM attachments WHERE patient_id = ? ORDER BY taken_date DESC, created_at DESC')
    .all(patientId);
  res.json({ teeth, conditions, treatments, plans, invoices, attachments });
});

app.post('/api/patients/:id/odontogram/add-to-plan', (req: AuthedRequest, res) => {
  const schema = z.object({
    planId: z.string().optional().nullable(),
    planTitle: z.string().trim().max(160).optional().default(''),
    fdiNumber: z.number().int().min(11).max(85),
    procedureName: z.string().trim().min(1).max(200),
    cost: z.number().min(0),
    scheduledDate: z.string().optional().default(''),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid plan item payload' });
    return;
  }
  const d = parsed.data;
  const patientId = req.params.id;
  const now = new Date().toISOString();
  let targetPlanId = d.planId || '';

  runTransaction(() => {
    if (!targetPlanId) {
      targetPlanId = generateId('plan');
      db.prepare(
        `INSERT INTO treatment_plans (id, patient_id, doctor_id, doctor_name, title, diagnosis, target_teeth, currency, total_cost, paid_amount, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'USD', ?, 0, 'active', ?, ?)`,
      ).run(
        targetPlanId,
        patientId,
        req.user!.id,
        req.user!.fullNameAr,
        d.planTitle || `خطة علاج — السن ${d.fdiNumber}`,
        d.procedureName,
        String(d.fdiNumber),
        d.cost,
        now,
        now,
      );
      db.prepare(
        `INSERT INTO treatment_sessions (id, plan_id, session_order, procedure_name, fdi_number, cost, scheduled_date, completed_date, status, notes)
         VALUES (?, ?, 1, ?, ?, ?, ?, '', 'pending', ?)`,
      ).run(generateId('ses'), targetPlanId, d.procedureName, d.fdiNumber, d.cost, d.scheduledDate, d.notes);
    } else {
      const existingPlan = db
        .prepare('SELECT id, target_teeth FROM treatment_plans WHERE id = ? AND patient_id = ?')
        .get(targetPlanId, patientId) as { id: string; target_teeth: string } | undefined;
      if (!existingPlan) {
        throw new Error('Selected treatment plan not found');
      }
      const orderRow = db
        .prepare('SELECT COALESCE(MAX(session_order), 0) as maxOrd FROM treatment_sessions WHERE plan_id = ?')
        .get(targetPlanId) as { maxOrd: number };
      db.prepare(
        `INSERT INTO treatment_sessions (id, plan_id, session_order, procedure_name, fdi_number, cost, scheduled_date, completed_date, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, '', 'pending', ?)`,
      ).run(generateId('ses'), targetPlanId, orderRow.maxOrd + 1, d.procedureName, d.fdiNumber, d.cost, d.scheduledDate, d.notes);

      const teethSet = new Set(
        (existingPlan.target_teeth || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      );
      teethSet.add(String(d.fdiNumber));
      const sumRow = db
        .prepare('SELECT COALESCE(SUM(cost), 0) as total FROM treatment_sessions WHERE plan_id = ?')
        .get(targetPlanId) as { total: number };
      db.prepare('UPDATE treatment_plans SET total_cost = ?, target_teeth = ?, updated_at = ? WHERE id = ?').run(
        sumRow.total,
        Array.from(teethSet).join(', '),
        now,
        targetPlanId,
      );
    }
    logAudit(req.user!.id, req.user!.fullNameAr, 'ODONTOGRAM_PLAN_ITEM', 'TreatmentPlan', targetPlanId, `إضافة إجراء للسن FDI ${d.fdiNumber}: ${d.procedureName}`);
  });

  res.status(201).json({ ok: true, planId: targetPlanId });
});

app.post('/api/patients/:id/odontogram/add-to-invoice', (req: AuthedRequest, res) => {
  const schema = z.object({
    invoiceId: z.string().optional().nullable(),
    docType: z.enum(['invoice', 'estimate']).optional().default('invoice'),
    fdiNumber: z.number().int().min(11).max(85),
    description: z.string().trim().min(1).max(200),
    unitPrice: z.number().min(0),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid invoice item payload' });
    return;
  }
  const d = parsed.data;
  const patientId = req.params.id;
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  let targetInvoiceId = d.invoiceId || '';
  let invoiceNumber = '';

  runTransaction(() => {
    if (!targetInvoiceId) {
      targetInvoiceId = generateId('inv');
      invoiceNumber = nextSequentialCode('invoices', 'invoice_number', d.docType === 'estimate' ? 'EST-' : 'INV-', 4);
      const items = [{ description: d.description, fdi: d.fdiNumber, qty: 1, unitPrice: d.unitPrice }];
      db.prepare(
        `INSERT INTO invoices (id, invoice_number, patient_id, doc_type, issue_date, due_date, currency, exchange_rate, items_json, subtotal, discount, total, paid_amount, status, notes, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'USD', 1, ?, ?, 0, ?, 0, 'unpaid', ?, ?, ?)`,
      ).run(targetInvoiceId, invoiceNumber, patientId, d.docType, today, today, JSON.stringify(items), d.unitPrice, d.unitPrice, d.notes, req.user!.fullNameAr, now);
    } else {
      const inv = db
        .prepare('SELECT id, invoice_number, items_json, discount, paid_amount FROM invoices WHERE id = ? AND patient_id = ?')
        .get(targetInvoiceId, patientId) as
        | { id: string; invoice_number: string; items_json: string; discount: number; paid_amount: number }
        | undefined;
      if (!inv) {
        throw new Error('Selected invoice not found');
      }
      invoiceNumber = inv.invoice_number;
      const items = JSON.parse(inv.items_json || '[]') as Array<{ description: string; fdi?: number | null; qty: number; unitPrice: number }>;
      items.push({ description: d.description, fdi: d.fdiNumber, qty: 1, unitPrice: d.unitPrice });
      const subtotal = items.reduce((sum, it) => sum + Number(it.qty || 1) * Number(it.unitPrice || 0), 0);
      const total = Math.max(0, subtotal - Number(inv.discount || 0));
      const status = inv.paid_amount >= total && total > 0 ? 'paid' : inv.paid_amount > 0 ? 'partial' : 'unpaid';
      db.prepare('UPDATE invoices SET items_json = ?, subtotal = ?, total = ?, status = ? WHERE id = ?').run(
        JSON.stringify(items),
        subtotal,
        total,
        status,
        targetInvoiceId,
      );
    }
    logAudit(req.user!.id, req.user!.fullNameAr, 'ODONTOGRAM_INVOICE_ITEM', 'Invoice', targetInvoiceId, `إضافة بند للسن FDI ${d.fdiNumber} إلى ${invoiceNumber}`);
  });

  res.status(201).json({ ok: true, invoiceId: targetInvoiceId, invoiceNumber });
});

app.post('/api/patients/:id/odontogram/conditions', (req: AuthedRequest, res) => {
  const schema = z.object({
    fdiNumber: z.number().int().min(11).max(85),
    dentition: z.enum(['permanent', 'deciduous']).default('permanent'),
    surface: z.enum(['whole', 'O', 'M', 'D', 'B', 'L']).default('whole'),
    conditionType: z.enum(['healthy', 'caries', 'filling', 'crown', 'bridge', 'implant', 'root_canal', 'extraction', 'missing', 'periodontal']),
    procedureLabel: z.string().optional().default(''),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid odontogram entry' });
    return;
  }
  const d = parsed.data;
  const patientId = req.params.id;
  const now = new Date().toISOString();

  const existing = db
    .prepare('SELECT id, surfaces_json FROM teeth WHERE patient_id = ? AND fdi_number = ?')
    .get(patientId, d.fdiNumber) as { id: string; surfaces_json: string } | undefined;

  let surfaces: Record<string, string> = existing ? JSON.parse(existing.surfaces_json) : {};
  if (d.conditionType === 'healthy' && d.surface === 'whole') {
    surfaces = {};
  } else if (d.conditionType === 'healthy') {
    delete surfaces[d.surface];
  } else if (d.surface === 'whole') {
    if (d.conditionType === 'crown' || d.conditionType === 'bridge') {
      surfaces = { O: d.conditionType, M: d.conditionType, D: d.conditionType, B: d.conditionType, L: d.conditionType };
    } else if (d.conditionType === 'missing' || d.conditionType === 'extraction') {
      surfaces = {};
    } else {
      surfaces = { ...surfaces, O: d.conditionType };
    }
  } else {
    surfaces[d.surface] = d.conditionType;
  }

  const condId = generateId('cond');
  runTransaction(() => {
    if (existing) {
      db.prepare('UPDATE teeth SET status = ?, surfaces_json = ?, notes = ?, updated_at = ? WHERE id = ?').run(
        d.conditionType,
        JSON.stringify(surfaces),
        d.notes,
        now,
        existing.id,
      );
    } else {
      db.prepare(
        `INSERT INTO teeth (id, patient_id, fdi_number, dentition, status, surfaces_json, notes, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(generateId('th'), patientId, d.fdiNumber, d.dentition, d.conditionType, JSON.stringify(surfaces), d.notes, now);
    }

    db.prepare(
      `INSERT INTO dental_conditions (id, patient_id, fdi_number, surface, condition_type, procedure_label, doctor_id, doctor_name, notes, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(condId, patientId, d.fdiNumber, d.surface, d.conditionType, d.procedureLabel || d.conditionType, req.user!.id, req.user!.fullNameAr, d.notes, now);

    logAudit(req.user!.id, req.user!.fullNameAr, 'ODONTOGRAM_UPDATED', 'Tooth', String(d.fdiNumber), `تسجيل حالة ${d.conditionType} للسن FDI ${d.fdiNumber} (${d.surface})`);
  });

  res.status(201).json({ id: condId, surfaces });
});

app.delete('/api/odontogram/conditions/:condId', (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM dental_conditions WHERE id = ?').run(req.params.condId);
  logAudit(req.user!.id, req.user!.fullNameAr, 'ODONTOGRAM_ENTRY_DELETED', 'DentalCondition', req.params.condId, 'حذف قيد من سجل المخطط السني');
  res.json({ ok: true });
});

// ======================== APPOINTMENTS ========================
app.get('/api/appointments', (req, res) => {
  const from = String(req.query.from || '').trim();
  const to = String(req.query.to || '').trim();
  const status = String(req.query.status || '').trim();
  const q = String(req.query.q || '').trim();
  const limit = Math.min(500, Math.max(10, Number(req.query.limit || 250)));
  const offset = Math.max(0, Number(req.query.offset || 0));
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (from) {
    clauses.push('substr(a.start_datetime, 1, 10) >= ?');
    params.push(from);
  }
  if (to) {
    clauses.push('substr(a.start_datetime, 1, 10) <= ?');
    params.push(to);
  }
  if (status && status !== 'all') {
    clauses.push('a.status = ?');
    params.push(status);
  }
  if (q) {
    clauses.push('(p.full_name LIKE ? OR p.patient_code LIKE ? OR p.phone LIKE ? OR a.treatment_type LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const total = (
    db
      .prepare(`SELECT COUNT(*) as cnt FROM appointments a JOIN patients p ON p.id = a.patient_id ${where}`)
      .get(...params) as { cnt: number }
  ).cnt;
  const rows = db
    .prepare(
      `SELECT a.*, p.full_name as patient_name, p.patient_code, p.phone as patient_phone
       FROM appointments a JOIN patients p ON p.id = a.patient_id
       ${where}
       ORDER BY a.start_datetime ASC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);
  res.json({ appointments: rows, total });
});

app.post('/api/appointments', (req: AuthedRequest, res) => {
  const schema = z.object({
    patientId: z.string().min(1),
    treatmentType: z.string().trim().min(1),
    startDatetime: z.string().min(10),
    durationMin: z.number().int().min(10).max(300).default(30),
    status: z.enum(['Scheduled', 'Confirmed', 'Arrived', 'In Treatment', 'Completed', 'Cancelled', 'No Show']).default('Scheduled'),
    room: z.string().optional().default('غرفة 1'),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid appointment payload' });
    return;
  }
  const d = parsed.data;
  const id = generateId('apt');
  db.prepare(
    `INSERT INTO appointments (id, patient_id, doctor_id, doctor_name, treatment_type, start_datetime, duration_min, status, room, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, d.patientId, req.user!.id, req.user!.fullNameAr, d.treatmentType, d.startDatetime, d.durationMin, d.status, d.room, d.notes, new Date().toISOString());

  logAudit(req.user!.id, req.user!.fullNameAr, 'APPOINTMENT_CREATED', 'Appointment', id, `حجز موعد: ${d.treatmentType}`);
  res.status(201).json({ id });
});

app.post('/api/appointments/batch', (req: AuthedRequest, res) => {
  const slotSchema = z.object({
    startDatetime: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/, 'Invalid datetime format'),
    durationMin: z.number().int().min(10).max(240).default(30),
    treatmentType: z.string().trim().min(1).max(200).optional(),
    room: z.string().trim().max(80).optional(),
    status: z.enum(['Scheduled', 'Confirmed', 'Arrived', 'In Treatment', 'Completed', 'Cancelled', 'No Show']).optional(),
    notes: z.string().max(1000).optional(),
  });
  const schema = z.object({
    patientId: z.string().min(1),
    treatmentType: z.string().trim().min(1).max(200),
    room: z.string().trim().max(80).optional().default('غرفة 1'),
    status: z.enum(['Scheduled', 'Confirmed', 'Arrived', 'In Treatment', 'Completed', 'Cancelled', 'No Show']).default('Scheduled'),
    notes: z.string().max(1000).optional().default(''),
    slots: z.array(slotSchema).min(1).max(20),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid batch appointment payload' });
    return;
  }
  const d = parsed.data;
  const patient = db.prepare('SELECT id, full_name FROM patients WHERE id = ?').get(d.patientId) as
    | { id: string; full_name: string }
    | undefined;
  if (!patient) {
    res.status(404).json({ error: 'Selected patient not found' });
    return;
  }

  const now = new Date().toISOString();
  const ids: string[] = [];
  const insertStmt = db.prepare(
    `INSERT INTO appointments (id, patient_id, doctor_id, doctor_name, treatment_type, start_datetime, duration_min, status, room, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  runTransaction(() => {
    for (const slot of d.slots) {
      const id = generateId('apt');
      const normalizedDt = slot.startDatetime.length === 16 ? `${slot.startDatetime}:00` : slot.startDatetime;
      insertStmt.run(
        id,
        d.patientId,
        req.user!.id,
        req.user!.fullNameAr,
        slot.treatmentType || d.treatmentType,
        normalizedDt,
        slot.durationMin,
        slot.status || d.status,
        slot.room || d.room,
        slot.notes ?? d.notes,
        now,
      );
      ids.push(id);
    }
    logAudit(
      req.user!.id,
      req.user!.fullNameAr,
      'APPOINTMENT_BATCH_CREATED',
      'Appointment',
      ids[0] || '',
      `حجز ${ids.length} موعد للمريض ${patient.full_name}`,
    );
  });

  res.status(201).json({ ok: true, ids, count: ids.length });
});

app.put('/api/appointments/:id', (req: AuthedRequest, res) => {
  const schema = z.object({
    patientId: z.string().min(1).optional(),
    treatmentType: z.string().trim().min(1).optional(),
    startDatetime: z.string().min(10).optional(),
    durationMin: z.number().int().min(10).max(300).optional(),
    status: z.enum(['Scheduled', 'Confirmed', 'Arrived', 'In Treatment', 'Completed', 'Cancelled', 'No Show']).optional(),
    room: z.string().optional(),
    notes: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid appointment update' });
    return;
  }
  const cur = db.prepare('SELECT * FROM appointments WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!cur) {
    res.status(404).json({ error: 'Appointment not found' });
    return;
  }
  const d = parsed.data;
  db.prepare(
    `UPDATE appointments SET patient_id = ?, treatment_type = ?, start_datetime = ?, duration_min = ?, status = ?, room = ?, notes = ? WHERE id = ?`,
  ).run(
    d.patientId ?? (cur.patient_id as string),
    d.treatmentType ?? (cur.treatment_type as string),
    d.startDatetime ?? (cur.start_datetime as string),
    d.durationMin ?? (cur.duration_min as number),
    d.status ?? (cur.status as string),
    d.room ?? (cur.room as string),
    d.notes ?? (cur.notes as string),
    req.params.id,
  );
  logAudit(req.user!.id, req.user!.fullNameAr, 'APPOINTMENT_UPDATED', 'Appointment', req.params.id, `تحديث حالة/بيانات الموعد إلى ${d.status ?? cur.status}`);
  res.json({ ok: true });
});

app.delete('/api/appointments/:id', (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM appointments WHERE id = ?').run(req.params.id);
  logAudit(req.user!.id, req.user!.fullNameAr, 'APPOINTMENT_DELETED', 'Appointment', req.params.id, 'حذف موعد');
  res.json({ ok: true });
});

// ======================== CATALOG & TREATMENTS ========================
app.get('/api/treatments/catalog', (_req, res) => {
  const catalog = db.prepare('SELECT * FROM treatment_catalog ORDER BY category, name_ar').all();
  res.json({ catalog });
});

app.post('/api/treatments/catalog', (req: AuthedRequest, res) => {
  const schema = z.object({
    category: z.string().min(1),
    nameAr: z.string().min(1),
    nameEn: z.string().min(1),
    defaultPriceUsd: z.number().min(0),
    durationMin: z.number().int().min(5).max(300),
    description: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid catalog item' });
    return;
  }
  const d = parsed.data;
  const id = generateId('cat');
  const code = nextSequentialCode('treatment_catalog', 'code', 'TR-', 3);
  db.prepare(
    `INSERT INTO treatment_catalog (id, code, category, name_ar, name_en, default_price_usd, duration_min, description, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
  ).run(id, code, d.category, d.nameAr, d.nameEn, d.defaultPriceUsd, d.durationMin, d.description);
  res.status(201).json({ id, code });
});

app.put('/api/treatments/catalog/:id', (req, res) => {
  const schema = z.object({
    nameAr: z.string().min(1),
    nameEn: z.string().min(1),
    category: z.string().min(1),
    defaultPriceUsd: z.number().min(0),
    durationMin: z.number().int().min(5).max(300),
    description: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid catalog update' });
    return;
  }
  const d = parsed.data;
  db.prepare(
    `UPDATE treatment_catalog SET name_ar = ?, name_en = ?, category = ?, default_price_usd = ?, duration_min = ?, description = ? WHERE id = ?`,
  ).run(d.nameAr, d.nameEn, d.category, d.defaultPriceUsd, d.durationMin, d.description, req.params.id);
  res.json({ ok: true });
});

app.delete('/api/treatments/catalog/:id', (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM treatment_catalog WHERE id = ?').run(req.params.id);
  logAudit(req.user!.id, req.user!.fullNameAr, 'CATALOG_DELETED', 'TreatmentCatalog', req.params.id, 'حذف خدمة من قائمة الأسعار');
  res.json({ ok: true });
});

app.get('/api/treatments', (req, res) => {
  const patientId = String(req.query.patientId || '').trim();
  const q = String(req.query.q || '').trim();
  const limit = Math.min(200, Math.max(10, Number(req.query.limit || 50)));
  const offset = Math.max(0, Number(req.query.offset || 0));
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (patientId) {
    clauses.push('t.patient_id = ?');
    params.push(patientId);
  }
  if (q) {
    clauses.push('(p.full_name LIKE ? OR p.patient_code LIKE ? OR t.procedure_name LIKE ? OR t.category LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const total = (
    db
      .prepare(`SELECT COUNT(*) as cnt FROM treatments t JOIN patients p ON p.id = t.patient_id ${where}`)
      .get(...params) as { cnt: number }
  ).cnt;
  const rows = db
    .prepare(
      `SELECT t.*, p.full_name as patient_name, p.patient_code
       FROM treatments t JOIN patients p ON p.id = t.patient_id
       ${where}
       ORDER BY t.treatment_date DESC, t.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);
  res.json({ treatments: rows, total });
});

app.post('/api/treatments', (req: AuthedRequest, res) => {
  const schema = z.object({
    patientId: z.string().min(1),
    catalogId: z.string().optional().nullable(),
    procedureName: z.string().min(1),
    category: z.string().default('general'),
    fdiNumber: z.number().int().min(11).max(85).optional().nullable(),
    price: z.number().min(0),
    currency: z.enum(['USD', 'EUR', 'SYP']).default('USD'),
    durationMin: z.number().int().min(5).max(300).default(30),
    status: z.enum(['planned', 'in_progress', 'completed', 'cancelled']).default('completed'),
    treatmentDate: z.string().min(4),
    notes: z.string().optional().default(''),
    createInvoice: z.boolean().optional().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid treatment entry' });
    return;
  }
  const d = parsed.data;
  const { rate } = convertToUsd(d.price, d.currency);
  const id = generateId('tr');
  const now = new Date().toISOString();
  let createdInvoiceId: string | null = null;

  runTransaction(() => {
    db.prepare(
      `INSERT INTO treatments (id, patient_id, doctor_id, doctor_name, catalog_id, procedure_name, category, fdi_number, price, currency, exchange_rate, duration_min, status, treatment_date, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, d.patientId, req.user!.id, req.user!.fullNameAr, d.catalogId || null, d.procedureName, d.category, d.fdiNumber || null, d.price, d.currency, rate, d.durationMin, d.status, d.treatmentDate, d.notes, now);

    if (d.createInvoice && d.price > 0) {
      createdInvoiceId = generateId('inv');
      const invNum = nextSequentialCode('invoices', 'invoice_number', '2026-', 4);
      db.prepare(
        `INSERT INTO invoices (id, invoice_number, patient_id, doc_type, issue_date, due_date, currency, exchange_rate, items_json, subtotal, discount, total, paid_amount, status, notes, created_by, created_at)
         VALUES (?, ?, ?, 'invoice', ?, ?, ?, ?, ?, ?, 0, ?, 0, 'unpaid', ?, ?, ?)`,
      ).run(
        createdInvoiceId,
        invNum,
        d.patientId,
        d.treatmentDate,
        d.treatmentDate,
        d.currency,
        rate,
        JSON.stringify([{ description: d.procedureName, fdi: d.fdiNumber || null, qty: 1, unitPrice: d.price }]),
        d.price,
        d.price,
        d.notes,
        req.user!.fullNameAr,
        now,
      );
    }

    logAudit(req.user!.id, req.user!.fullNameAr, 'TREATMENT_CREATED', 'Treatment', id, `تسجيل علاج: ${d.procedureName}`);
  });

  res.status(201).json({ id, invoiceId: createdInvoiceId });
});

app.delete('/api/treatments/:id', (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM treatments WHERE id = ?').run(req.params.id);
  logAudit(req.user!.id, req.user!.fullNameAr, 'TREATMENT_DELETED', 'Treatment', req.params.id, 'حذف سجل علاج');
  res.json({ ok: true });
});

// ======================== TREATMENT PLANS ========================
app.get('/api/plans', (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || 'all').trim();
  const limit = Math.min(100, Math.max(6, Number(req.query.limit || 20)));
  const offset = Math.max(0, Number(req.query.offset || 0));
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (['draft', 'active', 'completed', 'cancelled'].includes(status)) {
    clauses.push('tp.status = ?');
    params.push(status);
  }
  if (q) {
    clauses.push('(p.full_name LIKE ? OR p.patient_code LIKE ? OR tp.title LIKE ? OR tp.diagnosis LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const total = (
    db
      .prepare(`SELECT COUNT(*) as cnt FROM treatment_plans tp JOIN patients p ON p.id = tp.patient_id ${where}`)
      .get(...params) as { cnt: number }
  ).cnt;
  const rows = db
    .prepare(
      `SELECT tp.*, p.full_name as patient_name, p.patient_code, p.phone as patient_phone
       FROM treatment_plans tp JOIN patients p ON p.id = tp.patient_id
       ${where}
       ORDER BY tp.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Array<Record<string, unknown>>;
  const plans = rows.map((pl) => ({
    ...pl,
    sessions: db
      .prepare('SELECT * FROM treatment_sessions WHERE plan_id = ? ORDER BY session_order ASC')
      .all(pl.id as string),
    installments: db
      .prepare('SELECT * FROM plan_installments WHERE plan_id = ? ORDER BY installment_order ASC, due_date ASC')
      .all(pl.id as string),
  }));
  res.json({ plans, total });
});

app.post('/api/plans', (req: AuthedRequest, res) => {
  const schema = z.object({
    patientId: z.string().min(1),
    title: z.string().min(2),
    diagnosis: z.string().optional().default(''),
    targetTeeth: z.string().optional().default(''),
    currency: z.enum(['USD', 'EUR', 'SYP']).default('USD'),
    paidAmount: z.number().min(0).default(0),
    sessions: z
      .array(
        z.object({
          procedureName: z.string().min(1),
          fdiNumber: z.number().int().min(11).max(85).optional().nullable(),
          cost: z.number().min(0),
          scheduledDate: z.string().optional().default(''),
          notes: z.string().optional().default(''),
        }),
      )
      .min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid treatment plan payload' });
    return;
  }
  const d = parsed.data;
  const planId = generateId('plan');
  const now = new Date().toISOString();
  const totalCost = d.sessions.reduce((acc, s) => acc + s.cost, 0);

  runTransaction(() => {
    db.prepare(
      `INSERT INTO treatment_plans (id, patient_id, doctor_id, doctor_name, title, diagnosis, target_teeth, currency, total_cost, paid_amount, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
    ).run(planId, d.patientId, req.user!.id, req.user!.fullNameAr, d.title, d.diagnosis, d.targetTeeth, d.currency, totalCost, d.paidAmount, now, now);

    const ins = db.prepare(
      `INSERT INTO treatment_sessions (id, plan_id, session_order, procedure_name, fdi_number, cost, scheduled_date, completed_date, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, '', 'pending', ?)`,
    );
    d.sessions.forEach((s, idx) => {
      ins.run(generateId('ses'), planId, idx + 1, s.procedureName, s.fdiNumber || null, s.cost, s.scheduledDate, s.notes);
    });
    logAudit(req.user!.id, req.user!.fullNameAr, 'PLAN_CREATED', 'TreatmentPlan', planId, `إنشاء خطة علاجية: ${d.title}`);
  });

  res.status(201).json({ id: planId });
});

app.put('/api/plans/sessions/:sessionId', (req: AuthedRequest, res) => {
  const schema = z.object({
    status: z.enum(['pending', 'scheduled', 'completed', 'cancelled']),
    scheduledDate: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid session update' });
    return;
  }
  const ses = db.prepare('SELECT * FROM treatment_sessions WHERE id = ?').get(req.params.sessionId) as
    | { id: string; plan_id: string; scheduled_date: string }
    | undefined;
  if (!ses) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  const completedDate = parsed.data.status === 'completed' ? new Date().toISOString().slice(0, 10) : '';
  db.prepare('UPDATE treatment_sessions SET status = ?, scheduled_date = ?, completed_date = ? WHERE id = ?').run(
    parsed.data.status,
    parsed.data.scheduledDate ?? ses.scheduled_date,
    completedDate,
    ses.id,
  );
  // Check if all sessions completed
  const remaining = (
    db.prepare("SELECT COUNT(*) as cnt FROM treatment_sessions WHERE plan_id = ? AND status NOT IN ('completed','cancelled')").get(ses.plan_id) as { cnt: number }
  ).cnt;
  db.prepare('UPDATE treatment_plans SET status = ?, updated_at = ? WHERE id = ?').run(
    remaining === 0 ? 'completed' : 'active',
    new Date().toISOString(),
    ses.plan_id,
  );
  res.json({ ok: true });
});

app.put('/api/plans/:id/payment', (req: AuthedRequest, res) => {
  const schema = z.object({ paidAmount: z.number().min(0) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment amount' });
    return;
  }
  db.prepare('UPDATE treatment_plans SET paid_amount = ?, updated_at = ? WHERE id = ?').run(
    parsed.data.paidAmount,
    new Date().toISOString(),
    req.params.id,
  );
  res.json({ ok: true });
});

app.post('/api/plans/:id/installments', (req: AuthedRequest, res) => {
  const plan = db
    .prepare('SELECT * FROM treatment_plans WHERE id = ?')
    .get(req.params.id) as
    | { id: string; patient_id: string; total_cost: number; paid_amount: number; currency: string; title: string }
    | undefined;
  if (!plan) {
    res.status(404).json({ error: 'Treatment plan not found' });
    return;
  }
  const schema = z.object({
    count: z.number().int().min(1).max(36),
    startDate: z.string().min(8),
    intervalDays: z.number().int().min(7).max(90).optional().default(30),
    replacePending: z.boolean().optional().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid installment schedule parameters' });
    return;
  }
  const d = parsed.data;
  const remaining = Math.max(0, Number((plan.total_cost - plan.paid_amount).toFixed(2)));
  if (remaining <= 0) {
    res.status(400).json({ error: 'No remaining balance to schedule.' });
    return;
  }
  const now = new Date().toISOString();
  runTransaction(() => {
    if (d.replacePending) {
      db.prepare("DELETE FROM plan_installments WHERE plan_id = ? AND status = 'pending'").run(plan.id);
    }
    const existingCount = (
      db.prepare('SELECT COUNT(*) as cnt FROM plan_installments WHERE plan_id = ?').get(plan.id) as { cnt: number }
    ).cnt;
    const baseAmount = Math.floor((remaining / d.count) * 100) / 100;
    const ins = db.prepare(
      `INSERT INTO plan_installments (id, plan_id, patient_id, installment_order, due_date, amount, paid_amount, status, payment_id, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, 'pending', NULL, '', ?)`,
    );
    const baseDate = new Date(`${d.startDate.slice(0, 10)}T12:00:00`);
    let assigned = 0;
    for (let i = 0; i < d.count; i += 1) {
      const amt = i === d.count - 1 ? Number((remaining - assigned).toFixed(2)) : baseAmount;
      assigned += amt;
      const due = new Date(baseDate.getTime() + i * d.intervalDays * 86_400_000).toISOString().slice(0, 10);
      ins.run(generateId('inst'), plan.id, plan.patient_id, existingCount + i + 1, due, amt, now);
    }
    logAudit(
      req.user!.id,
      req.user!.fullNameAr,
      'PLAN_INSTALLMENTS_CREATED',
      'TreatmentPlan',
      plan.id,
      `جدولة ${d.count} أقساط للخطة ${plan.title} بمبلغ ${remaining} ${plan.currency}`,
    );
  });
  res.status(201).json({ ok: true });
});

app.post('/api/plans/installments/:instId/pay', (req: AuthedRequest, res) => {
  const schema = z.object({
    method: z.enum(['cash', 'card', 'transfer']).optional().default('cash'),
    paymentDate: z.string().optional(),
    amount: z.number().positive().optional(),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid installment payment payload' });
    return;
  }
  const inst = db
    .prepare(
      `SELECT pi.*, tp.currency, tp.title as plan_title, tp.paid_amount as plan_paid
       FROM plan_installments pi JOIN treatment_plans tp ON tp.id = pi.plan_id
       WHERE pi.id = ?`,
    )
    .get(req.params.instId) as
    | {
        id: string;
        plan_id: string;
        patient_id: string;
        installment_order: number;
        amount: number;
        paid_amount: number;
        status: string;
        currency: 'USD' | 'EUR' | 'SYP';
        plan_title: string;
        plan_paid: number;
      }
    | undefined;
  if (!inst) {
    res.status(404).json({ error: 'Installment not found' });
    return;
  }
  const dueLeft = Math.max(0, Number((inst.amount - inst.paid_amount).toFixed(2)));
  const payAmt = parsed.data.amount ? Math.min(dueLeft, parsed.data.amount) : dueLeft;
  if (payAmt <= 0) {
    res.status(400).json({ error: 'Installment is already fully paid.' });
    return;
  }
  const payDate = parsed.data.paymentDate?.slice(0, 10) || new Date().toISOString().slice(0, 10);
  const { rate, amountUsd } = convertToUsd(payAmt, inst.currency);
  const payId = generateId('pay');
  const receiptNum = nextSequentialCode('payments', 'receipt_number', 'RCP-', 4);
  const now = new Date().toISOString();
  const newPaid = Number((inst.paid_amount + payAmt).toFixed(2));
  const newStatus = newPaid >= inst.amount - 0.01 ? 'paid' : 'partial';
  const desc = `سداد قسط #${inst.installment_order} — ${inst.plan_title}`;

  runTransaction(() => {
    db.prepare(
      `INSERT INTO payments (id, receipt_number, invoice_id, patient_id, amount, currency, exchange_rate, amount_usd, method, payment_date, notes, received_by, created_at)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      payId,
      receiptNum,
      inst.patient_id,
      payAmt,
      inst.currency,
      rate,
      amountUsd,
      parsed.data.method,
      payDate,
      parsed.data.notes || desc,
      req.user!.fullNameAr,
      now,
    );
    db.prepare(
      `INSERT INTO cashbox_transactions (id, tx_type, ref_type, ref_id, description, amount, currency, amount_usd, tx_date, created_by, created_at)
       VALUES (?, 'income', 'payment', ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(generateId('cbx'), payId, desc, payAmt, inst.currency, amountUsd, payDate, req.user!.fullNameAr, now);

    db.prepare('UPDATE plan_installments SET paid_amount = ?, status = ?, payment_id = ? WHERE id = ?').run(
      newPaid,
      newStatus,
      payId,
      inst.id,
    );
    db.prepare('UPDATE treatment_plans SET paid_amount = ?, updated_at = ? WHERE id = ?').run(
      Number((inst.plan_paid + payAmt).toFixed(2)),
      now,
      inst.plan_id,
    );
    logAudit(req.user!.id, req.user!.fullNameAr, 'INSTALLMENT_PAID', 'TreatmentPlan', inst.plan_id, `${desc} (${payAmt} ${inst.currency})`);
  });

  res.status(201).json({ ok: true, paymentId: payId, receipt_number: receiptNum });
});

app.delete('/api/plans/installments/:instId', (req: AuthedRequest, res) => {
  db.prepare("DELETE FROM plan_installments WHERE id = ? AND status = 'pending'").run(req.params.instId);
  res.json({ ok: true });
});

// ======================== FINANCE, INVOICES, PAYMENTS, EXPENSES ========================
app.get('/api/finance/summary', (req, res) => {
  const settings = getSettingsMap();
  const q = String(req.query.q || '').trim();
  const statusFilter = String(req.query.status || 'all').trim();
  const limit = Math.min(150, Math.max(10, Number(req.query.limit || 50)));
  const invOffset = Math.max(0, Number(req.query.invOffset || 0));
  const payOffset = Math.max(0, Number(req.query.payOffset || 0));
  const expOffset = Math.max(0, Number(req.query.expOffset || 0));

  const invClauses: string[] = [];
  const invParams: Array<string | number> = [];
  if (['unpaid', 'partial', 'paid', 'cancelled'].includes(statusFilter)) {
    invClauses.push('i.status = ?');
    invParams.push(statusFilter);
  }
  if (q) {
    invClauses.push('(i.invoice_number LIKE ? OR p.full_name LIKE ? OR p.patient_code LIKE ? OR p.phone LIKE ?)');
    const like = `%${q}%`;
    invParams.push(like, like, like, like);
  }
  const invWhere = invClauses.length > 0 ? `WHERE ${invClauses.join(' AND ')}` : '';
  const invFilteredCount = (
    db
      .prepare(`SELECT COUNT(*) as cnt FROM invoices i JOIN patients p ON p.id = i.patient_id ${invWhere}`)
      .get(...invParams) as { cnt: number }
  ).cnt;

  const invoices = db
    .prepare(
      `SELECT i.*, p.full_name as patient_name, p.patient_code, p.phone as patient_phone
       FROM invoices i JOIN patients p ON p.id = i.patient_id
       ${invWhere}
       ORDER BY i.issue_date DESC, i.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...invParams, limit, invOffset) as Array<{ total: number; paid_amount: number; currency: string; status: string }>;

  const payClauses: string[] = [];
  const payParams: Array<string | number> = [];
  if (q) {
    payClauses.push('(py.receipt_number LIKE ? OR p.full_name LIKE ? OR p.patient_code LIKE ?)');
    const like = `%${q}%`;
    payParams.push(like, like, like);
  }
  const payWhere = payClauses.length > 0 ? `WHERE ${payClauses.join(' AND ')}` : '';
  const payFilteredCount = (
    db
      .prepare(`SELECT COUNT(*) as cnt FROM payments py JOIN patients p ON p.id = py.patient_id ${payWhere}`)
      .get(...payParams) as { cnt: number }
  ).cnt;

  const payments = db
    .prepare(
      `SELECT py.*, p.full_name as patient_name, p.patient_code, i.invoice_number
       FROM payments py
       JOIN patients p ON p.id = py.patient_id
       LEFT JOIN invoices i ON i.id = py.invoice_id
       ${payWhere}
       ORDER BY py.payment_date DESC, py.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...payParams, limit, payOffset) as Array<{ amount_usd: number }>;

  const expClauses: string[] = [];
  const expParams: Array<string | number> = [];
  if (q) {
    expClauses.push('(expense_number LIKE ? OR category LIKE ? OR description LIKE ? OR supplier_name LIKE ?)');
    const like = `%${q}%`;
    expParams.push(like, like, like, like);
  }
  const expWhere = expClauses.length > 0 ? `WHERE ${expClauses.join(' AND ')}` : '';
  const expFilteredCount = (
    db.prepare(`SELECT COUNT(*) as cnt FROM expenses ${expWhere}`).get(...expParams) as { cnt: number }
  ).cnt;

  const expenses = db
    .prepare(`SELECT * FROM expenses ${expWhere} ORDER BY expense_date DESC, created_at DESC LIMIT ? OFFSET ?`)
    .all(...expParams, limit, expOffset) as Array<{ amount_usd: number }>;

  const cashbox = db
    .prepare('SELECT * FROM cashbox_transactions ORDER BY tx_date DESC, created_at DESC LIMIT 100')
    .all();

  const totalCollectedUsd = (
    db.prepare('SELECT COALESCE(SUM(amount_usd), 0) as total FROM payments').get() as { total: number }
  ).total;
  const totalExpensesUsd = (
    db.prepare('SELECT COALESCE(SUM(amount_usd), 0) as total FROM expenses').get() as { total: number }
  ).total;
  const invAggRows = db
    .prepare(
      `SELECT currency, COALESCE(SUM(MAX(0, total - paid_amount)), 0) as remaining
       FROM invoices WHERE status != 'cancelled' GROUP BY currency`,
    )
    .all() as Array<{ currency: string; remaining: number }>;
  let totalReceivablesUsd = 0;
  for (const r of invAggRows) {
    totalReceivablesUsd += convertToUsd(Number(r.remaining || 0), r.currency, settings).amountUsd;
  }

  const invoiceCount = (db.prepare('SELECT COUNT(*) as cnt FROM invoices').get() as { cnt: number }).cnt;
  const paymentCount = (db.prepare('SELECT COUNT(*) as cnt FROM payments').get() as { cnt: number }).cnt;
  const expenseCount = (db.prepare('SELECT COUNT(*) as cnt FROM expenses').get() as { cnt: number }).cnt;

  res.json({
    totals: {
      collectedUsd: Number(totalCollectedUsd.toFixed(2)),
      expensesUsd: Number(totalExpensesUsd.toFixed(2)),
      cashboxBalanceUsd: Number((totalCollectedUsd - totalExpensesUsd).toFixed(2)),
      receivablesUsd: Number(totalReceivablesUsd.toFixed(2)),
    },
    counts: {
      invoices: invoiceCount,
      payments: paymentCount,
      expenses: expenseCount,
    },
    filteredCounts: {
      invoices: invFilteredCount,
      payments: payFilteredCount,
      expenses: expFilteredCount,
    },
    invoices,
    payments,
    expenses,
    cashbox,
    rates: {
      USD: 1,
      EUR: Number(settings.rate_eur || '0.92'),
      SYP: Number(settings.rate_syp || '11500'),
    },
  });
});

app.post('/api/invoices', (req: AuthedRequest, res) => {
  const schema = z.object({
    patientId: z.string().min(1),
    docType: z.enum(['invoice', 'estimate', 'statement']).default('invoice'),
    issueDate: z.string().min(4),
    dueDate: z.string().optional().default(''),
    currency: z.enum(['USD', 'EUR', 'SYP']).default('USD'),
    discount: z.number().min(0).default(0),
    notes: z.string().optional().default(''),
    items: z
      .array(
        z.object({
          description: z.string().min(1),
          fdi: z.number().nullable().optional(),
          qty: z.number().positive(),
          unitPrice: z.number().min(0),
        }),
      )
      .min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid invoice payload' });
    return;
  }
  const d = parsed.data;
  const subtotal = d.items.reduce((s, item) => s + item.qty * item.unitPrice, 0);
  const total = Math.max(0, subtotal - d.discount);
  const { rate } = convertToUsd(total, d.currency);
  const id = generateId('inv');
  const invNum = nextSequentialCode('invoices', 'invoice_number', d.docType === 'estimate' ? 'EST-' : '2026-', 4);

  db.prepare(
    `INSERT INTO invoices (id, invoice_number, patient_id, doc_type, issue_date, due_date, currency, exchange_rate, items_json, subtotal, discount, total, paid_amount, status, notes, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'unpaid', ?, ?, ?)`,
  ).run(id, invNum, d.patientId, d.docType, d.issueDate, d.dueDate, d.currency, rate, JSON.stringify(d.items), subtotal, d.discount, total, d.notes, req.user!.fullNameAr, new Date().toISOString());

  logAudit(req.user!.id, req.user!.fullNameAr, 'INVOICE_CREATED', 'Invoice', id, `إنشاء ${d.docType} رقم ${invNum} بمبلغ ${total} ${d.currency}`);
  res.status(201).json({ id, invoice_number: invNum });
});

app.post('/api/invoices/:id/cancel', requireRole(['Admin', 'Accountant', 'Doctor']), (req: AuthedRequest, res) => {
  const schema = z.object({
    reason: z.string().trim().min(3).max(400),
    refundAmount: z.number().min(0).optional().default(0),
    refundDate: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide an audit reason (min 3 characters).' });
    return;
  }
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id) as
    | { id: string; invoice_number: string; currency: 'USD' | 'EUR' | 'SYP'; paid_amount: number; notes: string; status: string }
    | undefined;
  if (!inv) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }
  if (inv.status === 'cancelled') {
    res.status(400).json({ error: 'Invoice is already cancelled.' });
    return;
  }
  const d = parsed.data;
  const now = new Date().toISOString();
  const refundAmt = Math.min(Math.max(0, d.refundAmount), inv.paid_amount);
  const refundDate = d.refundDate?.slice(0, 10) || now.slice(0, 10);
  const auditTag = `[CANCELLED ${refundDate}${refundAmt > 0 ? ` | Refund ${refundAmt} ${inv.currency}` : ''}] ${d.reason}`;
  const updatedNotes = inv.notes ? `${inv.notes}\n${auditTag}` : auditTag;

  runTransaction(() => {
    db.prepare("UPDATE invoices SET status = 'cancelled', notes = ? WHERE id = ?").run(updatedNotes, inv.id);
    if (refundAmt > 0) {
      const { rate, amountUsd } = convertToUsd(refundAmt, inv.currency);
      const expId = generateId('exp');
      const expNum = nextSequentialCode('expenses', 'expense_number', 'REF-', 4);
      const desc = `استرداد فاتورة ${inv.invoice_number}: ${d.reason}`;
      db.prepare(
        `INSERT INTO expenses (id, expense_number, category, description, supplier_name, amount, currency, exchange_rate, amount_usd, expense_date, notes, created_by, created_at)
         VALUES (?, ?, 'استرداد مالي', ?, '', ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(expId, expNum, desc, refundAmt, inv.currency, rate, amountUsd, refundDate, auditTag, req.user!.fullNameAr, now);
      db.prepare(
        `INSERT INTO cashbox_transactions (id, tx_type, ref_type, ref_id, description, amount, currency, amount_usd, tx_date, created_by, created_at)
         VALUES (?, 'expense', 'refund', ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(generateId('cbx'), expId, desc, refundAmt, inv.currency, amountUsd, refundDate, req.user!.fullNameAr, now);
    }
    logAudit(
      req.user!.id,
      req.user!.fullNameAr,
      refundAmt > 0 ? 'INVOICE_REFUNDED' : 'INVOICE_CANCELLED',
      'Invoice',
      inv.id,
      `${inv.invoice_number}: ${d.reason}${refundAmt > 0 ? ` (Refund ${refundAmt} ${inv.currency})` : ''}`,
    );
  });

  res.json({ ok: true, refundAmount: refundAmt });
});

app.post('/api/payments', (req: AuthedRequest, res) => {
  const schema = z.object({
    patientId: z.string().min(1),
    invoiceId: z.string().optional().nullable(),
    amount: z.number().positive(),
    currency: z.enum(['USD', 'EUR', 'SYP']).default('USD'),
    method: z.enum(['cash', 'card', 'transfer']).default('cash'),
    paymentDate: z.string().min(4),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment payload' });
    return;
  }
  const d = parsed.data;
  const settings = getSettingsMap();
  const { amountUsd, rate } = convertToUsd(d.amount, d.currency, settings);
  const id = generateId('pay');
  const receiptNumber = nextSequentialCode('payments', 'receipt_number', 'RCP-', 4);
  const now = new Date().toISOString();

  runTransaction(() => {
    db.prepare(
      `INSERT INTO payments (id, receipt_number, invoice_id, patient_id, amount, currency, exchange_rate, amount_usd, method, payment_date, notes, received_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, receiptNumber, d.invoiceId || null, d.patientId, d.amount, d.currency, rate, amountUsd, d.method, d.paymentDate, d.notes, req.user!.fullNameAr, now);

    if (d.invoiceId) {
      const inv = db.prepare('SELECT total, paid_amount, currency FROM invoices WHERE id = ?').get(d.invoiceId) as
        | { total: number; paid_amount: number; currency: string }
        | undefined;
      if (inv) {
        const invRate = convertToUsd(1, inv.currency, settings).amountUsd;
        const creditInInvCurrency = d.currency === inv.currency ? d.amount : amountUsd / invRate;
        const newPaid = Number((inv.paid_amount + creditInInvCurrency).toFixed(2));
        const status = newPaid >= inv.total - 0.01 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';
        db.prepare('UPDATE invoices SET paid_amount = ?, status = ? WHERE id = ?').run(newPaid, status, d.invoiceId);
      }
    }

    const pat = db.prepare('SELECT full_name FROM patients WHERE id = ?').get(d.patientId) as { full_name: string } | undefined;
    db.prepare(
      `INSERT INTO cashbox_transactions (id, tx_type, ref_type, ref_id, description, amount, currency, amount_usd, tx_date, created_by, created_at)
       VALUES (?, 'income', 'payment', ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(generateId('tx'), id, `سند قبض ${receiptNumber} — ${pat?.full_name || ''}`, d.amount, d.currency, amountUsd, d.paymentDate, req.user!.fullNameAr, now);

    logAudit(req.user!.id, req.user!.fullNameAr, 'PAYMENT_RECORDED', 'Payment', id, `تحصيل ${d.amount} ${d.currency} (${receiptNumber})`);
  });

  res.status(201).json({ id, receipt_number: receiptNumber });
});

app.post('/api/expenses', (req: AuthedRequest, res) => {
  const schema = z.object({
    category: z.string().min(1),
    description: z.string().min(2),
    supplierName: z.string().optional().default(''),
    amount: z.number().positive(),
    currency: z.enum(['USD', 'EUR', 'SYP']).default('USD'),
    expenseDate: z.string().min(4),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid expense payload' });
    return;
  }
  const d = parsed.data;
  const { amountUsd, rate } = convertToUsd(d.amount, d.currency);
  const id = generateId('exp');
  const expNum = nextSequentialCode('expenses', 'expense_number', 'EXP-', 3);
  const now = new Date().toISOString();

  runTransaction(() => {
    db.prepare(
      `INSERT INTO expenses (id, expense_number, category, description, supplier_name, amount, currency, exchange_rate, amount_usd, expense_date, notes, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, expNum, d.category, d.description, d.supplierName, d.amount, d.currency, rate, amountUsd, d.expenseDate, d.notes, req.user!.fullNameAr, now);

    db.prepare(
      `INSERT INTO cashbox_transactions (id, tx_type, ref_type, ref_id, description, amount, currency, amount_usd, tx_date, created_by, created_at)
       VALUES (?, 'expense', 'expense', ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(generateId('tx'), id, `${d.category}: ${d.description}`, d.amount, d.currency, amountUsd, d.expenseDate, req.user!.fullNameAr, now);

    logAudit(req.user!.id, req.user!.fullNameAr, 'EXPENSE_RECORDED', 'Expense', id, `تسجيل مصروف ${expNum}: ${d.amount} ${d.currency}`);
  });

  res.status(201).json({ id, expense_number: expNum });
});

app.delete('/api/expenses/:id', requireRole(['Admin', 'Accountant']), (req: AuthedRequest, res) => {
  runTransaction(() => {
    db.prepare('DELETE FROM cashbox_transactions WHERE ref_type = ? AND ref_id = ?').run('expense', req.params.id);
    db.prepare('DELETE FROM expenses WHERE id = ?').run(req.params.id);
    logAudit(req.user!.id, req.user!.fullNameAr, 'EXPENSE_DELETED', 'Expense', req.params.id, 'حذف مصروف من السجل والصندوق');
  });
  res.json({ ok: true });
});

// ======================== PRESCRIPTIONS ========================
app.get('/api/prescriptions', (req, res) => {
  const q = String(req.query.q || '').trim();
  const typeFilter = String(req.query.type || '').trim();
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));
  const offset = Math.max(0, Number(req.query.offset || 0));

  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (typeFilter === 'medication' || typeFilter === 'lab' || typeFilter === 'both') {
    clauses.push('pr.rx_type = ?');
    params.push(typeFilter);
  }
  if (q) {
    clauses.push('(pr.rx_number LIKE ? OR pr.diagnosis LIKE ? OR p.full_name LIKE ? OR p.patient_code LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const total = (
    db
      .prepare(`SELECT COUNT(*) as cnt FROM prescriptions pr JOIN patients p ON p.id = pr.patient_id ${where}`)
      .get(...params) as { cnt: number }
  ).cnt;

  const rows = db
    .prepare(
      `SELECT pr.*, p.full_name as patient_name, p.patient_code, p.phone as patient_phone, p.birth_date as patient_birth_date, p.gender as patient_gender
       FROM prescriptions pr
       JOIN patients p ON p.id = pr.patient_id
       ${where}
       ORDER BY pr.issue_date DESC, pr.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);

  res.json({ total, prescriptions: rows });
});

app.post('/api/prescriptions', (req: AuthedRequest, res) => {
  const schema = z.object({
    patientId: z.string().min(1),
    rxType: z.enum(['medication', 'lab', 'both']).optional().default('medication'),
    doctorName: z.string().trim().min(2).max(120).optional().default('Dr. Maysam Alhaj Hamdo'),
    diagnosis: z.string().max(400).optional().default(''),
    instructions: z.string().max(1500).optional().default(''),
    issueDate: z.string().min(4).max(32),
    medications: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(200),
          dose: z.string().trim().min(1).max(160),
          duration: z.string().trim().min(1).max(120),
          notes: z.string().max(400).optional().default(''),
        }),
      )
      .optional()
      .default([]),
    labTests: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(200),
          category: z.string().trim().max(120).optional().default(''),
          notes: z.string().max(400).optional().default(''),
        }),
      )
      .optional()
      .default([]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid prescription payload' });
    return;
  }
  const d = parsed.data;
  if (d.medications.length === 0 && d.labTests.length === 0) {
    res.status(400).json({ error: 'Add at least one medication or lab test' });
    return;
  }
  const patient = db.prepare('SELECT id FROM patients WHERE id = ?').get(d.patientId);
  if (!patient) {
    res.status(404).json({ error: 'Patient not found' });
    return;
  }
  const effectiveType: 'medication' | 'lab' | 'both' =
    d.medications.length > 0 && d.labTests.length > 0
      ? 'both'
      : d.labTests.length > 0
      ? 'lab'
      : 'medication';
  const id = generateId('rx');
  const year = new Date().getFullYear();
  const rxNum = nextSequentialCode('prescriptions', 'rx_number', `RX-${year}-`, 3);
  const doctorName = d.doctorName.trim() || 'Dr. Maysam Alhaj Hamdo';
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO prescriptions (id, rx_number, patient_id, doctor_name, rx_type, diagnosis, medications_json, lab_tests_json, instructions, issue_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    rxNum,
    d.patientId,
    doctorName,
    effectiveType,
    d.diagnosis,
    JSON.stringify(d.medications),
    JSON.stringify(d.labTests),
    d.instructions,
    d.issueDate,
    now,
  );
  const label = effectiveType === 'lab' ? 'طلب تحاليل طبية' : effectiveType === 'both' ? 'وصفة أدوية وتحاليل' : 'وصفة طبية';
  logAudit(req.user!.id, req.user!.fullNameAr, 'PRESCRIPTION_CREATED', 'Prescription', id, `إصدار ${label} ${rxNum}`);
  res.status(201).json({
    id,
    rx_number: rxNum,
    patient_id: d.patientId,
    doctor_name: doctorName,
    rx_type: effectiveType,
    diagnosis: d.diagnosis,
    medications_json: JSON.stringify(d.medications),
    lab_tests_json: JSON.stringify(d.labTests),
    instructions: d.instructions,
    issue_date: d.issueDate,
  });
});

app.delete('/api/prescriptions/:id', (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM prescriptions WHERE id = ?').run(req.params.id);
  logAudit(req.user!.id, req.user!.fullNameAr, 'PRESCRIPTION_DELETED', 'Prescription', req.params.id, 'حذف وصفة طبية / طلب تحاليل');
  res.json({ ok: true });
});

// ======================== IMAGING & ATTACHMENTS ========================
app.post('/api/patients/:id/attachments', (req: AuthedRequest, res) => {
  const schema = z.object({
    category: z.enum(['panoramic', 'periapical', 'bitewing', 'intraoral', 'before', 'after', 'pdf', 'document']),
    title: z.string().trim().min(1).max(200),
    fileName: z.string().trim().min(1).max(240),
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']),
    url: z.string().min(10),
    fdiNumber: z.number().int().min(11).max(85).optional().nullable(),
    takenDate: z.string().min(4).max(32),
    notes: z.string().max(1000).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid attachment payload. Allowed: JPEG, PNG, WEBP, GIF, PDF.' });
    return;
  }
  const patient = db.prepare('SELECT id FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) {
    res.status(404).json({ error: 'Patient not found' });
    return;
  }
  const d = parsed.data;
  if (!sanitizeImageOrPdfDataUrl(d.url)) {
    res.status(400).json({ error: 'Unsupported file type or file exceeds 12 MB limit' });
    return;
  }
  const headerPrefix = `data:${d.mimeType};base64,`;
  if (!d.url.startsWith(headerPrefix) && !d.url.startsWith('/src/assets/images/')) {
    res.status(400).json({ error: 'File content does not match declared file type' });
    return;
  }
  if (d.url.startsWith(headerPrefix)) {
    const base64Body = d.url.slice(headerPrefix.length);
    const approxBytes = Math.floor((base64Body.length * 3) / 4);
    if (approxBytes > 12 * 1024 * 1024) {
      res.status(400).json({ error: 'File exceeds 12 MB limit' });
      return;
    }
  }
  const id = generateId('att');
  db.prepare(
    `INSERT INTO attachments (id, patient_id, category, title, file_name, mime_type, url, fdi_number, taken_date, notes, uploaded_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, req.params.id, d.category, d.title, d.fileName, d.mimeType, d.url, d.fdiNumber || null, d.takenDate, d.notes, req.user!.fullNameAr, new Date().toISOString());
  logAudit(req.user!.id, req.user!.fullNameAr, 'ATTACHMENT_UPLOADED', 'Attachment', id, `رفع ملف/أشعة: ${d.title}`);
  res.status(201).json({ id });
});

app.delete('/api/attachments/:id', (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM attachments WHERE id = ?').run(req.params.id);
  logAudit(req.user!.id, req.user!.fullNameAr, 'ATTACHMENT_DELETED', 'Attachment', req.params.id, 'حذف مرفق/صورة طبية');
  res.json({ ok: true });
});

// ======================== INVENTORY & SUPPLIERS ========================
app.get('/api/inventory', (_req, res) => {
  const items = db
    .prepare(
      `SELECT i.*, s.name as supplier_name
       FROM inventory_items i LEFT JOIN suppliers s ON s.id = i.supplier_id
       ORDER BY (i.quantity <= i.min_threshold) DESC, i.name ASC`,
    )
    .all();
  const suppliers = db.prepare('SELECT * FROM suppliers ORDER BY name ASC').all();
  res.json({ items, suppliers });
});

app.post('/api/inventory', (req: AuthedRequest, res) => {
  const schema = z.object({
    name: z.string().min(2),
    category: z.string().min(1),
    supplierId: z.string().optional().nullable(),
    quantity: z.number().int().min(0),
    minThreshold: z.number().int().min(0).default(10),
    unit: z.string().min(1).default('علبة'),
    unitCostUsd: z.number().min(0).default(0),
    expiryDate: z.string().optional().default(''),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid inventory item' });
    return;
  }
  const d = parsed.data;
  const id = generateId('item');
  const sku = nextSequentialCode('inventory_items', 'sku', 'SUP-', 3);
  db.prepare(
    `INSERT INTO inventory_items (id, sku, name, category, supplier_id, quantity, min_threshold, unit, unit_cost_usd, expiry_date, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, sku, d.name, d.category, d.supplierId || null, d.quantity, d.minThreshold, d.unit, d.unitCostUsd, d.expiryDate, d.notes, new Date().toISOString());
  logAudit(req.user!.id, req.user!.fullNameAr, 'INVENTORY_CREATED', 'Inventory', id, `إضافة مادة مخزنية: ${d.name}`);
  res.status(201).json({ id, sku });
});

app.put('/api/inventory/:id', (req: AuthedRequest, res) => {
  const schema = z.object({
    name: z.string().min(2),
    category: z.string().min(1),
    supplierId: z.string().optional().nullable(),
    quantity: z.number().int().min(0),
    minThreshold: z.number().int().min(0),
    unit: z.string().min(1),
    unitCostUsd: z.number().min(0),
    expiryDate: z.string().optional().default(''),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid inventory update' });
    return;
  }
  const d = parsed.data;
  db.prepare(
    `UPDATE inventory_items SET name = ?, category = ?, supplier_id = ?, quantity = ?, min_threshold = ?, unit = ?, unit_cost_usd = ?, expiry_date = ?, notes = ?, updated_at = ? WHERE id = ?`,
  ).run(d.name, d.category, d.supplierId || null, d.quantity, d.minThreshold, d.unit, d.unitCostUsd, d.expiryDate, d.notes, new Date().toISOString(), req.params.id);
  logAudit(req.user!.id, req.user!.fullNameAr, 'INVENTORY_UPDATED', 'Inventory', req.params.id, `تعديل الكمية/البيانات للمادة ${d.name} (${d.quantity})`);
  res.json({ ok: true });
});

app.post('/api/inventory/:id/adjust', (req: AuthedRequest, res) => {
  const schema = z.object({ delta: z.number().int() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid adjustment' });
    return;
  }
  const item = db.prepare('SELECT quantity, name FROM inventory_items WHERE id = ?').get(req.params.id) as
    | { quantity: number; name: string }
    | undefined;
  if (!item) {
    res.status(404).json({ error: 'Item not found' });
    return;
  }
  const newQty = Math.max(0, item.quantity + parsed.data.delta);
  db.prepare('UPDATE inventory_items SET quantity = ?, updated_at = ? WHERE id = ?').run(newQty, new Date().toISOString(), req.params.id);
  logAudit(req.user!.id, req.user!.fullNameAr, 'INVENTORY_ADJUSTED', 'Inventory', req.params.id, `تعديل رصيد ${item.name} من ${item.quantity} إلى ${newQty}`);
  res.json({ quantity: newQty });
});

app.post('/api/suppliers', (req: AuthedRequest, res) => {
  const schema = z.object({
    name: z.string().min(2),
    contactPerson: z.string().optional().default(''),
    phone: z.string().optional().default(''),
    email: z.string().optional().default(''),
    address: z.string().optional().default(''),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid supplier' });
    return;
  }
  const d = parsed.data;
  const id = generateId('sup');
  db.prepare(
    `INSERT INTO suppliers (id, name, contact_person, phone, email, address, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, d.name, d.contactPerson, d.phone, d.email, d.address, d.notes, new Date().toISOString());
  res.status(201).json({ id });
});

// ======================== REPORTS ========================
// ======================== DENTAL LAB ORDERS ========================
app.get('/api/lab-orders', (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || 'all').trim();
  const limit = Math.min(150, Math.max(10, Number(req.query.limit || 50)));
  const offset = Math.max(0, Number(req.query.offset || 0));
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (['ordered', 'sent', 'in_lab', 'received', 'try_in', 'fitted', 'remake', 'cancelled'].includes(status)) {
    clauses.push('lo.status = ?');
    params.push(status);
  }
  if (q) {
    clauses.push('(lo.lab_order_number LIKE ? OR lo.lab_name LIKE ? OR lo.work_type LIKE ? OR p.full_name LIKE ? OR p.patient_code LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const total = (
    db
      .prepare(`SELECT COUNT(*) as cnt FROM lab_orders lo JOIN patients p ON p.id = lo.patient_id ${where}`)
      .get(...params) as { cnt: number }
  ).cnt;
  const orders = db
    .prepare(
      `SELECT lo.*, p.full_name as patient_name, p.patient_code, p.phone as patient_phone
       FROM lab_orders lo JOIN patients p ON p.id = lo.patient_id
       ${where}
       ORDER BY CASE WHEN lo.status IN ('fitted','cancelled') THEN 1 ELSE 0 END ASC,
                CASE WHEN lo.due_date != '' THEN lo.due_date ELSE lo.sent_date END ASC,
                lo.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);
  const todayIso = new Date().toISOString().slice(0, 10);
  const counts = {
    total: (db.prepare('SELECT COUNT(*) as cnt FROM lab_orders').get() as { cnt: number }).cnt,
    active: (db.prepare("SELECT COUNT(*) as cnt FROM lab_orders WHERE status NOT IN ('fitted','cancelled')").get() as { cnt: number }).cnt,
    overdue: (db.prepare("SELECT COUNT(*) as cnt FROM lab_orders WHERE status NOT IN ('fitted','cancelled') AND due_date != '' AND due_date < ?").get(todayIso) as { cnt: number }).cnt,
    ready: (db.prepare("SELECT COUNT(*) as cnt FROM lab_orders WHERE status = 'received'").get() as { cnt: number }).cnt,
  };
  res.json({ orders, total, counts });
});

app.post('/api/lab-orders', (req: AuthedRequest, res) => {
  const schema = z.object({
    patientId: z.string().min(1),
    labName: z.string().trim().min(1).max(160),
    workType: z.string().trim().min(1).max(160),
    toothFdi: z.string().max(80).optional().default(''),
    shade: z.string().max(60).optional().default(''),
    sentDate: z.string().min(8),
    dueDate: z.string().optional().default(''),
    status: z.enum(['ordered', 'sent', 'in_lab', 'received', 'try_in', 'fitted', 'remake', 'cancelled']).optional().default('sent'),
    cost: z.number().min(0).optional().default(0),
    currency: z.enum(['USD', 'EUR', 'SYP']).optional().default('USD'),
    notes: z.string().max(1000).optional().default(''),
    recordExpense: z.boolean().optional().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid lab order payload' });
    return;
  }
  const d = parsed.data;
  const { rate, amountUsd } = convertToUsd(d.cost, d.currency);
  const id = generateId('lab');
  const orderNum = nextSequentialCode('lab_orders', 'lab_order_number', 'LAB-', 4);
  const now = new Date().toISOString();
  let expenseId: string | null = null;

  runTransaction(() => {
    if (d.recordExpense && d.cost > 0) {
      expenseId = generateId('exp');
      const expNum = nextSequentialCode('expenses', 'expense_number', 'EXP-', 4);
      const desc = `طلب مخبر ${orderNum}: ${d.workType}${d.toothFdi ? ` (سن ${d.toothFdi})` : ''} — ${d.labName}`;
      db.prepare(
        `INSERT INTO expenses (id, expense_number, category, description, supplier_name, amount, currency, exchange_rate, amount_usd, expense_date, notes, created_by, created_at)
         VALUES (?, ?, 'مخبر الأسنان', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(expenseId, expNum, desc, d.labName, d.cost, d.currency, rate, amountUsd, d.sentDate.slice(0, 10), d.notes, req.user!.fullNameAr, now);
      db.prepare(
        `INSERT INTO cashbox_transactions (id, tx_type, ref_type, ref_id, description, amount, currency, amount_usd, tx_date, created_by, created_at)
         VALUES (?, 'expense', 'lab_order', ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(generateId('cbx'), expenseId, desc, d.cost, d.currency, amountUsd, d.sentDate.slice(0, 10), req.user!.fullNameAr, now);
    }

    db.prepare(
      `INSERT INTO lab_orders (id, lab_order_number, patient_id, lab_name, work_type, tooth_fdi, shade, sent_date, due_date, received_date, fitted_date, status, cost, currency, cost_usd, expense_id, notes, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      orderNum,
      d.patientId,
      d.labName,
      d.workType,
      d.toothFdi,
      d.shade,
      d.sentDate.slice(0, 10),
      d.dueDate ? d.dueDate.slice(0, 10) : '',
      d.status === 'received' || d.status === 'try_in' || d.status === 'fitted' ? now.slice(0, 10) : '',
      d.status === 'fitted' ? now.slice(0, 10) : '',
      d.status,
      d.cost,
      d.currency,
      amountUsd,
      expenseId,
      d.notes,
      req.user!.fullNameAr,
      now,
      now,
    );
    logAudit(req.user!.id, req.user!.fullNameAr, 'LAB_ORDER_CREATED', 'LabOrder', id, `${orderNum}: ${d.workType} — ${d.labName}`);
  });

  res.status(201).json({ id, lab_order_number: orderNum, expense_id: expenseId });
});

app.put('/api/lab-orders/:id', (req: AuthedRequest, res) => {
  const existing = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(req.params.id) as
    | { id: string; received_date: string; fitted_date: string; status: string; cost: number; currency: string; lab_name: string; work_type: string; tooth_fdi: string; shade: string; due_date: string; notes: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Lab order not found' });
    return;
  }
  const schema = z.object({
    labName: z.string().trim().min(1).max(160).optional(),
    workType: z.string().trim().min(1).max(160).optional(),
    toothFdi: z.string().max(80).optional(),
    shade: z.string().max(60).optional(),
    dueDate: z.string().optional(),
    status: z.enum(['ordered', 'sent', 'in_lab', 'received', 'try_in', 'fitted', 'remake', 'cancelled']).optional(),
    cost: z.number().min(0).optional(),
    currency: z.enum(['USD', 'EUR', 'SYP']).optional(),
    notes: z.string().max(1000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid lab order update' });
    return;
  }
  const d = parsed.data;
  const now = new Date().toISOString();
  const nextStatus = d.status ?? existing.status;
  const nextCost = d.cost ?? existing.cost;
  const nextCurr = d.currency ?? existing.currency;
  const { amountUsd } = convertToUsd(nextCost, nextCurr);
  const receivedDate =
    existing.received_date || (['received', 'try_in', 'fitted'].includes(nextStatus) ? now.slice(0, 10) : '');
  const fittedDate = existing.fitted_date || (nextStatus === 'fitted' ? now.slice(0, 10) : '');

  db.prepare(
    `UPDATE lab_orders SET lab_name = ?, work_type = ?, tooth_fdi = ?, shade = ?, due_date = ?, status = ?, received_date = ?, fitted_date = ?, cost = ?, currency = ?, cost_usd = ?, notes = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    d.labName ?? existing.lab_name,
    d.workType ?? existing.work_type,
    d.toothFdi ?? existing.tooth_fdi,
    d.shade ?? existing.shade,
    d.dueDate !== undefined ? d.dueDate.slice(0, 10) : existing.due_date,
    nextStatus,
    receivedDate,
    fittedDate,
    nextCost,
    nextCurr,
    amountUsd,
    d.notes ?? existing.notes,
    now,
    existing.id,
  );
  res.json({ ok: true });
});

app.post('/api/lab-orders/:id/link-expense', (req: AuthedRequest, res) => {
  const lo = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(req.params.id) as
    | { id: string; lab_order_number: string; lab_name: string; work_type: string; tooth_fdi: string; cost: number; currency: 'USD' | 'EUR' | 'SYP'; sent_date: string; expense_id: string | null; notes: string }
    | undefined;
  if (!lo) {
    res.status(404).json({ error: 'Lab order not found' });
    return;
  }
  if (lo.expense_id) {
    res.status(400).json({ error: 'Lab order is already linked to an expense.' });
    return;
  }
  if (lo.cost <= 0) {
    res.status(400).json({ error: 'Set a lab fee greater than 0 before recording as an expense.' });
    return;
  }
  const { rate, amountUsd } = convertToUsd(lo.cost, lo.currency);
  const expId = generateId('exp');
  const expNum = nextSequentialCode('expenses', 'expense_number', 'EXP-', 4);
  const desc = `طلب مخبر ${lo.lab_order_number}: ${lo.work_type}${lo.tooth_fdi ? ` (سن ${lo.tooth_fdi})` : ''} — ${lo.lab_name}`;
  const now = new Date().toISOString();
  const expDate = lo.sent_date || now.slice(0, 10);

  runTransaction(() => {
    db.prepare(
      `INSERT INTO expenses (id, expense_number, category, description, supplier_name, amount, currency, exchange_rate, amount_usd, expense_date, notes, created_by, created_at)
       VALUES (?, ?, 'مخبر الأسنان', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(expId, expNum, desc, lo.lab_name, lo.cost, lo.currency, rate, amountUsd, expDate, lo.notes, req.user!.fullNameAr, now);
    db.prepare(
      `INSERT INTO cashbox_transactions (id, tx_type, ref_type, ref_id, description, amount, currency, amount_usd, tx_date, created_by, created_at)
       VALUES (?, 'expense', 'lab_order', ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(generateId('cbx'), expId, desc, lo.cost, lo.currency, amountUsd, expDate, req.user!.fullNameAr, now);
    db.prepare('UPDATE lab_orders SET expense_id = ?, updated_at = ? WHERE id = ?').run(expId, now, lo.id);
    logAudit(req.user!.id, req.user!.fullNameAr, 'LAB_EXPENSE_LINKED', 'LabOrder', lo.id, desc);
  });
  res.status(201).json({ ok: true, expense_id: expId, expense_number: expNum });
});

app.delete('/api/lab-orders/:id', (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM lab_orders WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ======================== SAVED CONSENT FORMS ========================
app.get('/api/consents', (req, res) => {
  const patientId = String(req.query.patientId || '').trim();
  const q = String(req.query.q || '').trim();
  const limit = Math.min(100, Math.max(10, Number(req.query.limit || 50)));
  const offset = Math.max(0, Number(req.query.offset || 0));
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (patientId) {
    clauses.push('cf.patient_id = ?');
    params.push(patientId);
  }
  if (q) {
    clauses.push('(cf.consent_number LIKE ? OR cf.title LIKE ? OR p.full_name LIKE ? OR p.patient_code LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const total = (
    db
      .prepare(`SELECT COUNT(*) as cnt FROM consent_forms cf JOIN patients p ON p.id = cf.patient_id ${where}`)
      .get(...params) as { cnt: number }
  ).cnt;
  const consents = db
    .prepare(
      `SELECT cf.*, p.full_name as patient_name, p.patient_code, p.phone as patient_phone
       FROM consent_forms cf JOIN patients p ON p.id = cf.patient_id
       ${where}
       ORDER BY cf.issue_date DESC, cf.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);
  res.json({ consents, total });
});

app.post('/api/consents', (req: AuthedRequest, res) => {
  const schema = z.object({
    patientId: z.string().min(1),
    templateKey: z.string().max(60).optional().default('general'),
    title: z.string().trim().min(2).max(200),
    procedureLabel: z.string().max(200).optional().default(''),
    clauses: z.array(z.string().min(1)).min(1),
    toothRef: z.string().max(80).optional().default(''),
    extraNotes: z.string().max(1000).optional().default(''),
    issueDate: z.string().min(8),
    doctorName: z.string().max(160).optional().default('Dr. Maysam Alhaj Hamdo'),
    patientSignatureData: z.string().max(800_000).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid consent form payload' });
    return;
  }
  const d = parsed.data;
  if (d.patientSignatureData && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(d.patientSignatureData)) {
    res.status(400).json({ error: 'Signature must be a valid PNG, JPEG, or WebP image data URL.' });
    return;
  }
  const id = generateId('cns');
  const consentNum = nextSequentialCode('consent_forms', 'consent_number', 'CNS-', 4);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO consent_forms (id, consent_number, patient_id, template_key, title, procedure_label, clauses_json, tooth_ref, extra_notes, issue_date, doctor_name, patient_signature_data, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    consentNum,
    d.patientId,
    d.templateKey,
    d.title,
    d.procedureLabel,
    JSON.stringify(d.clauses),
    d.toothRef,
    d.extraNotes,
    d.issueDate.slice(0, 10),
    d.doctorName,
    d.patientSignatureData,
    req.user!.fullNameAr,
    now,
  );
  logAudit(req.user!.id, req.user!.fullNameAr, 'CONSENT_SIGNED', 'ConsentForm', id, `${consentNum}: ${d.title}`);
  res.status(201).json({ id, consent_number: consentNum });
});

app.delete('/api/consents/:id', (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM consent_forms WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ======================== OVERDUE RECALLS & FLAGS ========================
app.get('/api/recalls', (req, res) => {
  const daysThreshold = Math.min(730, Math.max(30, Number(req.query.days || 180)));
  const settings = getSettingsMap();
  const todayIso = new Date().toISOString().slice(0, 10);
  const cutoffDate = new Date(Date.now() - daysThreshold * 86_400_000).toISOString().slice(0, 10);

  const overduePaymentsRaw = db
    .prepare(
      `SELECT i.id, i.invoice_number, i.patient_id, i.issue_date, i.currency, i.total, i.paid_amount, p.full_name as patient_name, p.patient_code, p.phone as patient_phone
       FROM invoices i JOIN patients p ON p.id = i.patient_id
       WHERE i.status IN ('unpaid','partial')
       ORDER BY i.issue_date ASC
       LIMIT 60`,
    )
    .all() as Array<{ id: string; invoice_number: string; patient_id: string; issue_date: string; currency: string; total: number; paid_amount: number; patient_name: string; patient_code: string; patient_phone: string }>;
  const overduePayments = overduePaymentsRaw.map((r) => ({
    ...r,
    remaining: Number(Math.max(0, r.total - r.paid_amount).toFixed(2)),
    remaining_usd: convertToUsd(Math.max(0, r.total - r.paid_amount), r.currency, settings).amountUsd,
  }));

  const overdueCheckupsRaw = db
    .prepare(
      `SELECT p.id, p.patient_code, p.full_name, p.phone,
              MAX(substr(a.start_datetime, 1, 10)) as last_visit
       FROM patients p
       LEFT JOIN appointments a ON a.patient_id = p.id AND a.status != 'Cancelled'
       GROUP BY p.id
       HAVING last_visit IS NOT NULL AND last_visit <= ?
       ORDER BY last_visit ASC
       LIMIT 60`,
    )
    .all(cutoffDate) as Array<{ id: string; patient_code: string; full_name: string; phone: string; last_visit: string }>;

  const nowMs = Date.now();
  const overdueCheckups = overdueCheckupsRaw.map((r) => ({
    ...r,
    days_since_last_visit: Math.floor((nowMs - new Date(`${r.last_visit}T12:00:00`).getTime()) / 86_400_000),
  }));

  const overdueLabOrders = db
    .prepare(
      `SELECT lo.*, p.full_name as patient_name, p.patient_code, p.phone as patient_phone
       FROM lab_orders lo JOIN patients p ON p.id = lo.patient_id
       WHERE lo.status NOT IN ('fitted','cancelled') AND ((lo.due_date != '' AND lo.due_date < ?) OR lo.status = 'received')
       ORDER BY lo.due_date ASC
       LIMIT 40`,
    )
    .all(todayIso);

  res.json({
    daysThreshold,
    overduePayments,
    overdueCheckups,
    overdueLabOrders,
  });
});

// ======================== REPORTS (DATE-RANGE & PROFIT SUMMARY) ========================
app.get('/api/reports', (req, res) => {
  const settings = getSettingsMap();
  const from = String(req.query.from || '').trim().slice(0, 10);
  const to = String(req.query.to || '').trim().slice(0, 10);

  const dateCond = (col: string) => {
    const c: string[] = [];
    const p: string[] = [];
    if (from) {
      c.push(`${col} >= ?`);
      p.push(from);
    }
    if (to) {
      c.push(`${col} <= ?`);
      p.push(to);
    }
    return { where: c.length ? `WHERE ${c.join(' AND ')}` : '', params: p };
  };

  const cbxF = dateCond('tx_date');
  const trtF = dateCond('treatment_date');
  const expF = dateCond('expense_date');
  const invF = dateCond('i.issue_date');
  const payF = dateCond('payment_date');

  const patientsByGender = db.prepare('SELECT gender, COUNT(*) as count FROM patients GROUP BY gender').all();
  const patientsList = db
    .prepare('SELECT patient_code, full_name, gender, phone, birth_date, created_at FROM patients ORDER BY created_at DESC LIMIT 200')
    .all();
  const appointmentsByStatus = db.prepare('SELECT status, COUNT(*) as count FROM appointments GROUP BY status').all();
  const treatmentsByCategory = db
    .prepare(`SELECT category, COUNT(*) as count, COALESCE(SUM(price), 0) as revenue FROM treatments ${trtF.where} GROUP BY category ORDER BY revenue DESC`)
    .all(...trtF.params);
  const monthlyFinance = db
    .prepare(
      `SELECT substr(tx_date, 1, 7) as month,
              COALESCE(SUM(CASE WHEN tx_type = 'income' THEN amount_usd ELSE 0 END), 0) as income,
              COALESCE(SUM(CASE WHEN tx_type = 'expense' THEN amount_usd ELSE 0 END), 0) as expenses
       FROM cashbox_transactions
       ${cbxF.where}
       GROUP BY substr(tx_date, 1, 7)
       ORDER BY month ASC`,
    )
    .all(...cbxF.params);
  const expensesByCategory = db
    .prepare(`SELECT category, COUNT(*) as count, COALESCE(SUM(amount_usd), 0) as total_usd FROM expenses ${expF.where} GROUP BY category ORDER BY total_usd DESC`)
    .all(...expF.params);

  const collectedUsd = (
    db.prepare(`SELECT COALESCE(SUM(amount_usd), 0) as total FROM payments ${payF.where}`).get(...payF.params) as { total: number }
  ).total;
  const expensesUsd = (
    db.prepare(`SELECT COALESCE(SUM(amount_usd), 0) as total FROM expenses ${expF.where}`).get(...expF.params) as { total: number }
  ).total;
  const labExpWhere = expF.where ? `${expF.where} AND category = 'مخبر الأسنان'` : "WHERE category = 'مخبر الأسنان'";
  const labExpensesUsd = (
    db.prepare(`SELECT COALESCE(SUM(amount_usd), 0) as total FROM expenses ${labExpWhere}`).get(...expF.params) as { total: number }
  ).total;
  const cancelledInvoicesCount = (
    db
      .prepare(`SELECT COUNT(*) as cnt FROM invoices i ${invF.where ? `${invF.where} AND` : 'WHERE'} i.status = 'cancelled'`)
      .get(...invF.params) as { cnt: number }
  ).cnt;
  const invTotalsRaw = db
    .prepare(
      `SELECT i.currency, COALESCE(SUM(i.total), 0) as total, COALESCE(SUM(MAX(0, i.total - i.paid_amount)), 0) as remaining
       FROM invoices i
       ${invF.where ? `${invF.where} AND` : 'WHERE'} i.status != 'cancelled'
       GROUP BY i.currency`,
    )
    .all(...invF.params) as Array<{ currency: string; total: number; remaining: number }>;
  let invoicesIssuedUsd = 0;
  let receivablesUsd = 0;
  for (const r of invTotalsRaw) {
    invoicesIssuedUsd += convertToUsd(Number(r.total || 0), r.currency, settings).amountUsd;
    receivablesUsd += convertToUsd(Number(r.remaining || 0), r.currency, settings).amountUsd;
  }
  const netProfitUsd = Number((collectedUsd - expensesUsd).toFixed(2));
  const profitMarginPct = collectedUsd > 0 ? Number(((netProfitUsd / collectedUsd) * 100).toFixed(1)) : 0;

  const debtsRaw = db
    .prepare(
      `SELECT i.invoice_number, i.issue_date, i.currency, i.total, i.paid_amount, p.full_name as patient_name, p.patient_code, p.phone
       FROM invoices i JOIN patients p ON p.id = i.patient_id
       ${invF.where ? `${invF.where} AND` : 'WHERE'} i.status IN ('unpaid','partial')
       ORDER BY i.issue_date DESC
       LIMIT 200`,
    )
    .all(...invF.params) as Array<{ total: number; paid_amount: number; currency: string; invoice_number: string; issue_date: string; patient_name: string; patient_code: string; phone: string }>;
  const debts = debtsRaw.map((d) => ({
    ...d,
    remaining: Number((d.total - d.paid_amount).toFixed(2)),
    remaining_usd: convertToUsd(Math.max(0, d.total - d.paid_amount), d.currency, settings).amountUsd,
  }));
  const inventoryReport = db
    .prepare('SELECT sku, name, category, quantity, min_threshold, unit, unit_cost_usd, expiry_date FROM inventory_items ORDER BY quantity ASC')
    .all();

  res.json({
    range: { from, to },
    summary: {
      collectedUsd: Number(collectedUsd.toFixed(2)),
      expensesUsd: Number(expensesUsd.toFixed(2)),
      labExpensesUsd: Number(labExpensesUsd.toFixed(2)),
      netProfitUsd,
      profitMarginPct,
      invoicesIssuedUsd: Number(invoicesIssuedUsd.toFixed(2)),
      receivablesUsd: Number(receivablesUsd.toFixed(2)),
      cancelledInvoicesCount,
    },
    patientsByGender,
    patientsList,
    appointmentsByStatus,
    treatmentsByCategory,
    monthlyFinance,
    expensesByCategory,
    debts,
    inventoryReport,
  });
});

// ======================== SETTINGS, USERS, AUDIT LOGS ========================
app.get('/api/settings', (_req, res) => {
  res.json({ settings: getSettingsMap() });
});

app.put('/api/settings', requireRole(['Admin']), (req: AuthedRequest, res) => {
  const allowedKeys = new Set([
    'clinic_name_ar',
    'clinic_name_en',
    'tagline',
    'phone',
    'email',
    'address_ar',
    'address_en',
    'default_language',
    'default_currency',
    'rate_eur',
    'rate_syp',
    'default_print_format',
    'google_drive_folder_name',
    'visit_threshold_days',
    'consultation_price_usd',
    'followup_price_usd',
    'auto_backup_enabled',
    'auto_backup_interval_days',
    'auto_backup_keep_count',
    'auto_backup_subfolder',
    'last_drive_backup',
    'doctor_signature_url',
    'clinic_stamp_url',
    'drug_catalog',
    'lab_catalog',
    'rx_bundles',
  ]);
  const body = req.body as Record<string, unknown>;
  for (const imgKey of ['doctor_signature_url', 'clinic_stamp_url']) {
    if (body[imgKey] !== undefined) {
      const val = String(body[imgKey] ?? '');
      if (val && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(val)) {
        res.status(400).json({ error: `${imgKey} must be a PNG, JPEG, or WebP image` });
        return;
      }
      if (val.length > 2_800_000) {
        res.status(400).json({ error: `${imgKey} exceeds maximum size (2 MB)` });
        return;
      }
      body[imgKey] = val;
    }
  }
  for (const jsonKey of ['drug_catalog', 'lab_catalog', 'rx_bundles']) {
    if (body[jsonKey] !== undefined) {
      const val = String(body[jsonKey] ?? '');
      if (val) {
        try {
          const parsedJson = JSON.parse(val);
          if (!Array.isArray(parsedJson)) throw new Error('must be array');
        } catch {
          res.status(400).json({ error: `${jsonKey} must be a valid JSON array` });
          return;
        }
      }
    }
  }
  if (body.visit_threshold_days !== undefined) {
    const n = Number(body.visit_threshold_days);
    if (!Number.isFinite(n) || n < 1 || n > 365) {
      res.status(400).json({ error: 'Visit threshold must be between 1 and 365 days' });
      return;
    }
  }
  if (body.consultation_price_usd !== undefined) {
    const n = Number(body.consultation_price_usd);
    if (!Number.isFinite(n) || n < 0 || n > 100000) {
      res.status(400).json({ error: 'Consultation price must be a non-negative number' });
      return;
    }
  }
  if (body.followup_price_usd !== undefined) {
    const n = Number(body.followup_price_usd);
    if (!Number.isFinite(n) || n < 0 || n > 100000) {
      res.status(400).json({ error: 'Follow-up price must be a non-negative number' });
      return;
    }
  }
  if (typeof body.auto_backup_interval_days === 'string') {
    const n = Number(body.auto_backup_interval_days);
    if (!Number.isFinite(n) || n < 1 || n > 365) {
      res.status(400).json({ error: 'Auto-backup interval must be between 1 and 365 days' });
      return;
    }
    body.auto_backup_interval_days = String(Math.round(n));
  }
  if (typeof body.auto_backup_keep_count === 'string') {
    const n = Number(body.auto_backup_keep_count);
    if (!Number.isFinite(n) || n < 1 || n > 30) {
      res.status(400).json({ error: 'Auto-backup retention count must be between 1 and 30 copies' });
      return;
    }
    body.auto_backup_keep_count = String(Math.round(n));
  }
  if (typeof body.auto_backup_subfolder === 'string') {
    try {
      body.auto_backup_subfolder = sanitizeSubfolder(body.auto_backup_subfolder);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
      return;
    }
  }
  const now = new Date().toISOString();
  const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)');
  runTransaction(() => {
    for (const [k, v] of Object.entries(body)) {
      if (allowedKeys.has(k) && typeof v === 'string') {
        stmt.run(k, v, now);
      }
    }
    logAudit(req.user!.id, req.user!.fullNameAr, 'SETTINGS_UPDATED', 'Settings', 'clinic', 'تحديث إعدادات العيادة والنسخ الاحتياطي والطباعة');
  });
  res.json({ settings: getSettingsMap() });
});

app.get('/api/presets', (_req, res) => {
  const settings = getSettingsMap();
  let parsed: unknown = undefined;
  if (settings.field_presets) {
    try {
      parsed = JSON.parse(settings.field_presets);
    } catch {
      parsed = undefined;
    }
  }
  res.json({ presets: mergePresetsWithDefaults(parsed) });
});

app.put('/api/presets', requireRole(['Admin']), (req: AuthedRequest, res) => {
  const body = req.body as { presets?: unknown };
  if (!body || typeof body !== 'object' || !body.presets || typeof body.presets !== 'object') {
    res.status(400).json({ error: 'Invalid presets payload' });
    return;
  }
  const raw = body.presets as Record<string, unknown>;
  const clean: Record<string, string[]> = {};
  for (const meta of PRESET_CATEGORY_META) {
    const arr = raw[meta.key];
    if (!Array.isArray(arr)) continue;
    const items = arr
      .filter((x): x is string => typeof x === 'string')
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s.length <= 120);
    clean[meta.key] = Array.from(new Set(items)).slice(0, 80);
  }
  const merged = mergePresetsWithDefaults(clean);
  const now = new Date().toISOString();
  db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)').run(
    'field_presets',
    JSON.stringify(merged),
    now,
  );
  logAudit(req.user!.id, req.user!.fullNameAr, 'PRESETS_UPDATED', 'Settings', 'field_presets', 'تحديث القوائم والاختيارات التلقائية للنماذج');
  res.json({ presets: merged });
});

app.get('/api/users', requireRole(['Admin']), (_req, res) => {
  const users = db
    .prepare(
      `SELECT u.id, u.username, u.full_name_ar, u.full_name_en, u.title_ar, u.title_en, u.role_id, u.is_active, u.created_at,
              r.name as role_name, r.label_ar as role_label_ar, r.label_en as role_label_en
       FROM users u JOIN roles r ON r.id = u.role_id
       ORDER BY u.created_at ASC`,
    )
    .all();
  const roles = db.prepare('SELECT id, name, label_ar, label_en, permissions_json FROM roles').all();
  res.json({ users, roles });
});

app.post('/api/users', requireRole(['Admin']), (req: AuthedRequest, res) => {
  const schema = z.object({
    username: z.string().trim().min(3),
    password: z.string().min(8),
    fullNameAr: z.string().min(2),
    fullNameEn: z.string().min(2),
    roleId: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user payload (password min 8 chars)' });
    return;
  }
  const d = parsed.data;
  const id = generateId('usr');
  try {
    db.prepare(
      `INSERT INTO users (id, username, password_hash, full_name_ar, full_name_en, title_ar, title_en, role_id, avatar_url, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, '', '', ?, '', 1, ?)`,
    ).run(id, d.username, hashPassword(d.password), d.fullNameAr, d.fullNameEn, d.roleId, new Date().toISOString());
    logAudit(req.user!.id, req.user!.fullNameAr, 'USER_CREATED', 'User', id, `إنشاء مستخدم جديد: ${d.username}`);
    res.status(201).json({ id });
  } catch {
    res.status(409).json({ error: 'Username already exists' });
  }
});

app.get('/api/audit-logs', (_req, res) => {
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 120').all();
  res.json({ logs });
});

// ======================== BACKUPS & INTEGRITY ========================
app.get('/api/backups', (_req, res) => {
  const settings = getSettingsMap();
  const autoConfig = getAutoBackupConfig();
  res.json({
    backups: listAllBackups(autoConfig.subfolder),
    integrity: runIntegrityCheck(),
    autoConfig,
    settings: {
      lastLocalBackup: settings.last_local_backup || '',
      lastAutoBackup: settings.last_auto_backup || '',
      lastDriveBackup: settings.last_drive_backup || '',
      dbPath: DB_PATH,
      backupsDir: BACKUPS_DIR,
    },
  });
});

app.post('/api/backups/local', (req: AuthedRequest, res) => {
  const info = createLocalBackup();
  logAudit(req.user!.id, req.user!.fullNameAr, 'BACKUP_CREATED', 'Database', info.filename, `إنشاء نسخة احتياطية محلية (${info.filename})`);
  res.status(201).json(info);
});

app.post('/api/backups/run-auto', requireRole(['Admin']), (req: AuthedRequest, res) => {
  const result = createAutoBackupIfDue(true);
  if (result.created && result.filename) {
    logAudit(
      req.user!.id,
      req.user!.fullNameAr,
      'AUTO_BACKUP_CREATED',
      'Database',
      result.relativePath || result.filename,
      `تشغيل نسخة احتياطية تلقائية (${result.relativePath || result.filename}) — حذف ${result.prunedFiles || 0} ملف قديم`,
    );
  }
  res.status(201).json(result);
});

app.get('/api/backups/export-json', (req: AuthedRequest, res) => {
  const snapshot = buildJsonSnapshot();
  const markDrive = req.query.markDrive === 'true';
  if (req.user) {
    if (markDrive) {
      db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)').run(
        'last_drive_backup',
        snapshot.createdAt,
        snapshot.createdAt,
      );
    }
    logAudit(
      req.user.id,
      req.user.fullNameAr,
      'BACKUP_EXPORTED',
      'Database',
      'snapshot.json',
      markDrive ? 'تصدير نسخة احتياطية إلى Google Drive' : 'تصدير نسخة احتياطية JSON للحاسوب',
    );
  }
  res.json(snapshot);
});

app.get('/api/backups/export-db', (req: AuthedRequest, res) => {
  try {
    const { tempPath, downloadName } = createRawDatabaseExportTemp();
    logAudit(req.user!.id, req.user!.fullNameAr, 'DB_EXPORTED', 'Database', downloadName, 'تصدير ملف قاعدة البيانات المحلية SQLite (.db) للحاسوب');
    res.download(tempPath, downloadName, () => {
      try {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      } catch {
        // ignore cleanup errors
      }
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/backups/download', (req, res) => {
  const relPath = typeof req.query.path === 'string' ? req.query.path : '';
  if (!relPath) {
    res.status(400).json({ error: 'Backup path is required' });
    return;
  }
  try {
    const filePath = getLocalBackupPath(relPath);
    res.download(filePath);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/backups/download/:filename', (req, res) => {
  try {
    const filePath = getLocalBackupPath(req.params.filename);
    res.download(filePath);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/backups/restore-json', requireRole(['Admin']), (req: AuthedRequest, res) => {
  try {
    const result = restoreFromJsonSnapshot(req.body);
    logAudit(req.user!.id, req.user!.fullNameAr, 'BACKUP_RESTORED', 'Database', 'snapshot.json', `استعادة نسخة احتياطية (${result.totalRows} سجل عبر ${result.restoredTables} جدول)`);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/backups/restore-local', requireRole(['Admin']), (req: AuthedRequest, res) => {
  const body = req.body as { relativePath?: string };
  const relPath = typeof body?.relativePath === 'string' ? body.relativePath : '';
  if (!relPath) {
    res.status(400).json({ error: 'Backup path is required' });
    return;
  }
  try {
    const filePath = getLocalBackupPath(relPath);
    if (!filePath.endsWith('.json')) {
      res.status(400).json({ error: 'Only .json snapshots can be restored live' });
      return;
    }
    const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const result = restoreFromJsonSnapshot(content);
    logAudit(req.user!.id, req.user!.fullNameAr, 'BACKUP_RESTORED', 'Database', relPath, `استعادة نسخة محلية ${relPath}`);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/backups/restore-local/:filename', requireRole(['Admin']), (req: AuthedRequest, res) => {
  try {
    const filePath = getLocalBackupPath(req.params.filename);
    if (!filePath.endsWith('.json')) {
      res.status(400).json({ error: 'Only .json snapshots can be restored live' });
      return;
    }
    const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const result = restoreFromJsonSnapshot(content);
    logAudit(req.user!.id, req.user!.fullNameAr, 'BACKUP_RESTORED', 'Database', req.params.filename, `استعادة نسخة محلية ${req.params.filename}`);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.delete('/api/backups/local', requireRole(['Admin']), (req: AuthedRequest, res) => {
  const relPath = typeof req.query.path === 'string' ? req.query.path : '';
  if (!relPath) {
    res.status(400).json({ error: 'Backup path is required' });
    return;
  }
  try {
    deleteLocalBackup(relPath);
    logAudit(req.user!.id, req.user!.fullNameAr, 'BACKUP_DELETED', 'Database', relPath, `حذف نسخة محلية ${relPath}`);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.delete('/api/backups/local/:filename', requireRole(['Admin']), (req: AuthedRequest, res) => {
  try {
    deleteLocalBackup(req.params.filename);
    logAudit(req.user!.id, req.user!.fullNameAr, 'BACKUP_DELETED', 'Database', req.params.filename, `حذف نسخة محلية ${req.params.filename}`);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/backups/integrity-check', (_req, res) => {
  res.json(runIntegrityCheck());
});

// ======================== DANGER ZONE: WIPE ENTIRE DATABASE ========================
app.post('/api/database/wipe', requireRole(['Admin']), (req: AuthedRequest, res) => {
  const schema = z.object({
    currentPassword: z.string().min(1),
    confirmText: z.string().trim().min(1),
    preserveLang: z.enum(['ar', 'en']).optional().default('ar'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Password and confirmation phrase are required.' });
    return;
  }
  const { currentPassword, confirmText, preserveLang } = parsed.data;
  const validPhrases = ['DELETE ALL', 'حذف الكل'];
  if (!validPhrases.includes(confirmText.trim().toUpperCase()) && !validPhrases.includes(confirmText.trim())) {
    res.status(400).json({ error: 'Confirmation phrase does not match.' });
    return;
  }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as
    | { password_hash: string }
    | undefined;
  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    res.status(403).json({ error: 'Current admin password is incorrect.' });
    return;
  }

  wipeDatabaseAll(preserveLang);
  res.json({ ok: true, setupRequired: true });
});

// ======================== STRESS TEST & BENCHMARK (ADMIN ONLY) ========================
function getDbSizeMb(): number {
  let bytes = 0;
  for (const suffix of ['', '-wal', '-shm']) {
    const p = DB_PATH + suffix;
    if (fs.existsSync(p)) {
      bytes += fs.statSync(p).size;
    }
  }
  return Number((bytes / (1024 * 1024)).toFixed(2));
}

function getDatabaseCounts() {
  const patients = (db.prepare('SELECT COUNT(*) as cnt FROM patients').get() as { cnt: number }).cnt;
  const invoices = (db.prepare('SELECT COUNT(*) as cnt FROM invoices').get() as { cnt: number }).cnt;
  const prescriptions = (db.prepare('SELECT COUNT(*) as cnt FROM prescriptions').get() as { cnt: number }).cnt;
  const stressPatients = (db.prepare("SELECT COUNT(*) as cnt FROM patients WHERE id LIKE 'st_%'").get() as { cnt: number }).cnt;
  const stressInvoices = (db.prepare("SELECT COUNT(*) as cnt FROM invoices WHERE id LIKE 'st_%'").get() as { cnt: number }).cnt;
  const stressPrescriptions = (db.prepare("SELECT COUNT(*) as cnt FROM prescriptions WHERE id LIKE 'st_%'").get() as { cnt: number }).cnt;
  return {
    patients,
    invoices,
    prescriptions,
    stressPatients,
    stressInvoices,
    stressPrescriptions,
    dbSizeMb: getDbSizeMb(),
  };
}

app.get('/api/database/stats', requireRole(['Admin']), (_req, res) => {
  res.json(getDatabaseCounts());
});

app.post('/api/database/stress-seed', requireRole(['Admin']), (req: AuthedRequest, res) => {
  const schema = z.object({
    count: z.number().int().min(1000).max(100000).optional().default(70000),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Count must be an integer between 1,000 and 100,000.' });
    return;
  }
  const { count } = parsed.data;
  const runTag = `${Date.now().toString(36)}`;
  const nowMs = Date.now();
  const year = new Date().getFullYear();

  const firstNamesF = ['سارة', 'نور', 'ريم', 'لينا', 'مريم', 'دانا', 'هبة', 'تالا', 'جنى', 'فرح', 'راما', 'سلمى'];
  const firstNamesM = ['أحمد', 'محمد', 'خالد', 'عمر', 'يوسف', 'كريم', 'طارق', 'مازن', 'سامر', 'رامي', 'زياد', 'باسل'];
  const lastNames = ['الأحمد', 'الحسن', 'الخطيب', 'السعيد', 'المنصور', 'العلي', 'الرفاعي', 'الشامي', 'النجار', 'قاسم', 'درويش', 'حلبي'];
  const cities = ['دمشق — المزة', 'دمشق — أبو رمانة', 'دمشق — كفرسوسة', 'حلب — الشهباء', 'حمص — الوعر', 'اللاذقية — الكورنيش'];
  const procedures = [
    { desc: 'فحص ومعاينة سريرية', price: 15 },
    { desc: 'حشوة تجميلية ضوئية', price: 80 },
    { desc: 'تنظيف وتلميع الأسنان', price: 40 },
    { desc: 'علاج عصب (سحب جذر)', price: 120 },
    { desc: 'تاج زيركون تجميلي', price: 220 },
    { desc: 'خلع سن بسيط', price: 70 },
  ];
  const statuses: Array<'unpaid' | 'partial' | 'paid'> = ['paid', 'partial', 'unpaid'];
  const rxTypes: Array<'medication' | 'lab' | 'both'> = ['medication', 'lab', 'both'];
  const medSamples = [
    JSON.stringify([{ name: 'Amoxicillin 500mg', dose: 'كبسولة كل 8 ساعات', duration: '7 أيام', notes: 'بعد الطعام' }]),
    JSON.stringify([{ name: 'Ibuprofen 400mg', dose: 'حبة عند اللزوم', duration: '3 أيام', notes: 'بعد الأكل' }]),
    JSON.stringify([{ name: 'Chlorhexidine 0.12% Mouthwash', dose: 'مضمضة مرتين يومياً', duration: '10 أيام', notes: 'بعد التفريش' }]),
  ];
  const labSamples = [
    JSON.stringify([{ name: 'CBC', category: 'Hematology', notes: '' }, { name: 'PT / INR', category: 'Coagulation', notes: 'قبل الإجراء الجراحي' }]),
    JSON.stringify([{ name: 'HbA1c', category: 'Biochemistry', notes: '' }, { name: 'Vitamin D (25-OH)', category: 'Vitamins', notes: '' }]),
    JSON.stringify([{ name: 'CRP', category: 'Inflammation', notes: '' }, { name: 'FBS (Fasting Blood Sugar)', category: 'Biochemistry', notes: 'صائم 8 ساعات' }]),
  ];
  const diagnoses = ['التهاب لثة مزمن', 'تسوس عميق في الرحى الأولى', 'تقييم ما قبل الزرع', 'خراج ذروي حاد', 'متابعة بعد التاج التجميلي'];
  const createdBy = req.user!.fullNameAr || 'Admin';

  const insertPatient = db.prepare(
    `INSERT INTO patients (id, patient_code, full_name, gender, birth_date, phone, address, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertInvoice = db.prepare(
    `INSERT INTO invoices (id, invoice_number, patient_id, doc_type, issue_date, due_date, currency, exchange_rate, items_json, subtotal, discount, total, paid_amount, status, notes, created_by, created_at)
     VALUES (?, ?, ?, 'invoice', ?, '', 'USD', 1, ?, ?, 0, ?, ?, ?, ?, ?, ?)`,
  );
  const insertPrescription = db.prepare(
    `INSERT INTO prescriptions (id, rx_number, patient_id, doctor_name, rx_type, diagnosis, medications_json, lab_tests_json, instructions, issue_date, created_at)
     VALUES (?, ?, ?, 'Dr. Maysam Alhaj Hamdo', ?, ?, ?, ?, ?, ?, ?)`,
  );

  // Pre-build date pool (last 365 days) for zero Date allocations in tight loop
  const datePool: string[] = [];
  const isoPool: string[] = [];
  for (let d = 0; d < 365; d += 1) {
    const dt = new Date(nowMs - d * 86_400_000);
    const iso = dt.toISOString();
    isoPool.push(iso);
    datePool.push(iso.slice(0, 10));
  }

  // Pre-serialize procedure item JSONs
  const itemJsonPool = procedures.map((p) => JSON.stringify([{ description: p.desc, qty: 1, unitPrice: p.price }]));

  const tStart = performance.now();
  let samplePatientId = '';
  let sampleSearchName = '';

  const prevSync = (db.prepare('PRAGMA synchronous').get() as { synchronous: number }).synchronous;
  try {
    db.exec('PRAGMA synchronous = OFF;');
    runTransaction(() => {
      for (let i = 1; i <= count; i += 1) {
        const isFemale = (i & 1) === 0;
        const first = isFemale ? firstNamesF[i % firstNamesF.length] : firstNamesM[i % firstNamesM.length];
        const last = lastNames[(i * 7) % lastNames.length];
        const fullName = `${first} ${last}`;
        const pid = `st_p_${runTag}_${i}`;
        const code = `ST-${runTag.slice(-3).toUpperCase()}-${String(i).padStart(6, '0')}`;
        const birthYear = 1955 + (i % 58);
        const birthMonth = String((i % 12) + 1).padStart(2, '0');
        const birthDay = String((i % 28) + 1).padStart(2, '0');
        const phone = `09${String(10000000 + ((i * 7919) % 89999999))}`;
        const dateIdx = i % 365;
        const issueDate = datePool[dateIdx];
        const createdAt = isoPool[dateIdx];

        if (i === Math.floor(count / 2)) {
          samplePatientId = pid;
          sampleSearchName = `${first} ${last}`;
        }

        insertPatient.run(
          pid,
          code,
          fullName,
          isFemale ? 'female' : 'male',
          `${birthYear}-${birthMonth}-${birthDay}`,
          phone,
          cities[i % cities.length],
          'STRESS_TEST',
          createdAt,
          createdAt,
        );

        const procIdx = i % procedures.length;
        const total = procedures[procIdx].price;
        const st = statuses[i % 3];
        const paid = st === 'paid' ? total : st === 'partial' ? Math.round(total * 0.5) : 0;
        insertInvoice.run(
          `st_i_${runTag}_${i}`,
          `STI-${runTag.slice(-3).toUpperCase()}-${String(i).padStart(6, '0')}`,
          pid,
          issueDate,
          itemJsonPool[procIdx],
          total,
          total,
          paid,
          st,
          'STRESS_TEST',
          createdBy,
          createdAt,
        );

        const rType = rxTypes[i % 3];
        const medsJson = rType === 'lab' ? '[]' : medSamples[i % medSamples.length];
        const labsJson = rType === 'medication' ? '[]' : labSamples[i % labSamples.length];
        insertPrescription.run(
          `st_r_${runTag}_${i}`,
          `STRX-${year}-${runTag.slice(-3).toUpperCase()}-${String(i).padStart(6, '0')}`,
          pid,
          rType,
          diagnoses[i % diagnoses.length],
          medsJson,
          labsJson,
          'الالتزام بالجرعة المحددة ومراجعة العيادة عند الحاجة.',
          issueDate,
          createdAt,
        );
      }
    });
  } finally {
    db.exec(`PRAGMA synchronous = ${prevSync};`);
  }
  const elapsedMs = Math.round(performance.now() - tStart);

  // Run live read/search benchmarks right after seeding
  const tDash = performance.now();
  db.prepare('SELECT COUNT(*) as cnt FROM patients').get();
  db.prepare("SELECT currency, COALESCE(SUM(MAX(0, total - paid_amount)), 0) as rem FROM invoices WHERE status != 'cancelled' GROUP BY currency").all();
  const dashboardQueryMs = Number((performance.now() - tDash).toFixed(2));

  const tList = performance.now();
  db.prepare(
    `SELECT p.*, COALESCE((SELECT SUM(i.total - i.paid_amount) FROM invoices i WHERE i.patient_id = p.id AND i.status != 'cancelled' AND i.currency = 'USD'), 0) as balance_usd
     FROM patients p ORDER BY p.created_at DESC LIMIT 100`,
  ).all();
  const patientListMs = Number((performance.now() - tList).toFixed(2));

  const tSearch = performance.now();
  const like = `%${sampleSearchName || 'سارة'}%`;
  db.prepare('SELECT id, patient_code, full_name, phone FROM patients WHERE full_name LIKE ? OR patient_code LIKE ? OR phone LIKE ? LIMIT 50').all(like, like, like);
  const patientSearchMs = Number((performance.now() - tSearch).toFixed(2));

  const tDossier = performance.now();
  if (samplePatientId) {
    db.prepare('SELECT * FROM patients WHERE id = ?').get(samplePatientId);
    db.prepare('SELECT * FROM invoices WHERE patient_id = ? ORDER BY issue_date DESC').all(samplePatientId);
    db.prepare('SELECT * FROM prescriptions WHERE patient_id = ? ORDER BY issue_date DESC').all(samplePatientId);
  }
  const patientDossierMs = Number((performance.now() - tDossier).toFixed(2));

  const tInv = performance.now();
  db.prepare('SELECT i.*, p.full_name FROM invoices i JOIN patients p ON p.id = i.patient_id ORDER BY i.issue_date DESC, i.created_at DESC LIMIT 150').all();
  const invoiceSummaryMs = Number((performance.now() - tInv).toFixed(2));

  const totalRecords = count * 3;
  const rowsPerSecond = elapsedMs > 0 ? Math.round((totalRecords / elapsedMs) * 1000) : totalRecords;
  const totals = getDatabaseCounts();

  logAudit(
    req.user!.id,
    createdBy,
    'STRESS_TEST_SEED',
    'Database',
    runTag,
    `إضافة ${count.toLocaleString()} مريض + ${count.toLocaleString()} فاتورة + ${count.toLocaleString()} وصفة (${elapsedMs}ms)`,
  );

  res.status(201).json({
    ok: true,
    inserted: {
      patients: count,
      invoices: count,
      prescriptions: count,
      totalRecords,
    },
    elapsedMs,
    rowsPerSecond,
    dbSizeMb: totals.dbSizeMb,
    timings: {
      dashboardQueryMs,
      patientListMs,
      patientSearchMs,
      patientDossierMs,
      invoiceSummaryMs,
    },
    totals,
  });
});

app.post('/api/database/stress-clear', requireRole(['Admin']), (req: AuthedRequest, res) => {
  const tStart = performance.now();
  let deletedPrescriptions = 0;
  let deletedInvoices = 0;
  let deletedPatients = 0;
  runTransaction(() => {
    const r1 = db.prepare("DELETE FROM prescriptions WHERE id LIKE 'st_%'").run();
    const r2 = db.prepare("DELETE FROM invoices WHERE id LIKE 'st_%'").run();
    const r3 = db.prepare("DELETE FROM patients WHERE id LIKE 'st_%'").run();
    deletedPrescriptions = Number(r1.changes || 0);
    deletedInvoices = Number(r2.changes || 0);
    deletedPatients = Number(r3.changes || 0);
  });
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    db.exec('VACUUM;');
  } catch {
    // ignore in restricted modes
  }
  const elapsedMs = Math.round(performance.now() - tStart);
  const totals = getDatabaseCounts();

  logAudit(
    req.user!.id,
    req.user!.fullNameAr || 'Admin',
    'STRESS_TEST_CLEAR',
    'Database',
    null,
    `حذف بيانات الاختبار: ${deletedPatients.toLocaleString()} مريض / ${deletedInvoices.toLocaleString()} فاتورة / ${deletedPrescriptions.toLocaleString()} وصفة (${elapsedMs}ms)`,
  );

  res.json({
    ok: true,
    deleted: {
      patients: deletedPatients,
      invoices: deletedInvoices,
      prescriptions: deletedPrescriptions,
    },
    elapsedMs,
    totals,
  });
});

app.get('/api/system/info', (_req, res) => {
  res.json({
    desktopMode: process.env.ELECTRON_DESKTOP === '1',
    dbPath: DB_PATH,
    backupsDir: BACKUPS_DIR,
    nodeVersion: process.version,
    platform: process.platform,
    appVersion: getSettingsMap().version || '1.3.0',
  });
});

// ======================== VITE / STATIC ========================
async function startServer() {
  const isDesktop = process.env.ELECTRON_DESKTOP === '1';
  const useStatic = process.env.NODE_ENV === 'production' || isDesktop;

  if (useStatic) {
    const distDir = path.resolve(process.env.APP_DIST_DIR?.trim() || path.join(process.cwd(), 'dist'));
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const host = isDesktop ? '127.0.0.1' : '0.0.0.0';
  const listenPort = isDesktop ? Number(process.env.PORT ?? 0) : PORT;

  const server = app.listen(listenPort, host, () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : listenPort;
    console.log(`DR MAYSAM ERP server running on http://${host}:${actualPort}`);
    if (isDesktop) {
      console.log(`READY_PORT=${actualPort}`);
    }
    // Run scheduled auto-backup check on startup and every hour
    const runScheduledCheck = () => {
      try {
        const res = createAutoBackupIfDue(false);
        if (res.created && res.filename) {
          logAudit(
            null,
            'System Scheduler',
            'AUTO_BACKUP_CREATED',
            'Database',
            res.relativePath || res.filename,
            `نسخة احتياطية تلقائية مجدولة (${res.relativePath || res.filename}) — حذف ${res.prunedFiles || 0} ملف قديم`,
          );
          console.log(`[AutoBackup] Created ${res.relativePath}`);
        }
      } catch (err) {
        console.error('[AutoBackup] Failed:', (err as Error).message);
      }
    };
    runScheduledCheck();
    const timer = setInterval(runScheduledCheck, 60 * 60 * 1000);
    timer.unref();
  });

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close(() => {
      closeDatabaseSafely();
      process.exit(0);
    });
    setTimeout(() => {
      closeDatabaseSafely();
      process.exit(0);
    }, 3000).unref();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('message', (msg) => {
    if (msg === 'shutdown') shutdown();
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
