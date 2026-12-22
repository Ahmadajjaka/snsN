export type PresetCategoryKey =
  | 'allergies'
  | 'medications'
  | 'chronic_diseases'
  | 'cities_addresses'
  | 'treatment_types'
  | 'procedure_labels'
  | 'rooms'
  | 'expense_categories'
  | 'inventory_categories'
  | 'rx_medications'
  | 'rx_doses'
  | 'rx_durations'
  | 'clinical_notes';

export type FieldPresetsMap = Record<PresetCategoryKey, string[]>;

export const PRESET_CATEGORY_META: Array<{
  key: PresetCategoryKey;
  ar: string;
  en: string;
  descriptionAr: string;
  descriptionEn: string;
}> = [
  { key: 'allergies', ar: 'الحساسية الدوائية والغذائية', en: 'Allergies', descriptionAr: 'تظهر في التاريخ الطبي للمريض', descriptionEn: 'Shown in patient medical history' },
  { key: 'medications', ar: 'الأدوية الحالية', en: 'Current Medications', descriptionAr: 'تظهر في التاريخ الطبي للمريض', descriptionEn: 'Shown in patient medical history' },
  { key: 'chronic_diseases', ar: 'الأمراض المزمنة', en: 'Chronic Diseases', descriptionAr: 'تظهر في التاريخ الطبي للمريض', descriptionEn: 'Shown in patient medical history' },
  { key: 'cities_addresses', ar: 'المناطق والعناوين الشائعة', en: 'Areas & Addresses', descriptionAr: 'تظهر في ملف المريض', descriptionEn: 'Shown in patient profile forms' },
  { key: 'treatment_types', ar: 'أنواع المواعيد والعلاجات', en: 'Appointment Types', descriptionAr: 'تظهر عند حجز أو تعديل موعد', descriptionEn: 'Shown when booking appointments' },
  { key: 'procedure_labels', ar: 'أوصاف الإجراءات على السن', en: 'Tooth Procedures', descriptionAr: 'تظهر في المخطط السني FDI', descriptionEn: 'Shown in the FDI odontogram' },
  { key: 'rooms', ar: 'الغرف والعيادات', en: 'Clinic Rooms', descriptionAr: 'تظهر في جدول المواعيد', descriptionEn: 'Shown in appointment scheduling' },
  { key: 'expense_categories', ar: 'فئات المصروفات', en: 'Expense Categories', descriptionAr: 'تظهر في المالية والمصروفات', descriptionEn: 'Shown in Finance expenses' },
  { key: 'inventory_categories', ar: 'فئات المخزون الطبي', en: 'Inventory Categories', descriptionAr: 'تظهر عند إضافة مستلزمات', descriptionEn: 'Shown in Inventory management' },
  { key: 'rx_medications', ar: 'الأدوية الشائعة للوصفات', en: 'Prescription Drugs', descriptionAr: 'تظهر عند كتابة وصفة طبية', descriptionEn: 'Shown in prescription builder' },
  { key: 'rx_doses', ar: 'الجرعات الدوائية', en: 'Dosage Options', descriptionAr: 'تظهر عند كتابة وصفة طبية', descriptionEn: 'Shown in prescription builder' },
  { key: 'rx_durations', ar: 'مدد العلاج الدوائي', en: 'Course Durations', descriptionAr: 'تظهر عند كتابة وصفة طبية', descriptionEn: 'Shown in prescription builder' },
  { key: 'clinical_notes', ar: 'الملاحظات السريرية السريعة', en: 'Clinical Notes', descriptionAr: 'تظهر في المخطط السني والعلاجات', descriptionEn: 'Shown in charting and treatments' },
];

export const DEFAULT_FIELD_PRESETS: FieldPresetsMap = {
  allergies: ['لا يوجد', 'بنسلين (Penicillin)', 'سلفا (Sulfa)', 'أسبرين', 'لاتكس (Latex)', 'مخدر موضعي', 'مسكنات NSAID'],
  medications: ['لا يوجد', 'فيتامين D', 'أملوديبين 5 ملغ', 'ميتفورمين 850 ملغ', 'أسبرين 81 ملغ', 'مميع دم (Warfarin)', 'إيبوبروفين عند اللزوم'],
  chronic_diseases: ['لا يوجد', 'ارتفاع ضغط دم', 'سكري نمط ثاني', 'أمراض قلب', 'ربو', 'مشاكل تخثر', 'أمراض غدة درقية'],
  cities_addresses: ['حلب — الميسر', 'حلب — الفرقان', 'حلب — الشهباء', 'حلب — الجميلية', 'حلب — الموكامبو', 'حلب — السريان', 'دمشق — المزة', 'دمشق — أبو رمانة'],
  treatment_types: ['فحص وتشخيص شامل', 'تنظيف وتلميع الأسنان', 'علاج تسوس وحشوة ضوئية', 'علاج عصب (سحب جذر)', 'متابعة تبييض ليزري', 'تحضير تاج زيركون', 'تقييم زراعة سن', 'خلع سن بسيط', 'مراجعة دورية'],
  procedure_labels: ['حشوة كومبوزيت ضوئية', 'تسوس سطحي', 'تسوس عميق', 'علاج عصب مكتمل', 'تاج زيركون تجميلي', 'عدسة فينير إيماكس', 'غرسة تيتانيوم', 'خلع جراحي', 'تنظيف جيب لثوي', 'جسر ثابت ثلاثي'],
  rooms: ['غرفة 1', 'غرفة 2', 'غرفة الجراحة والزراعة', 'غرفة الأشعة والتجميل'],
  expense_categories: ['مواد طبية', 'مخبر أسنان', 'تعقيم', 'قفازات وكمامات', 'تشغيل ومرافق', 'رواتب', 'إيجار', 'صيانة أجهزة'],
  inventory_categories: ['مواد حشو', 'أدوات تعقيم', 'قفازات', 'كمامات', 'أدوات ومواد طبية', 'مخدر موضعي', 'مواد طبعة', 'مواد تبييض'],
  rx_medications: [
    'Amoxicillin / Clavulanic Acid 1000mg',
    'Amoxicillin 500mg',
    'Metronidazole 500mg',
    'Ibuprofen 400mg',
    'Paracetamol 500mg',
    'Chlorhexidine Mouthwash 0.12%',
  ],
  rx_doses: ['حبة كل 12 ساعة', 'حبة كل 8 ساعات', 'حبة عند اللزوم للألم', 'مضمضة مرتين يومياً', 'حبة مرة يومياً'],
  rx_durations: ['3 أيام', '5 أيام', '7 أيام', '10 أيام', 'أسبوعان', 'عند اللزوم'],
  clinical_notes: [
    'لا توجد مضاعفات سريرية',
    'متابعة بعد أسبوع',
    'تجنب الأكل القاسي لمدة 24 ساعة',
    'لون الحشوة A1 مطابق للمينا',
    'لون الحشوة A2 مطابق للمينا',
    'قياس ضغط الدم قبل الجلسة',
    'تخدير موضعي بدون أدرينالين',
    'تثبيت دائم بالإسمنت الراتنجي',
  ],
};

export function mergePresetsWithDefaults(raw?: unknown): FieldPresetsMap {
  const result: FieldPresetsMap = { ...DEFAULT_FIELD_PRESETS };
  if (!raw || typeof raw !== 'object') return result;
  const obj = raw as Record<string, unknown>;
  for (const meta of PRESET_CATEGORY_META) {
    const arr = obj[meta.key];
    if (Array.isArray(arr)) {
      result[meta.key] = arr.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
    }
  }
  return result;
}
