export type Lang = 'ar' | 'en';
export type CurrencyCode = 'USD' | 'EUR' | 'SYP';
export type NavModule =
  | 'dashboard'
  | 'patients'
  | 'appointments'
  | 'odontogram'
  | 'treatments'
  | 'plans'
  | 'lab_orders'
  | 'prescriptions'
  | 'finance'
  | 'inventory'
  | 'reports'
  | 'settings';

export type AppointmentStatus =
  | 'Scheduled'
  | 'Confirmed'
  | 'Arrived'
  | 'In Treatment'
  | 'Completed'
  | 'Cancelled'
  | 'No Show';

export type ToothCondition =
  | 'healthy'
  | 'caries'
  | 'filling'
  | 'crown'
  | 'bridge'
  | 'implant'
  | 'root_canal'
  | 'extraction'
  | 'missing'
  | 'periodontal';

export interface AuthUser {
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
  driveEmail?: string;
}

export interface Patient {
  id: string;
  patient_code: string;
  full_name: string;
  gender: 'female' | 'male';
  birth_date: string;
  phone: string;
  address: string;
  avatar_url: string;
  notes: string;
  created_at: string;
  updated_at: string;
  balance_usd?: number;
  last_visit?: string | null;
  allergies?: string;
}

export interface VisitClassification {
  patientId: string;
  targetDate: string;
  lastVisitDate: string | null;
  daysSinceLastVisit: number | null;
  thresholdDays: number;
  visitType: 'consultation' | 'followup';
  labelAr: string;
  labelEn: string;
  suggestedPriceUsd: number;
  consultationPriceUsd: number;
  followupPriceUsd: number;
  isFirstVisit: boolean;
}

export interface MedicalHistory {
  patient_id: string;
  allergies: string;
  medications: string;
  chronic_diseases: string;
  blood_group: string;
  smoking: number;
  pregnant: number;
  medical_notes: string;
  updated_at: string;
}

export interface ToothRecord {
  id: string;
  patient_id: string;
  fdi_number: number;
  dentition: 'permanent' | 'deciduous';
  status: ToothCondition;
  surfaces_json: string;
  notes: string;
  updated_at: string;
}

export interface DentalConditionEntry {
  id: string;
  patient_id: string;
  fdi_number: number;
  surface: string;
  condition_type: ToothCondition;
  procedure_label: string;
  doctor_name: string;
  notes: string;
  recorded_at: string;
}

export interface Appointment {
  id: string;
  patient_id: string;
  patient_name?: string;
  patient_code?: string;
  patient_phone?: string;
  doctor_name: string;
  treatment_type: string;
  start_datetime: string;
  duration_min: number;
  status: AppointmentStatus;
  room: string;
  notes: string;
}

export interface CatalogItem {
  id: string;
  code: string;
  category: string;
  name_ar: string;
  name_en: string;
  default_price_usd: number;
  duration_min: number;
  description: string;
}

export interface Treatment {
  id: string;
  patient_id: string;
  patient_name?: string;
  patient_code?: string;
  doctor_name: string;
  procedure_name: string;
  category: string;
  fdi_number: number | null;
  price: number;
  currency: CurrencyCode;
  duration_min: number;
  status: 'planned' | 'in_progress' | 'completed' | 'cancelled';
  treatment_date: string;
  notes: string;
}

export interface PlanSession {
  id: string;
  plan_id: string;
  session_order: number;
  procedure_name: string;
  fdi_number: number | null;
  cost: number;
  scheduled_date: string;
  completed_date: string;
  status: 'pending' | 'scheduled' | 'completed' | 'cancelled';
  notes: string;
}

export interface PlanInstallment {
  id: string;
  plan_id: string;
  patient_id: string;
  installment_order: number;
  due_date: string;
  amount: number;
  paid_amount: number;
  status: 'pending' | 'partial' | 'paid';
  payment_id: string | null;
  notes: string;
}

export interface TreatmentPlan {
  id: string;
  patient_id: string;
  patient_name?: string;
  patient_code?: string;
  patient_phone?: string;
  doctor_name: string;
  title: string;
  diagnosis: string;
  target_teeth: string;
  currency: CurrencyCode;
  total_cost: number;
  paid_amount: number;
  status: 'draft' | 'active' | 'completed' | 'cancelled';
  created_at: string;
  sessions: PlanSession[];
  installments?: PlanInstallment[];
}

export type LabOrderStatus =
  | 'ordered'
  | 'sent'
  | 'in_lab'
  | 'received'
  | 'try_in'
  | 'fitted'
  | 'remake'
  | 'cancelled';

export interface LabOrder {
  id: string;
  lab_order_number: string;
  patient_id: string;
  patient_name?: string;
  patient_code?: string;
  patient_phone?: string;
  lab_name: string;
  work_type: string;
  tooth_fdi: string;
  shade: string;
  sent_date: string;
  due_date: string;
  received_date: string;
  fitted_date: string;
  status: LabOrderStatus;
  cost: number;
  currency: CurrencyCode;
  cost_usd: number;
  expense_id: string | null;
  notes: string;
  created_by: string;
  created_at: string;
}

export interface ConsentFormRecord {
  id: string;
  consent_number: string;
  patient_id: string;
  patient_name?: string;
  patient_code?: string;
  patient_phone?: string;
  template_key: string;
  title: string;
  procedure_label: string;
  clauses_json: string;
  tooth_ref: string;
  extra_notes: string;
  issue_date: string;
  doctor_name: string;
  patient_signature_data: string;
  created_by: string;
  created_at: string;
}

export interface InvoiceItem {
  description: string;
  fdi?: number | null;
  qty: number;
  unitPrice: number;
}

export interface Invoice {
  id: string;
  invoice_number: string;
  patient_id: string;
  patient_name?: string;
  patient_code?: string;
  patient_phone?: string;
  doc_type: 'invoice' | 'estimate' | 'statement';
  issue_date: string;
  due_date: string;
  currency: CurrencyCode;
  items_json: string;
  subtotal: number;
  discount: number;
  total: number;
  paid_amount: number;
  status: 'unpaid' | 'partial' | 'paid' | 'cancelled';
  notes: string;
  created_by: string;
}

export interface Payment {
  id: string;
  receipt_number: string;
  invoice_id: string | null;
  invoice_number?: string | null;
  patient_id: string;
  patient_name?: string;
  patient_code?: string;
  amount: number;
  currency: CurrencyCode;
  amount_usd: number;
  method: 'cash' | 'card' | 'transfer';
  payment_date: string;
  notes: string;
  received_by: string;
}

export interface Expense {
  id: string;
  expense_number: string;
  category: string;
  description: string;
  supplier_name: string;
  amount: number;
  currency: CurrencyCode;
  amount_usd: number;
  expense_date: string;
  notes: string;
  created_by: string;
}

export interface CashboxTx {
  id: string;
  tx_type: 'income' | 'expense' | 'adjustment';
  description: string;
  amount: number;
  currency: CurrencyCode;
  amount_usd: number;
  tx_date: string;
  created_by: string;
}

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  supplier_id: string | null;
  supplier_name?: string | null;
  quantity: number;
  min_threshold: number;
  unit: string;
  unit_cost_usd: number;
  expiry_date: string;
  notes: string;
}

export interface Supplier {
  id: string;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
}

export interface Attachment {
  id: string;
  patient_id: string;
  category: 'panoramic' | 'periapical' | 'bitewing' | 'intraoral' | 'before' | 'after' | 'pdf' | 'document';
  title: string;
  file_name: string;
  mime_type: string;
  url: string;
  fdi_number: number | null;
  taken_date: string;
  notes: string;
  uploaded_by: string;
}

export interface PrescriptionMedication {
  name: string;
  dose: string;
  duration: string;
  notes?: string;
}

export interface PrescriptionLabTest {
  name: string;
  category?: string;
  notes?: string;
}

export interface Prescription {
  id: string;
  rx_number: string;
  patient_id: string;
  patient_name?: string;
  patient_code?: string;
  patient_phone?: string;
  patient_birth_date?: string;
  patient_gender?: 'female' | 'male';
  doctor_name: string;
  rx_type?: 'medication' | 'lab' | 'both';
  diagnosis: string;
  medications_json: string;
  lab_tests_json?: string;
  instructions: string;
  issue_date: string;
}

export interface AuditLog {
  id: string;
  user_name: string;
  action: string;
  entity: string;
  entity_id: string | null;
  details: string;
  created_at: string;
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

export interface OdontogramReportData {
  patient: Patient;
  medicalHistory: MedicalHistory | null;
  teeth: ToothRecord[];
  conditions: DentalConditionEntry[];
  treatments: Treatment[];
  plans: TreatmentPlan[];
  doctorName?: string;
  includeDeciduous?: boolean;
  generatedAt?: string;
}

export type PrintDocPayload =
  | { kind: 'invoice'; invoice: Invoice; patientName: string; patientCode: string; patientPhone: string }
  | { kind: 'receipt'; payment: Payment; patientName: string; patientCode: string }
  | {
      kind: 'prescription';
      prescription: Prescription;
      patientName: string;
      patientCode: string;
      patientPhone?: string;
      patientAge?: number | null;
      patientGender?: 'female' | 'male';
    }
  | { kind: 'statement'; patientName: string; patientCode: string; invoices: Invoice[]; payments: Payment[] }
  | {
      kind: 'consent';
      consentNumber?: string;
      title: string;
      procedureLabel: string;
      clauses: string[];
      toothRef?: string;
      extraNotes?: string;
      issueDate: string;
      doctorName: string;
      patientName: string;
      patientCode?: string;
      patientPhone?: string;
      patientAge?: number | null;
      patientGender?: 'female' | 'male' | '';
      patientSignatureData?: string;
    }
  | { kind: 'odontogram'; report: OdontogramReportData };
