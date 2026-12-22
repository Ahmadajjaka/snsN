import type { PrescriptionLabTest, PrescriptionMedication } from '../types';

export interface RxBundle {
  id: string;
  nameAr: string;
  nameEn: string;
  rxType: 'medication' | 'lab' | 'both';
  diagnosisAr: string;
  diagnosisEn: string;
  medications: PrescriptionMedication[];
  labTests: PrescriptionLabTest[];
  instructionsAr: string;
  instructionsEn: string;
}

export const DEFAULT_RX_BUNDLES: RxBundle[] = [
  {
    id: 'bundle_post_ext',
    nameAr: 'حزمة ما بعد القلع الجراحي',
    nameEn: 'Post-Extraction Pack',
    rxType: 'medication',
    diagnosisAr: 'ما بعد قلع سن جراحي',
    diagnosisEn: 'Post-surgical extraction care',
    medications: [
      {
        name: 'Amoxicillin / Clavulanic Acid 1g Tabs',
        dose: '1 tablet every 12 hours',
        duration: '7 days',
        notes: 'مع الطعام لإكمال الكورس كاملاً',
      },
      {
        name: 'Ibuprofen 400mg Tabs',
        dose: '1 tablet every 8 hours PRN',
        duration: '4 days',
        notes: 'بعد الطعام عند الألم',
      },
      {
        name: 'Chlorhexidine Gluconate 0.2% Mouthwash',
        dose: 'Rinse 10ml twice daily',
        duration: '7 days',
        notes: 'يُبدأ بعد 24 ساعة من القلع',
      },
    ],
    labTests: [],
    instructionsAr:
      'العض على الشاش المعقم لمدة 30–45 دقيقة، عدم المضمضة أو البصق خلال أول 24 ساعة، تناول أطعمة باردة ولينة، وتطبيق كمادات باردة من الخارج كل 15 دقيقة.',
    instructionsEn:
      'Bite firmly on sterile gauze for 30–45 minutes. Avoid rinsing or spitting for 24 hours. Eat cool, soft foods and apply cold compresses externally.',
  },
  {
    id: 'bundle_endo_pain',
    nameAr: 'حزمة علاج العصب والألم الحاد',
    nameEn: 'Root Canal & Pain Pack',
    rxType: 'medication',
    diagnosisAr: 'التهاب عصب حاد غير ردود',
    diagnosisEn: 'Irreversible pulpitis',
    medications: [
      {
        name: 'Dexketoprofen 25mg Tabs',
        dose: '1 tablet every 8 hours PRN',
        duration: '3 days',
        notes: 'للألم السني الحاد — بعد الأكل',
      },
      {
        name: 'Paracetamol 500mg Tabs',
        dose: '2 tablets every 8 hours PRN',
        duration: '4 days',
        notes: 'بالتناوب عند الحاجة — لا يتجاوز 4 غرام يومياً',
      },
    ],
    labTests: [],
    instructionsAr:
      'تجنب المضغ على السن المعالج حتى وضع الحشوة أو التاج النهائي. تناول المسكن عند اللزوم فقط والمراجعة في الموعد المحدد.',
    instructionsEn:
      'Avoid chewing on the treated tooth until the final restoration/crown is placed. Take analgesic as needed and attend your follow-up.',
  },
  {
    id: 'bundle_abscess',
    nameAr: 'حزمة الخراج السني والانتان',
    nameEn: 'Dental Abscess Pack',
    rxType: 'both',
    diagnosisAr: 'خراج سني ذروي حاد',
    diagnosisEn: 'Acute apical abscess',
    medications: [
      {
        name: 'Amoxicillin 500mg Caps',
        dose: '1 capsule every 8 hours',
        duration: '7 days',
        notes: 'بعد الطعام مع إكمال الكورس كاملاً',
      },
      {
        name: 'Metronidazole 500mg Tabs',
        dose: '1 tablet every 8 hours',
        duration: '5 days',
        notes: 'بعد الطعام — يمنع الكحول أثناء العلاج',
      },
      {
        name: 'Ibuprofen 600mg Tabs',
        dose: '1 tablet every 8 hours PRN',
        duration: '4 days',
        notes: 'بعد الطعام عند الألم',
      },
    ],
    labTests: [
      { name: 'CBC (Complete Blood Count)', category: 'Hematology', notes: '' },
      { name: 'CRP (C-Reactive Protein)', category: 'Inflammation', notes: '' },
    ],
    instructionsAr:
      'يجب إكمال جرعة المضاد الحيوي كاملةً وعدم فتح أو ضغط التورم. المراجعة الفورية في حال صعوبة البلع أو ارتفاع الحرارة.',
    instructionsEn:
      'Complete the full antibiotic course and do not press on the swelling. Seek urgent care if fever or swallowing difficulty occurs.',
  },
  {
    id: 'bundle_pre_implant',
    nameAr: 'حزمة تحاليل ما قبل الزراعة',
    nameEn: 'Pre-Implant Lab Pack',
    rxType: 'lab',
    diagnosisAr: 'تقييم مخبري وشعاعي قبل زراعة الأسنان',
    diagnosisEn: 'Pre-implant laboratory & imaging assessment',
    medications: [],
    labTests: [
      { name: 'CBC (Complete Blood Count)', category: 'Hematology', notes: '' },
      { name: 'PT / INR', category: 'Coagulation', notes: 'قبل الإجراء الجراحي' },
      { name: 'HbA1c', category: 'Biochemistry', notes: 'مؤشر السكر التراكمي' },
      { name: 'Vitamin D (25-OH)', category: 'Bone & Vitamins', notes: 'مهم لنجاح الزرع' },
      { name: 'Serum Calcium (Total & Ionized)', category: 'Bone & Vitamins', notes: '' },
      { name: 'CBCT (3D Cone Beam CT)', category: 'Imaging', notes: 'تقييم سماكة وارتفاع العظم' },
    ],
    instructionsAr:
      'يرجى إجراء التحاليل المطلوبة وإحضار النتائج الرسمية قبل موعد الزراعة لتحديد الخطة الجراحية المناسبة.',
    instructionsEn:
      'Please complete the requested investigations and bring the official results prior to implant surgery.',
  },
  {
    id: 'bundle_perio',
    nameAr: 'حزمة التهاب اللثة والعناية الفموية',
    nameEn: 'Gingivitis & Perio Pack',
    rxType: 'medication',
    diagnosisAr: 'التهاب لثة مزمن',
    diagnosisEn: 'Chronic gingivitis',
    medications: [
      {
        name: 'Chlorhexidine Gluconate 0.12% Mouthwash',
        dose: 'Rinse 15ml twice daily (30 sec)',
        duration: '10 days',
        notes: 'بعد التفريش بـ 30 دقيقة',
      },
      {
        name: 'Hyaluronic Acid 0.2% Oral Gel',
        dose: 'Apply 3 times daily',
        duration: '7 days',
        notes: 'تطبيق موضعي على اللثة بعد الأكل',
      },
    ],
    labTests: [],
    instructionsAr:
      'تفريش الأسنان مرتين يومياً بفرشاة ناعمة واستخدام الخيط الطبي، والعودة للتقييم بعد أسبوعين.',
    instructionsEn:
      'Brush twice daily with a soft brush, floss regularly, and return for reassessment in two weeks.',
  },
];

export interface ConsentTemplate {
  id: string;
  titleAr: string;
  titleEn: string;
  procedureLabelAr: string;
  procedureLabelEn: string;
  clausesAr: string[];
  clausesEn: string[];
}

export const CONSENT_TEMPLATES: ConsentTemplate[] = [
  {
    id: 'extraction',
    titleAr: 'إقرار وموافقة مستنيرة على قلع سن جراحي',
    titleEn: 'Informed Consent for Surgical Tooth Extraction',
    procedureLabelAr: 'قلع سن جراحي / خلع معقد',
    procedureLabelEn: 'Surgical / Simple Tooth Extraction',
    clausesAr: [
      'أقرّ بأن الدكتورة قد شرحت لي طبيعة الإجراء السني المقترح، وضرورته الطبية، والبدائل العلاجية المتاحة إن وجدت.',
      'أدرك أن التخدير الموضعي والإجراء الجراحي قد يصاحبهما مؤقتاً ألم بسيط، أو تورم، أو نزف خفيف، أو كدمة خارجية، أو صعوبة مؤقتة في فتح الفم.',
      'تم إبلاغي بالمضاعفات النادرة المحتملة مثل التهاب السنخ الجاف، أو التأثر المؤقت للعصب المجاور، أو الحاجة إلى غرز جراحية.',
      'أقرّ بأنني أفصحت بصدق عن كافة الأمراض المزمنة والأدوية والحساسية التي أعاني منها، وأتعهد بالالتزام بتعليمات ما بعد القلع والمراجعة في الموعد المحدد.',
    ],
    clausesEn: [
      'I confirm that the doctor has clearly explained the nature, necessity, and available alternatives for the proposed extraction.',
      'I understand that local anesthesia and extraction may cause temporary discomfort, swelling, mild bleeding, bruising, or limited jaw opening.',
      'Rare complications such as dry socket, temporary nerve sensitivity, proximity to the sinus, or need for sutures have been explained to me.',
      'I confirm that I disclosed my complete medical history, allergies, and medications, and agree to follow all post-operative care instructions.',
    ],
  },
  {
    id: 'implant',
    titleAr: 'إقرار وموافقة مستنيرة على زراعة الأسنان',
    titleEn: 'Informed Consent for Dental Implant Placement',
    procedureLabelAr: 'غرسة أسنان تيتانيوم',
    procedureLabelEn: 'Titanium Dental Implant Placement',
    clausesAr: [
      'تم شرح خطوات زراعة الأسنان (وضع الغرسة داخل العظم، فترة الالتئام العظمي، ثم تركيب الدعامة والتاج النهائي) بالتفصيل.',
      'أفهم أن نجاح الزراعة يعتمد على جودة العظم والصحة العامة ونظافة الفم، وأن التدخين أو السكري غير المنضبط قد يرفعان احتمالية عدم الالتئام.',
      'أدرك احتمالية الحاجة إلى تطعيم عظمي أو رفع جيب فكي أو إعادة الزراعة في حالات نادرة من عدم الاندماج العظمي.',
      'أوافق على إجراء الصور الشعاعية اللازمة للمتابعة والالتزام بزيارات الفحص الدوري بعد التركيب.',
    ],
    clausesEn: [
      'The stages of dental implant treatment (implant placement, osseointegration healing period, abutment, and final crown) have been fully explained.',
      'I understand that implant success depends on bone quality, systemic health, and oral hygiene; smoking or uncontrolled diabetes increases failure risk.',
      'I acknowledge the possible need for bone grafting, sinus elevation, or replacement in rare cases of non-integration.',
      'I consent to follow-up radiographic imaging and commit to regular maintenance visits.',
    ],
  },
  {
    id: 'endo',
    titleAr: 'إقرار وموافقة مستنيرة على علاج العصب (سحب الجذر)',
    titleEn: 'Informed Consent for Root Canal Therapy',
    procedureLabelAr: 'علاج الأقنية الجذرية (سحب عصب)',
    procedureLabelEn: 'Endodontic / Root Canal Therapy',
    clausesAr: [
      'أفهم أن علاج العصب يهدف إلى إزالة النسج الملتهبة وحفظ السن الطبيعي، وقد يتطلب أكثر من جلسة واحدة.',
      'أدرك أن السن المعالج لبياً يصبح أكثر عرضة للكسر، لذا يُنصح بتدعيمه بحشوة دائمة أو تاج تجميلي بعد الانتهاء.',
      'تم توضيح المضاعفات النادرة مثل تشعب الأقنية، أو انحناء الجذور الشديد، أو استمرار الالتهاب مما قد يستدعي إعادة علاج أو إجراءً جراحياً.',
    ],
    clausesEn: [
      'I understand that root canal therapy aims to preserve my natural tooth by treating the infected pulp and may require more than one visit.',
      'I understand that a root-canal-treated tooth is more fragile and typically requires a permanent restoration or crown for protection.',
      'Rare challenges such as calcified/curved canals, persistent infection, or need for retreatment have been explained to me.',
    ],
  },
  {
    id: 'cosmetic',
    titleAr: 'إقرار وموافقة على التجميل والفينير والتيجان',
    titleEn: 'Informed Consent for Veneers & Ceramic Crowns',
    procedureLabelAr: 'عدسات فينير / تيجان زيركون أو إيماكس',
    procedureLabelEn: 'Ceramic Veneers / Zirconia Crowns',
    clausesAr: [
      'تم شرح خطة التجميل واختيار درجة اللون والشكل وتحضير سطح الأسنان اللازم لتركيب الفينير أو التيجان الخزفية.',
      'أدرك أنه بعد إزالة طبقة بسيطة من المينا يصبح الإجراء غير قابل للعكس وتحتاج الأسنان دائماً إلى تغطية واقية.',
      'أقرّ بأنني اطّلعت على النتيجة المتوقعة ولون الأسنان المختار قبل الإلصاق النهائي، وأن الحفاظ على النتيجة يتطلب تجنب العض على الأجسام الصلبة واستخدام واقٍ ليلي عند اللزوم.',
    ],
    clausesEn: [
      'The aesthetic design, shade selection, and required enamel preparation for veneers or crowns have been thoroughly explained.',
      'I understand that tooth preparation is irreversible and requires permanent ceramic coverage moving forward.',
      'I have reviewed and approved the proposed shape and shade prior to final bonding and understand the need to avoid biting hard objects.',
    ],
  },
  {
    id: 'general',
    titleAr: 'إقرار وموافقة عامة على الخطة العلاجية السنية',
    titleEn: 'General Dental Treatment Consent',
    procedureLabelAr: 'خطة علاجية وفحوصات عامة',
    procedureLabelEn: 'General Dental Examination & Treatment',
    clausesAr: [
      'أوافق على إجراء الفحص السريري، والتصوير الشعاعي اللازم، والعلاجات السنية الموضّحة في خطتي العلاجية.',
      'أقرّ بصحة المعلومات الطبية المدونة في ملفي الشخصي وأتعهد بإبلاغ العيادة بأي تغييرات صحية أو أدوية جديدة.',
      'تم اطلاعي على التكلفة التقديرية للعلاج وخطة الدفعات المقررة قبل بدء التنفيذ.',
    ],
    clausesEn: [
      'I consent to clinical examination, necessary dental imaging, and the procedures outlined in my treatment plan.',
      'I confirm that all medical history details provided are accurate and agree to notify the clinic of any changes.',
      'I have been informed of the estimated treatment fees and payment schedule prior to starting care.',
    ],
  },
];
