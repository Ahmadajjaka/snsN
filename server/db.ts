import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_FIELD_PRESETS } from '../shared/presets.ts';

export const DATA_DIR = path.resolve(
  process.env.CLINIC_DATA_DIR?.trim() || path.join(process.cwd(), 'data'),
);
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
export const DB_PATH = path.resolve(DATA_DIR, 'clinic.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');

export function closeDatabaseSafely(): void {
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // ignore if already closed or read-only
  }
  try {
    db.close();
  } catch {
    // ignore if already closed
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export function runTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function logAudit(
  userId: string | null,
  userName: string,
  action: string,
  entity: string,
  entityId: string | null,
  details: string,
): void {
  db.prepare(
    `INSERT INTO audit_logs (id, user_id, user_name, action, entity, entity_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(generateId('aud'), userId, userName, action, entity, entityId, details, new Date().toISOString());
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      label_ar TEXT NOT NULL,
      label_en TEXT NOT NULL,
      permissions_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name_ar TEXT NOT NULL,
      full_name_en TEXT NOT NULL,
      title_ar TEXT NOT NULL DEFAULT '',
      title_en TEXT NOT NULL DEFAULT '',
      role_id TEXT NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      drive_email TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (role_id) REFERENCES roles(id)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS patients (
      id TEXT PRIMARY KEY,
      patient_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      gender TEXT NOT NULL CHECK (gender IN ('female', 'male')),
      birth_date TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS medical_histories (
      patient_id TEXT PRIMARY KEY,
      allergies TEXT NOT NULL DEFAULT '',
      medications TEXT NOT NULL DEFAULT '',
      chronic_diseases TEXT NOT NULL DEFAULT '',
      blood_group TEXT NOT NULL DEFAULT '',
      smoking INTEGER NOT NULL DEFAULT 0,
      pregnant INTEGER NOT NULL DEFAULT 0,
      medical_notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS teeth (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      fdi_number INTEGER NOT NULL,
      dentition TEXT NOT NULL CHECK (dentition IN ('permanent', 'deciduous')),
      status TEXT NOT NULL DEFAULT 'healthy',
      surfaces_json TEXT NOT NULL DEFAULT '{}',
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      UNIQUE (patient_id, fdi_number),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dental_conditions (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      fdi_number INTEGER NOT NULL,
      surface TEXT NOT NULL DEFAULT 'whole',
      condition_type TEXT NOT NULL,
      procedure_label TEXT NOT NULL DEFAULT '',
      doctor_id TEXT,
      doctor_name TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      recorded_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS treatment_catalog (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      default_price_usd REAL NOT NULL,
      duration_min INTEGER NOT NULL DEFAULT 30,
      description TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      doctor_id TEXT,
      doctor_name TEXT NOT NULL DEFAULT '',
      treatment_type TEXT NOT NULL,
      start_datetime TEXT NOT NULL,
      duration_min INTEGER NOT NULL DEFAULT 30,
      status TEXT NOT NULL CHECK (status IN ('Scheduled','Confirmed','Arrived','In Treatment','Completed','Cancelled','No Show')),
      room TEXT NOT NULL DEFAULT 'Room 1',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS treatments (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      doctor_id TEXT,
      doctor_name TEXT NOT NULL DEFAULT '',
      catalog_id TEXT,
      procedure_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      fdi_number INTEGER,
      price REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD','EUR','SYP')),
      exchange_rate REAL NOT NULL DEFAULT 1,
      duration_min INTEGER NOT NULL DEFAULT 30,
      status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('planned','in_progress','completed','cancelled')),
      treatment_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS treatment_plans (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      doctor_id TEXT,
      doctor_name TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      diagnosis TEXT NOT NULL DEFAULT '',
      target_teeth TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD','EUR','SYP')),
      total_cost REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft','active','completed','cancelled')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS treatment_sessions (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL,
      session_order INTEGER NOT NULL DEFAULT 1,
      procedure_name TEXT NOT NULL,
      fdi_number INTEGER,
      cost REAL NOT NULL DEFAULT 0,
      scheduled_date TEXT NOT NULL DEFAULT '',
      completed_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','scheduled','completed','cancelled')),
      notes TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (plan_id) REFERENCES treatment_plans(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_number TEXT NOT NULL UNIQUE,
      patient_id TEXT NOT NULL,
      doc_type TEXT NOT NULL DEFAULT 'invoice' CHECK (doc_type IN ('invoice','estimate','statement')),
      issue_date TEXT NOT NULL,
      due_date TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD','EUR','SYP')),
      exchange_rate REAL NOT NULL DEFAULT 1,
      items_json TEXT NOT NULL,
      subtotal REAL NOT NULL,
      discount REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      paid_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid','partial','paid','cancelled')),
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      receipt_number TEXT NOT NULL UNIQUE,
      invoice_id TEXT,
      patient_id TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD','EUR','SYP')),
      exchange_rate REAL NOT NULL DEFAULT 1,
      amount_usd REAL NOT NULL,
      method TEXT NOT NULL DEFAULT 'cash' CHECK (method IN ('cash','card','transfer')),
      payment_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      received_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE SET NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      expense_number TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      supplier_name TEXT NOT NULL DEFAULT '',
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD','EUR','SYP')),
      exchange_rate REAL NOT NULL DEFAULT 1,
      amount_usd REAL NOT NULL,
      expense_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cashbox_transactions (
      id TEXT PRIMARY KEY,
      tx_type TEXT NOT NULL CHECK (tx_type IN ('income','expense','adjustment')),
      ref_type TEXT NOT NULL DEFAULT 'manual',
      ref_id TEXT,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD','EUR','SYP')),
      amount_usd REAL NOT NULL,
      tx_date TEXT NOT NULL,
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      contact_person TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id TEXT PRIMARY KEY,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      supplier_id TEXT,
      quantity INTEGER NOT NULL DEFAULT 0,
      min_threshold INTEGER NOT NULL DEFAULT 10,
      unit TEXT NOT NULL DEFAULT 'unit',
      unit_cost_usd REAL NOT NULL DEFAULT 0,
      expiry_date TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('panoramic','periapical','bitewing','intraoral','before','after','pdf','document')),
      title TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      url TEXT NOT NULL,
      fdi_number INTEGER,
      taken_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      uploaded_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS prescriptions (
      id TEXT PRIMARY KEY,
      rx_number TEXT NOT NULL UNIQUE,
      patient_id TEXT NOT NULL,
      doctor_name TEXT NOT NULL,
      rx_type TEXT NOT NULL DEFAULT 'medication',
      diagnosis TEXT NOT NULL DEFAULT '',
      medications_json TEXT NOT NULL,
      lab_tests_json TEXT NOT NULL DEFAULT '[]',
      instructions TEXT NOT NULL DEFAULT '',
      issue_date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      user_name TEXT NOT NULL,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lab_orders (
      id TEXT PRIMARY KEY,
      lab_order_number TEXT NOT NULL UNIQUE,
      patient_id TEXT NOT NULL,
      lab_name TEXT NOT NULL,
      work_type TEXT NOT NULL,
      tooth_fdi TEXT NOT NULL DEFAULT '',
      shade TEXT NOT NULL DEFAULT '',
      sent_date TEXT NOT NULL,
      due_date TEXT NOT NULL DEFAULT '',
      received_date TEXT NOT NULL DEFAULT '',
      fitted_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('ordered','sent','in_lab','received','try_in','fitted','remake','cancelled')),
      cost REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD','EUR','SYP')),
      cost_usd REAL NOT NULL DEFAULT 0,
      expense_id TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS consent_forms (
      id TEXT PRIMARY KEY,
      consent_number TEXT NOT NULL UNIQUE,
      patient_id TEXT NOT NULL,
      template_key TEXT NOT NULL DEFAULT 'general',
      title TEXT NOT NULL,
      procedure_label TEXT NOT NULL DEFAULT '',
      clauses_json TEXT NOT NULL,
      tooth_ref TEXT NOT NULL DEFAULT '',
      extra_notes TEXT NOT NULL DEFAULT '',
      issue_date TEXT NOT NULL,
      doctor_name TEXT NOT NULL DEFAULT '',
      patient_signature_data TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS plan_installments (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      installment_order INTEGER NOT NULL DEFAULT 1,
      due_date TEXT NOT NULL,
      amount REAL NOT NULL,
      paid_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','partial','paid')),
      payment_id TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (plan_id) REFERENCES treatment_plans(id) ON DELETE CASCADE,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(start_datetime);
    CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments(patient_id);
    CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);
    CREATE INDEX IF NOT EXISTS idx_treatments_patient ON treatments(patient_id);
    CREATE INDEX IF NOT EXISTS idx_treatments_date ON treatments(treatment_date DESC, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_plans_created ON treatment_plans(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_invoices_patient ON invoices(patient_id);
    CREATE INDEX IF NOT EXISTS idx_payments_patient ON payments(patient_id);
    CREATE INDEX IF NOT EXISTS idx_conditions_patient ON dental_conditions(patient_id);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_patients_created ON patients(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_patients_name ON patients(full_name);
    CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(phone);
    CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(issue_date DESC, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
    CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(payment_date DESC, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_prescriptions_patient ON prescriptions(patient_id);
    CREATE INDEX IF NOT EXISTS idx_prescriptions_date ON prescriptions(issue_date DESC);
    CREATE INDEX IF NOT EXISTS idx_lab_orders_patient ON lab_orders(patient_id);
    CREATE INDEX IF NOT EXISTS idx_lab_orders_status ON lab_orders(status);
    CREATE INDEX IF NOT EXISTS idx_lab_orders_due ON lab_orders(due_date);
    CREATE INDEX IF NOT EXISTS idx_consents_patient ON consent_forms(patient_id);
    CREATE INDEX IF NOT EXISTS idx_installments_plan ON plan_installments(plan_id);
    CREATE INDEX IF NOT EXISTS idx_installments_due ON plan_installments(due_date);
  `);
}

const DEFAULT_TREATMENT_CATALOG: Array<[string, string, string, string, string, number, number, string]> = [
  ['cat_exam', 'EXAM-01', 'Examination', 'فحص وتشخيص شامل', 'Comprehensive Exam', 30, 15, 'فحص سريري شامل مع خطة علاج أولية'],
  ['cat_scale', 'PREV-01', 'Scaling', 'تنظيف وتلميع الأسنان', 'Scaling & Polishing', 40, 30, 'إزالة الجير والتصبغات وتلميع المينا'],
  ['cat_comp', 'REST-01', 'Filling', 'حشوة تجميلية ضوئية', 'Composite Filling', 80, 45, 'ترميم نانو كومبوزيت بلون السن'],
  ['cat_endo', 'ENDO-01', 'Root Canal', 'علاج عصب (سحب جذر)', 'Root Canal Therapy', 120, 90, 'تنظيف وتوسيع وحشو القنوات الجذرية'],
  ['cat_ext', 'SURG-01', 'Extraction', 'خلع سن بسيط', 'Simple Extraction', 70, 30, 'خلع سن مع تخدير موضعي وتعليمات العناية'],
  ['cat_crown', 'PROS-01', 'Crown', 'تاج زيركون تجميلي', 'Zirconia Crown', 220, 60, 'تاج زيركون عالي الشفافية والمتانة'],
  ['cat_bridge', 'PROS-02', 'Bridge', 'جسر خزفي (3 وحدات)', 'Ceramic Bridge (3 Units)', 540, 90, 'تعويض سن مفقود بجسر ثابت'],
  ['cat_implant', 'IMPL-01', 'Implant', 'زراعة سن تيتانيوم', 'Titanium Dental Implant', 680, 90, 'غرسة تيتانيوم مع الدعامة'],
  ['cat_veneer', 'COSM-01', 'Cosmetic', 'عدسة فينير إيماكس', 'E-Max Veneer', 290, 60, 'ابتسامة طبيعية متناغمة'],
  ['cat_whiten', 'WHIT-01', 'Whitening', 'تبييض ليزري بالعيادة', 'In-Office Laser Whitening', 180, 60, 'تفتيح الأسنان عدة درجات بأمان'],
  ['cat_perio', 'PERI-01', 'Periodontics', 'علاج لثة وتجريف عميق', 'Deep Periodontal Care', 95, 45, 'تنظيف تحت اللثة ومعالجة الالتهاب'],
  ['cat_pedo', 'PEDO-01', 'Pediatric', 'حشوة وتطبيق فلورايد أطفال', 'Pediatric Restoration & Fluoride', 45, 30, 'رعاية لطيفة لأسنان الأطفال اللبنية'],
];

function buildDefaultSettings(defaultLang: 'ar' | 'en' = 'ar'): Record<string, string> {
  return {
    clinic_name_ar: 'عيادة د. ميسم لطب وتجميل الأسنان',
    clinic_name_en: 'DR MAYSAM Dental Clinic',
    tagline: 'Where Beauty Meets Dentistry',
    phone: '',
    email: '',
    address_ar: '',
    address_en: '',
    default_language: defaultLang,
    default_currency: 'USD',
    rate_usd: '1',
    rate_eur: '0.92',
    rate_syp: '11500',
    default_print_format: 'A4',
    version: '2.0.0',
    license_note: 'Local Enterprise Edition',
    google_drive_folder_name: 'DR MAYSAM Backups',
    visit_threshold_days: '20',
    consultation_price_usd: '15',
    followup_price_usd: '0',
    auto_backup_enabled: 'true',
    auto_backup_interval_days: '7',
    auto_backup_keep_count: '3',
    auto_backup_subfolder: 'auto',
    last_auto_backup: '',
    last_local_backup: '',
    last_drive_backup: '',
    field_presets: JSON.stringify(DEFAULT_FIELD_PRESETS),
  };
}

function seedRolesAndCatalog(defaultLang: 'ar' | 'en' = 'ar'): void {
  const now = new Date().toISOString();
  const insertRole = db.prepare(
    'INSERT OR IGNORE INTO roles (id, name, label_ar, label_en, permissions_json) VALUES (?, ?, ?, ?, ?)',
  );
  insertRole.run('role_admin', 'Admin', 'مدير النظام / طبيبة رئيسية', 'Admin / Lead Dentist', JSON.stringify(['*']));
  insertRole.run(
    'role_doctor',
    'Doctor',
    'طبيب أسنان',
    'Doctor',
    JSON.stringify(['dashboard', 'patients', 'appointments', 'odontogram', 'treatments', 'plans', 'imaging', 'prescriptions', 'reports_clinical']),
  );
  insertRole.run(
    'role_reception',
    'Receptionist',
    'موظف استقبال',
    'Receptionist',
    JSON.stringify(['dashboard', 'patients', 'appointments', 'invoices_view', 'payments_create']),
  );
  insertRole.run(
    'role_accountant',
    'Accountant',
    'محاسب مالي',
    'Accountant',
    JSON.stringify(['dashboard', 'patients_view', 'finance', 'inventory', 'reports']),
  );

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)');
  const defaults = buildDefaultSettings(defaultLang);
  for (const [k, v] of Object.entries(defaults)) {
    insertSetting.run(k, v, now);
  }

  const catCount = db.prepare('SELECT COUNT(*) as cnt FROM treatment_catalog').get() as { cnt: number };
  if (catCount.cnt === 0) {
    const insertCat = db.prepare(
      `INSERT INTO treatment_catalog (id, code, category, name_ar, name_en, default_price_usd, duration_min, description, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    );
    for (const c of DEFAULT_TREATMENT_CATALOG) insertCat.run(...c);
  }
}

export function seedIfEmpty(): void {
  const roleCount = db.prepare('SELECT COUNT(*) as cnt FROM roles').get() as { cnt: number };
  if (roleCount.cnt > 0) return;

  runTransaction(() => {
    seedRolesAndCatalog('ar');
  });
}

export function getUserCount(): number {
  const row = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  return row.cnt;
}

export function wipeDatabaseAll(preserveLang: 'ar' | 'en' = 'ar'): void {
  runTransaction(() => {
    db.exec('DELETE FROM sessions;');
    db.exec('DELETE FROM audit_logs;');
    db.exec('DELETE FROM prescriptions;');
    db.exec('DELETE FROM attachments;');
    db.exec('DELETE FROM inventory_items;');
    db.exec('DELETE FROM suppliers;');
    db.exec('DELETE FROM cashbox_transactions;');
    db.exec('DELETE FROM expenses;');
    db.exec('DELETE FROM payments;');
    db.exec('DELETE FROM plan_installments;');
    db.exec('DELETE FROM consent_forms;');
    db.exec('DELETE FROM lab_orders;');
    db.exec('DELETE FROM invoices;');
    db.exec('DELETE FROM treatment_sessions;');
    db.exec('DELETE FROM treatment_plans;');
    db.exec('DELETE FROM treatments;');
    db.exec('DELETE FROM appointments;');
    db.exec('DELETE FROM dental_conditions;');
    db.exec('DELETE FROM teeth;');
    db.exec('DELETE FROM medical_histories;');
    db.exec('DELETE FROM patients;');
    db.exec('DELETE FROM users;');
    db.exec('DELETE FROM settings;');
    seedRolesAndCatalog(preserveLang);
  });
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // ignore checkpoint errors in restricted modes
  }
}

export function initializeDatabase(): { tables: number; integrity: string } {
  initSchema();
  // Idempotent migration for existing databases
  try {
    db.exec("ALTER TABLE users ADD COLUMN drive_email TEXT NOT NULL DEFAULT '';");
  } catch {
    // Column already exists
  }
  try {
    db.exec("ALTER TABLE prescriptions ADD COLUMN rx_type TEXT NOT NULL DEFAULT 'medication';");
  } catch {
    // Column already exists
  }
  try {
    db.exec("ALTER TABLE prescriptions ADD COLUMN lab_tests_json TEXT NOT NULL DEFAULT '[]';");
  } catch {
    // Column already exists
  }
  seedIfEmpty();
  // Ensure required roles and default settings exist without overwriting user choices
  const now = new Date().toISOString();
  const insertDefaultSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)');
  const newDefaults: Record<string, string> = {
    visit_threshold_days: '20',
    consultation_price_usd: '15',
    followup_price_usd: '0',
    auto_backup_enabled: 'true',
    auto_backup_interval_days: '7',
    auto_backup_keep_count: '3',
    auto_backup_subfolder: 'auto',
    last_auto_backup: '',
    field_presets: JSON.stringify(DEFAULT_FIELD_PRESETS),
  };
  for (const [k, v] of Object.entries(newDefaults)) {
    insertDefaultSetting.run(k, v, now);
  }
  const tableRow = db
    .prepare("SELECT COUNT(*) as cnt FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    .get() as { cnt: number };
  const integrityRow = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
  return {
    tables: tableRow.cnt,
    integrity: integrityRow.integrity_check,
  };
}
