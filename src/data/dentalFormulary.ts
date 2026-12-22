export type DrugCategoryKey =
  | 'all'
  | 'antibiotics'
  | 'analgesics'
  | 'corticosteroids'
  | 'mouthwashes'
  | 'topical'
  | 'gastro';

export interface FormularyDrug {
  id: string;
  name: string;
  category: Exclude<DrugCategoryKey, 'all'>;
  defaultDose: string;
  defaultDuration: string;
  defaultNotesAr: string;
  defaultNotesEn: string;
}

export type LabCategoryKey =
  | 'all'
  | 'hematology'
  | 'coagulation'
  | 'biochemistry'
  | 'vitamins'
  | 'inflammation'
  | 'serology'
  | 'imaging';

export interface FormularyLabTest {
  id: string;
  name: string;
  category: Exclude<LabCategoryKey, 'all'>;
  categoryLabelEn: string;
  categoryLabelAr: string;
  defaultNotesAr: string;
  defaultNotesEn: string;
}

export const DRUG_CATEGORIES: Array<{ key: DrugCategoryKey; ar: string; en: string }> = [
  { key: 'all', ar: 'الكل', en: 'All' },
  { key: 'antibiotics', ar: 'المضادات الحيوية', en: 'Antibiotics' },
  { key: 'analgesics', ar: 'المسكنات ومضادات الالتهاب', en: 'Analgesics' },
  { key: 'corticosteroids', ar: 'مضادات الوذمة', en: 'Corticosteroids' },
  { key: 'mouthwashes', ar: 'الغسولات والمطهرات', en: 'Mouthwashes' },
  { key: 'topical', ar: 'موضعية وفطرية', en: 'Topical & Antifungal' },
  { key: 'gastro', ar: 'وقاية معوية', en: 'Gastroprotection' },
];

export const DENTAL_DRUG_CATALOG: FormularyDrug[] = [
  // Antibiotics
  {
    id: 'amox_500',
    name: 'Amoxicillin 500mg Caps',
    category: 'antibiotics',
    defaultDose: '1 capsule every 8 hours',
    defaultDuration: '7 days',
    defaultNotesAr: 'بعد الطعام مع إكمال الكورس كاملاً',
    defaultNotesEn: 'Take after meals; complete full course',
  },
  {
    id: 'augmentin_1g',
    name: 'Amoxicillin / Clavulanic Acid 1g Tabs',
    category: 'antibiotics',
    defaultDose: '1 tablet every 12 hours',
    defaultDuration: '7 days',
    defaultNotesAr: 'مع الطعام لتقليل اضطراب المعدة',
    defaultNotesEn: 'Take with meals to minimize GI upset',
  },
  {
    id: 'clinda_300',
    name: 'Clindamycin 300mg Caps',
    category: 'antibiotics',
    defaultDose: '1 capsule every 8 hours',
    defaultDuration: '7 days',
    defaultNotesAr: 'بديل آمن عند الحساسية للبنسلين — مع كوب ماء كامل',
    defaultNotesEn: 'Penicillin-allergy alternative; take with full glass of water',
  },
  {
    id: 'metro_500',
    name: 'Metronidazole 500mg Tabs',
    category: 'antibiotics',
    defaultDose: '1 tablet every 8 hours',
    defaultDuration: '5 days',
    defaultNotesAr: 'بعد الطعام — يمنع تناول الكحول أثناء العلاج',
    defaultNotesEn: 'Take after meals; avoid alcohol during therapy',
  },
  {
    id: 'azithro_500',
    name: 'Azithromycin 500mg Tabs',
    category: 'antibiotics',
    defaultDose: '1 tablet once daily',
    defaultDuration: '3 days',
    defaultNotesAr: 'في نفس الوقت يومياً',
    defaultNotesEn: 'Take once daily at the same time',
  },
  {
    id: 'rodogyl',
    name: 'Spiramycin 1.5M IU / Metronidazole 250mg',
    category: 'antibiotics',
    defaultDose: '2 tablets twice daily',
    defaultDuration: '6 days',
    defaultNotesAr: 'أثناء الوجبات الرئيسية',
    defaultNotesEn: 'Take during main meals',
  },

  // Analgesics & Anti-Inflammatories
  {
    id: 'ibu_400',
    name: 'Ibuprofen 400mg Tabs',
    category: 'analgesics',
    defaultDose: '1 tablet every 8 hours PRN',
    defaultDuration: '4 days',
    defaultNotesAr: 'بعد الطعام عند الألم',
    defaultNotesEn: 'Take after food as needed for pain',
  },
  {
    id: 'ibu_600',
    name: 'Ibuprofen 600mg Tabs',
    category: 'analgesics',
    defaultDose: '1 tablet every 8 hours PRN',
    defaultDuration: '3–5 days',
    defaultNotesAr: 'بعد الأكل — يتجنب في حال القرحة الهضمية',
    defaultNotesEn: 'Take after meals; avoid with active peptic ulcer',
  },
  {
    id: 'para_500',
    name: 'Paracetamol 500mg Tabs',
    category: 'analgesics',
    defaultDose: '1–2 tablets every 6–8 hours PRN',
    defaultDuration: '5 days',
    defaultNotesAr: 'لا يتجاوز 4 غرام يومياً',
    defaultNotesEn: 'Max 4g per 24 hours',
  },
  {
    id: 'cataflam_50',
    name: 'Diclofenac Potassium 50mg Tabs',
    category: 'analgesics',
    defaultDose: '1 tablet every 8–12 hours PRN',
    defaultDuration: '3 days',
    defaultNotesAr: 'بعد الطعام مباشرة',
    defaultNotesEn: 'Take immediately after food',
  },
  {
    id: 'dexketo_25',
    name: 'Dexketoprofen 25mg Tabs',
    category: 'analgesics',
    defaultDose: '1 tablet every 8 hours PRN',
    defaultDuration: '3 days',
    defaultNotesAr: 'للألم السني الحاد — بعد الأكل',
    defaultNotesEn: 'For acute dental pain; take after meals',
  },
  {
    id: 'meloxicam_15',
    name: 'Meloxicam 15mg Tabs',
    category: 'analgesics',
    defaultDose: '1 tablet once daily',
    defaultDuration: '5 days',
    defaultNotesAr: 'بعد الوجبة الرئيسية',
    defaultNotesEn: 'Take once daily after the main meal',
  },

  // Corticosteroids
  {
    id: 'dexa_05',
    name: 'Dexamethasone 0.5mg Tabs',
    category: 'corticosteroids',
    defaultDose: '1 tablet twice daily',
    defaultDuration: '3 days',
    defaultNotesAr: 'لتقليل التورم بعد الجراحة — بعد الطعام',
    defaultNotesEn: 'Post-surgical swelling control; take after meals',
  },
  {
    id: 'pred_20',
    name: 'Prednisolone 20mg Tabs',
    category: 'corticosteroids',
    defaultDose: '1 tablet once daily in morning',
    defaultDuration: '3 days',
    defaultNotesAr: 'صباحاً بعد الفطور',
    defaultNotesEn: 'Take in the morning after breakfast',
  },

  // Mouthwashes & Antiseptics
  {
    id: 'chx_012',
    name: 'Chlorhexidine Gluconate 0.12% Mouthwash',
    category: 'mouthwashes',
    defaultDose: 'Rinse 15ml twice daily (30 sec)',
    defaultDuration: '10 days',
    defaultNotesAr: 'بعد التفريش بـ 30 دقيقة — عدم الأكل أو الشرب لمدة نصف ساعة',
    defaultNotesEn: 'Rinse 30 min after brushing; do not eat/drink for 30 min',
  },
  {
    id: 'chx_02',
    name: 'Chlorhexidine Gluconate 0.2% Mouthwash',
    category: 'mouthwashes',
    defaultDose: 'Rinse 10ml twice daily',
    defaultDuration: '7 days',
    defaultNotesAr: 'غسول مطهر بعد الجراحة أو القلع (بعد 24 ساعة)',
    defaultNotesEn: 'Start 24h after extraction/surgery',
  },
  {
    id: 'povidone_gargle',
    name: 'Povidone-Iodine 1% Oral Gargle',
    category: 'mouthwashes',
    defaultDose: 'Gargle 15ml twice daily',
    defaultDuration: '7 days',
    defaultNotesAr: 'لا يُبلع — يتجنب عند أمراض الغدة الدرقية أو حساسية اليود',
    defaultNotesEn: 'Do not swallow; avoid with iodine allergy/thyroid issues',
  },

  // Topical & Antifungal
  {
    id: 'nystatin_susp',
    name: 'Nystatin 100,000 IU/ml Oral Suspension',
    category: 'topical',
    defaultDose: '4ml swish & swallow 4 times daily',
    defaultDuration: '10 days',
    defaultNotesAr: 'إبقاء المحلول في الفم لدقيقة قبل البلع',
    defaultNotesEn: 'Hold in mouth 1 min before swallowing',
  },
  {
    id: 'miconazole_gel',
    name: 'Miconazole 2% Oral Gel',
    category: 'topical',
    defaultDose: 'Apply thin layer 4 times daily',
    defaultDuration: '7–10 days',
    defaultNotesAr: 'تطبيق موضعي على المنطقة المصابة بعد الأكل',
    defaultNotesEn: 'Apply locally to affected area after meals',
  },
  {
    id: 'hyaluronic_gel',
    name: 'Hyaluronic Acid 0.2% Oral Gel',
    category: 'topical',
    defaultDose: 'Apply 3 times daily',
    defaultDuration: '7 days',
    defaultNotesAr: 'لتسريع شفاء اللثة والقرحات الفموية',
    defaultNotesEn: 'Promotes gingival healing & ulcer relief',
  },
  {
    id: 'benzocaine_gel',
    name: 'Benzocaine 20% Topical Oral Gel',
    category: 'topical',
    defaultDose: 'Apply small amount PRN (max 4×/day)',
    defaultDuration: '5 days',
    defaultNotesAr: 'مخدر موضعي مؤقت عند الحاجة',
    defaultNotesEn: 'Temporary topical anesthetic relief',
  },

  // Gastroprotection
  {
    id: 'omepra_20',
    name: 'Omeprazole 20mg Caps',
    category: 'gastro',
    defaultDose: '1 capsule once daily before breakfast',
    defaultDuration: '7 days',
    defaultNotesAr: 'لحماية المعدة عند استخدام المسكنات المضادة للالتهاب',
    defaultNotesEn: 'Gastric protection during NSAID therapy',
  },
  {
    id: 'panto_40',
    name: 'Pantoprazole 40mg Tabs',
    category: 'gastro',
    defaultDose: '1 tablet once daily before breakfast',
    defaultDuration: '7 days',
    defaultNotesAr: 'قبل الفطور بـ 30 دقيقة',
    defaultNotesEn: 'Take 30 min before breakfast',
  },
];

export const LAB_CATEGORIES: Array<{ key: LabCategoryKey; ar: string; en: string }> = [
  { key: 'all', ar: 'الكل', en: 'All' },
  { key: 'hematology', ar: 'أمراض الدم', en: 'Hematology' },
  { key: 'coagulation', ar: 'التخثر والنزف', en: 'Coagulation' },
  { key: 'biochemistry', ar: 'الكيمياء والسكر', en: 'Biochemistry' },
  { key: 'vitamins', ar: 'الفيتامينات والعظام', en: 'Bone & Vitamins' },
  { key: 'inflammation', ar: 'الالتهاب والغدد', en: 'Inflammation' },
  { key: 'serology', ar: 'الفيروسات', en: 'Serology' },
  { key: 'imaging', ar: 'الأشعة السنية', en: 'Imaging' },
];

export const DENTAL_LAB_CATALOG: FormularyLabTest[] = [
  { id: 'cbc', name: 'CBC (Complete Blood Count)', category: 'hematology', categoryLabelEn: 'Hematology', categoryLabelAr: 'أمراض الدم', defaultNotesAr: '', defaultNotesEn: '' },
  { id: 'esr', name: 'ESR', category: 'hematology', categoryLabelEn: 'Hematology', categoryLabelAr: 'أمراض الدم', defaultNotesAr: '', defaultNotesEn: '' },
  { id: 'ferritin', name: 'Serum Ferritin', category: 'hematology', categoryLabelEn: 'Hematology', categoryLabelAr: 'أمراض الدم', defaultNotesAr: '', defaultNotesEn: '' },

  { id: 'pt_inr', name: 'PT / INR', category: 'coagulation', categoryLabelEn: 'Coagulation', categoryLabelAr: 'التخثر والنزف', defaultNotesAr: 'تقييم قبل الإجراء الجراحي', defaultNotesEn: 'Pre-surgical evaluation' },
  { id: 'ptt', name: 'aPTT / PTT', category: 'coagulation', categoryLabelEn: 'Coagulation', categoryLabelAr: 'التخثر والنزف', defaultNotesAr: '', defaultNotesEn: '' },
  { id: 'bt_ct', name: 'Bleeding Time & Clotting Time', category: 'coagulation', categoryLabelEn: 'Coagulation', categoryLabelAr: 'التخثر والنزف', defaultNotesAr: '', defaultNotesEn: '' },

  { id: 'hba1c', name: 'HbA1c', category: 'biochemistry', categoryLabelEn: 'Biochemistry', categoryLabelAr: 'الكيمياء والسكر', defaultNotesAr: 'مؤشر السكر التراكمي', defaultNotesEn: '3-month glycemic control' },
  { id: 'fbs', name: 'FBS (Fasting Blood Sugar)', category: 'biochemistry', categoryLabelEn: 'Biochemistry', categoryLabelAr: 'الكيمياء والسكر', defaultNotesAr: 'صائم 8–10 ساعات', defaultNotesEn: 'Fasting 8–10 hours' },
  { id: 'rbs', name: 'RBS (Random Blood Sugar)', category: 'biochemistry', categoryLabelEn: 'Biochemistry', categoryLabelAr: 'الكيمياء والسكر', defaultNotesAr: '', defaultNotesEn: '' },
  { id: 'renal', name: 'Urea & Serum Creatinine', category: 'biochemistry', categoryLabelEn: 'Renal Function', categoryLabelAr: 'وظائف الكلى', defaultNotesAr: '', defaultNotesEn: '' },
  { id: 'lft', name: 'LFTs (ALT, AST, Total Bilirubin)', category: 'biochemistry', categoryLabelEn: 'Hepatic Panel', categoryLabelAr: 'وظائف الكبد', defaultNotesAr: '', defaultNotesEn: '' },

  { id: 'vit_d', name: 'Vitamin D (25-OH)', category: 'vitamins', categoryLabelEn: 'Bone & Vitamins', categoryLabelAr: 'الفيتامينات والعظام', defaultNotesAr: 'مهم لنجاح زراعة الأسنان', defaultNotesEn: 'Important for osseointegration' },
  { id: 'calcium', name: 'Serum Calcium (Total & Ionized)', category: 'vitamins', categoryLabelEn: 'Bone & Vitamins', categoryLabelAr: 'الفيتامينات والعظام', defaultNotesAr: '', defaultNotesEn: '' },
  { id: 'vit_b12', name: 'Vitamin B12', category: 'vitamins', categoryLabelEn: 'Bone & Vitamins', categoryLabelAr: 'الفيتامينات والعظام', defaultNotesAr: '', defaultNotesEn: '' },
  { id: 'alp', name: 'Alkaline Phosphatase (ALP)', category: 'vitamins', categoryLabelEn: 'Bone & Vitamins', categoryLabelAr: 'الفيتامينات والعظام', defaultNotesAr: '', defaultNotesEn: '' },

  { id: 'crp', name: 'CRP (C-Reactive Protein)', category: 'inflammation', categoryLabelEn: 'Inflammation', categoryLabelAr: 'الالتهاب والغدد', defaultNotesAr: '', defaultNotesEn: '' },
  { id: 'tsh', name: 'TSH (Thyroid Panel)', category: 'inflammation', categoryLabelEn: 'Endocrine', categoryLabelAr: 'الغدد الصماء', defaultNotesAr: '', defaultNotesEn: '' },

  { id: 'hbsag', name: 'HBsAg', category: 'serology', categoryLabelEn: 'Serology', categoryLabelAr: 'الفيروسات', defaultNotesAr: 'فحص ما قبل الجراحة', defaultNotesEn: 'Pre-operative screening' },
  { id: 'hcv', name: 'Anti-HCV', category: 'serology', categoryLabelEn: 'Serology', categoryLabelAr: 'الفيروسات', defaultNotesAr: 'فحص ما قبل الجراحة', defaultNotesEn: 'Pre-operative screening' },
  { id: 'hiv', name: 'HIV 1 & 2 Ag/Ab', category: 'serology', categoryLabelEn: 'Serology', categoryLabelAr: 'الفيروسات', defaultNotesAr: 'فحص ما قبل الجراحة', defaultNotesEn: 'Pre-operative screening' },

  { id: 'opg', name: 'Panoramic X-Ray (OPG)', category: 'imaging', categoryLabelEn: 'Imaging', categoryLabelAr: 'الأشعة السنية', defaultNotesAr: '', defaultNotesEn: '' },
  { id: 'cbct', name: 'CBCT (3D Cone Beam CT)', category: 'imaging', categoryLabelEn: 'Imaging', categoryLabelAr: 'الأشعة السنية', defaultNotesAr: 'تقييم سماكة وارتفاع العظم', defaultNotesEn: 'Bone height & width evaluation' },
  { id: 'periapical', name: 'Periapical X-Ray', category: 'imaging', categoryLabelEn: 'Imaging', categoryLabelAr: 'الأشعة السنية', defaultNotesAr: '', defaultNotesEn: '' },
];

export const QUICK_DIAGNOSES: Array<{ ar: string; en: string }> = [
  { ar: 'خراج سني ذروي حاد', en: 'Acute apical abscess' },
  { ar: 'التهاب عصب حاد غير ردود', en: 'Irreversible pulpitis' },
  { ar: 'التهاب لثة مزمن', en: 'Chronic gingivitis' },
  { ar: 'التهاب حول التاج (ضرس العقل)', en: 'Pericoronitis' },
  { ar: 'ما بعد قلع سن جراحي', en: 'Post-surgical extraction care' },
  { ar: 'تقييم مخبري قبل زراعة الأسنان', en: 'Pre-implant laboratory assessment' },
  { ar: 'تقرحات فموية / التهاب فطري', en: 'Oral candidiasis / ulceration' },
];

export const QUICK_INSTRUCTIONS: Array<{ labelAr: string; labelEn: string; textAr: string; textEn: string }> = [
  {
    labelAr: 'بعد القلع',
    labelEn: 'Post-Extraction',
    textAr: 'العض على الشاش المعقم لمدة 30–45 دقيقة، عدم المضمضة أو البصق خلال أول 24 ساعة، تناول أطعمة باردة ولينة، والمراجعة عند استمرار النزف أو التورم.',
    textEn: 'Bite firmly on sterile gauze for 30–45 minutes. Avoid rinsing or spitting for the first 24 hours. Eat cool, soft foods and contact the clinic if bleeding persists.',
  },
  {
    labelAr: 'بعد علاج العصب',
    labelEn: 'Post-Endo',
    textAr: 'تجنب المضغ على السن المعالج حتى وضع الحشوة أو التاج النهائي. تناول المسكن عند اللزوم فقط والمراجعة في الموعد المحدد.',
    textEn: 'Avoid chewing on the treated tooth until the final restoration/crown is placed. Take analgesic as needed and attend your follow-up appointment.',
  },
  {
    labelAr: 'إرشادات التحاليل',
    labelEn: 'Lab Prep',
    textAr: 'يرجى إجراء التحاليل المطلوبة وإحضار النتائج الأصلية أو إرسالها للعيادة قبل الموعد القادم لتحديد الخطة الجراحية المناسبة.',
    textEn: 'Please complete the requested investigations and bring or send the official results prior to your next appointment for surgical clearance.',
  },
  {
    labelAr: 'التزام المضاد الحيوي',
    labelEn: 'Antibiotic Care',
    textAr: 'يجب إكمال جرعة المضاد الحيوي كاملةً حتى لو زال الألم، والتواصل فوراً في حال ظهور طفح جلدي أو حساسية.',
    textEn: 'Complete the full antibiotic course even if symptoms improve. Stop and contact the clinic immediately if any rash or allergic reaction occurs.',
  },
];
