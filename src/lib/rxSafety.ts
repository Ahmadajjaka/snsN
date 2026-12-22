import type { Lang, MedicalHistory, PrescriptionMedication } from '../types';

export interface RxSafetyAlert {
  severity: 'critical' | 'warning';
  drugName?: string;
  category: 'allergy' | 'pregnancy' | 'chronic' | 'medication';
  messageAr: string;
  messageEn: string;
}

const PENICILLIN_DRUGS = ['amoxicillin', 'augmentin', 'clavulanic', 'ampicillin', 'penicillin', 'أموكس', 'أوغمنتين', 'بنسلين'];
const PENICILLIN_ALLERGY = ['penicillin', 'penicilin', 'amox', 'augmentin', 'ampicillin', 'beta-lactam', 'بنسلين', 'بنيسيلين', 'أموكس', 'اموكس', 'أوغمنتين', 'اوغمنتين'];

const NSAID_DRUGS = ['ibuprofen', 'diclofenac', 'cataflam', 'voltaren', 'dexketoprofen', 'enantyum', 'meloxicam', 'mefenamic', 'naproxen', 'ketorolac', 'aspirin', 'ايبوبروفين', 'إيبوبروفين', 'ديكلوفيناك', 'كتافلام', 'فولتارين'];
const NSAID_ALLERGY = ['nsaid', 'aspirin', 'ibuprofen', 'diclofenac', 'voltaren', 'cataflam', 'naproxen', 'مسكن', 'أسبرين', 'اسبرين', 'ايبوبروفين', 'إيبوبروفين', 'بروفين', 'ديكلوفيناك', 'كتافلام'];

const SULFA_ALLERGY = ['sulfa', 'sulfonamide', 'سلفا'];
const MACROLIDE_DRUGS = ['azithromycin', 'clarithromycin', 'erythromycin', 'أزيثرو', 'ازيثرو'];
const MACROLIDE_ALLERGY = ['azithromycin', 'clarithromycin', 'macrolide', 'erythromycin', 'أزيثرو', 'ازيثرو'];

const CLINDA_DRUGS = ['clindamycin', 'dalacin', 'كليندا'];
const METRO_DRUGS = ['metronidazole', 'flagyl', 'rodogyl', 'ميترونيدازول', 'فلاجيل', 'رودوجيل'];
const IODINE_DRUGS = ['povidone', 'iodine', 'betadine', 'يود', 'بيتادين'];
const STEROID_DRUGS = ['dexamethasone', 'prednisolone', 'methylprednisolone', 'cortisone', 'ديكسا', 'بريدنيزولون', 'كورتيزون'];

function containsAny(text: string, terms: string[]): boolean {
  const lower = text.toLowerCase();
  return terms.some((t) => lower.includes(t));
}

export function evaluateRxSafety(
  medications: PrescriptionMedication[],
  history: MedicalHistory | null,
): RxSafetyAlert[] {
  if (!history || medications.length === 0) return [];

  const alerts: RxSafetyAlert[] = [];
  const allergies = (history.allergies || '').trim();
  const hasRealAllergy =
    allergies.length > 0 && !['لا يوجد', 'none', 'no', 'n/a', '-', '—'].includes(allergies.toLowerCase());
  const chronic = (history.chronic_diseases || '').trim();
  const isPregnant = Boolean(history.pregnant);
  const currentMeds = (history.medications || '').trim();

  for (const med of medications) {
    const name = (med.name || '').trim();
    if (!name) continue;

    // Allergy checks
    if (hasRealAllergy) {
      if (containsAny(allergies, PENICILLIN_ALLERGY) && containsAny(name, PENICILLIN_DRUGS)) {
        alerts.push({
          severity: 'critical',
          drugName: name,
          category: 'allergy',
          messageAr: `خطر حساسية بنسلين! المريض لديه حساسية مسجلة (${allergies}). يُرجى استبدال "${name}" ببديل مثل Clindamycin 300mg أو Azithromycin 500mg.`,
          messageEn: `Penicillin allergy alert! Patient has documented allergy (${allergies}). Consider replacing "${name}" with Clindamycin 300mg or Azithromycin 500mg.`,
        });
      }
      if (containsAny(allergies, NSAID_ALLERGY) && containsAny(name, NSAID_DRUGS)) {
        alerts.push({
          severity: 'critical',
          drugName: name,
          category: 'allergy',
          messageAr: `خطر حساسية مضادات الالتهاب/الأسبرين! المريض لديه حساسية (${allergies}). يُنصح باستخدام Paracetamol كبديل آمن.`,
          messageEn: `NSAID/Aspirin allergy alert! Patient has documented allergy (${allergies}). Consider Paracetamol instead of "${name}".`,
        });
      }
      if (containsAny(allergies, MACROLIDE_ALLERGY) && containsAny(name, MACROLIDE_DRUGS)) {
        alerts.push({
          severity: 'critical',
          drugName: name,
          category: 'allergy',
          messageAr: `تحذير حساسية ماكروليد: المريض لديه حساسية مسجلة (${allergies}) تتعارض مع "${name}".`,
          messageEn: `Macrolide allergy alert: Patient allergy (${allergies}) conflicts with "${name}".`,
        });
      }
      if (containsAny(allergies, ['clindamycin', 'كليندا']) && containsAny(name, CLINDA_DRUGS)) {
        alerts.push({
          severity: 'critical',
          drugName: name,
          category: 'allergy',
          messageAr: `تحذير حساسية كليندامايسين: تم تسجيل حساسية (${allergies}) للمريض.`,
          messageEn: `Clindamycin allergy alert: Documented allergy (${allergies}).`,
        });
      }
      if (containsAny(allergies, ['metronidazole', 'flagyl', 'فلاجيل', 'ميترونيدازول']) && containsAny(name, METRO_DRUGS)) {
        alerts.push({
          severity: 'critical',
          drugName: name,
          category: 'allergy',
          messageAr: `تحذير حساسية ميترونيدازول: تم تسجيل حساسية (${allergies}) للمريض.`,
          messageEn: `Metronidazole allergy alert: Documented allergy (${allergies}).`,
        });
      }
      if (containsAny(allergies, ['iodine', 'betadine', 'يود', 'بيتادين']) && containsAny(name, IODINE_DRUGS)) {
        alerts.push({
          severity: 'critical',
          drugName: name,
          category: 'allergy',
          messageAr: `تحذير حساسية يود: "${name}" قد يسبب تفاعلاً تحسسياً (${allergies}). استخدم Chlorhexidine كبديل.`,
          messageEn: `Iodine allergy alert: "${name}" conflicts with documented allergy (${allergies}). Consider Chlorhexidine.`,
        });
      }
      if (containsAny(allergies, SULFA_ALLERGY) && containsAny(name, ['sulfa', 'trimethoprim', 'سلفا'])) {
        alerts.push({
          severity: 'critical',
          drugName: name,
          category: 'allergy',
          messageAr: `تحذير حساسية سلفا: يتعارض "${name}" مع الحساسية المسجلة (${allergies}).`,
          messageEn: `Sulfa allergy alert: "${name}" conflicts with documented allergy (${allergies}).`,
        });
      }
    }

    // Pregnancy checks
    if (isPregnant) {
      if (containsAny(name, NSAID_DRUGS)) {
        alerts.push({
          severity: 'critical',
          drugName: name,
          category: 'pregnancy',
          messageAr: `تحذير حمل: يُتجنّب "${name}" (NSAID) أثناء الحمل وخصوصاً في الثلث الأخير. البديل المفضّل Paracetamol بعد التقييم الطبي.`,
          messageEn: `Pregnancy alert: Avoid NSAID "${name}" during pregnancy (especially 3rd trimester). Paracetamol is typically preferred.`,
        });
      } else if (containsAny(name, METRO_DRUGS)) {
        alerts.push({
          severity: 'warning',
          drugName: name,
          category: 'pregnancy',
          messageAr: `تنبيه حمل: يُستحسن تجنّب "${name}" في الثلث الأول من الحمل واستشارة طبيبة النسائية عند الضرورة.`,
          messageEn: `Pregnancy caution: Avoid "${name}" in the 1st trimester and verify obstetric clearance if required.`,
        });
      } else if (containsAny(name, STEROID_DRUGS)) {
        alerts.push({
          severity: 'warning',
          drugName: name,
          category: 'pregnancy',
          messageAr: `تنبيه حمل: يتطلب استخدام "${name}" حذراً ومراجعة طبيبة النسائية قبل الوصف.`,
          messageEn: `Pregnancy caution: "${name}" requires caution and obstetric consultation before prescribing.`,
        });
      } else if (containsAny(name, IODINE_DRUGS)) {
        alerts.push({
          severity: 'warning',
          drugName: name,
          category: 'pregnancy',
          messageAr: `تنبيه حمل: يُنصح بتجنب غسولات اليود "${name}" أثناء الحمل.`,
          messageEn: `Pregnancy caution: Avoid povidone-iodine rinses ("${name}") during pregnancy.`,
        });
      }
    }

    // Chronic disease checks
    if (chronic) {
      if (containsAny(chronic, ['ulcer', 'gastritis', 'قرحة', 'معدة']) && containsAny(name, NSAID_DRUGS)) {
        alerts.push({
          severity: 'warning',
          drugName: name,
          category: 'chronic',
          messageAr: `تنبيه مرض مزمن: المريض يعاني من (${chronic}) — "${name}" قد يهيّج المعدة. يُنصح بواقي معدة (Omeprazole) أو Paracetamol.`,
          messageEn: `GI caution: Patient history includes (${chronic}). "${name}" may irritate stomach; consider gastroprotection or Paracetamol.`,
        });
      }
      if (containsAny(chronic, ['kidney', 'renal', 'كلى', 'كلوي']) && containsAny(name, NSAID_DRUGS)) {
        alerts.push({
          severity: 'critical',
          drugName: name,
          category: 'chronic',
          messageAr: `تحذير كلوي: المريض لديه (${chronic}) — يُتجنب "${name}" (NSAID) حفاظاً على وظائف الكلى.`,
          messageEn: `Renal alert: Patient history includes (${chronic}). Avoid NSAID "${name}" to protect renal function.`,
        });
      }
      if (containsAny(chronic, ['asthma', 'ربو']) && containsAny(name, NSAID_DRUGS)) {
        alerts.push({
          severity: 'warning',
          drugName: name,
          category: 'chronic',
          messageAr: `تنبيه ربو: قد يحرّض "${name}" نوبة ربو لدى بعض المرضى (${chronic}).`,
          messageEn: `Asthma caution: NSAID "${name}" may trigger bronchospasm in susceptible patients (${chronic}).`,
        });
      }
      if (containsAny(chronic, ['diabetes', 'سكري', 'سكر']) && containsAny(name, STEROID_DRUGS)) {
        alerts.push({
          severity: 'warning',
          drugName: name,
          category: 'chronic',
          messageAr: `تنبيه سكري: الكورتيزون "${name}" قد يرفع سكر الدم — يجب المراقبة الدقيقة.`,
          messageEn: `Diabetes caution: Corticosteroid "${name}" may elevate blood glucose; monitor closely.`,
        });
      }
      if (containsAny(chronic, ['thyroid', 'درق', 'غدة درقية']) && containsAny(name, IODINE_DRUGS)) {
        alerts.push({
          severity: 'warning',
          drugName: name,
          category: 'chronic',
          messageAr: `تنبيه غدة درقية: يُنصح بتجنب غسول اليود "${name}" مع (${chronic}).`,
          messageEn: `Thyroid caution: Avoid iodine gargle "${name}" with (${chronic}).`,
        });
      }
    }

    // Current medication interactions (anticoagulants)
    if (
      currentMeds &&
      containsAny(currentMeds, ['warfarin', 'eliquis', 'apixaban', 'xarelto', 'rivaroxaban', 'aspirin', 'plavix', 'clopidogrel', 'مميع', 'وارفارين']) &&
      containsAny(name, NSAID_DRUGS)
    ) {
      alerts.push({
        severity: 'critical',
        drugName: name,
        category: 'medication',
        messageAr: `تداخل دوائي مهم: المريض يتناول مميعاً (${currentMeds}) — استخدام "${name}" يزيد خطر النزف. استبدله بـ Paracetamol.`,
        messageEn: `Bleeding interaction alert: Patient takes anticoagulant/antiplatelet (${currentMeds}). "${name}" raises bleeding risk.`,
      });
    }
  }

  return alerts;
}

export function getAlertText(alert: RxSafetyAlert, lang: Lang): string {
  return lang === 'ar' ? alert.messageAr : alert.messageEn;
}
