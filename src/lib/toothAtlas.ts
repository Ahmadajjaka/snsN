import type { Lang, ToothCondition } from '../types';

export const TOOTH_ATLAS_IMAGES = {
  molar: '/src/assets/images/tooth_upper_molar_1797704129196.jpg',
  premolar: '/src/assets/images/tooth_upper_premolar_1797704129994.jpg',
  canine: '/src/assets/images/tooth_upper_canine_1797704129735.jpg',
  incisor: '/src/assets/images/tooth_upper_incisor_1797704130169.jpg',
  implant: '/src/assets/images/tooth_implant_specimen_1797704130448.jpg',
  occlusal: '/src/assets/images/tooth_occlusal_molar_1797704132865.jpg',
} as const;

export const TOOTH_SHORT_CODES: Record<ToothCondition, string> = {
  healthy: '',
  caries: 'C',
  filling: 'F',
  crown: 'CR',
  bridge: 'BR',
  implant: 'IMP',
  root_canal: 'RCT',
  extraction: 'EXT',
  missing: 'M',
  periodontal: 'P',
};

export interface ToothGeometry {
  src: string;
  width: number;
  height: number;
  flipX: boolean;
  flipY: boolean;
  isMolar: boolean;
  isDeciduous: boolean;
  toothClass: 'molar' | 'premolar' | 'canine' | 'incisor';
}

export function getToothGeometry(fdi: number, status?: ToothCondition, compact = false): ToothGeometry {
  const quadrant = Math.floor(fdi / 10);
  const unit = fdi % 10;
  const isDeciduous = quadrant >= 5;
  const isUpper = quadrant === 1 || quadrant === 2 || quadrant === 5 || quadrant === 6;
  const isRightSide = quadrant === 1 || quadrant === 4 || quadrant === 5 || quadrant === 8;

  let toothClass: ToothGeometry['toothClass'] = 'incisor';
  if (isDeciduous) {
    toothClass = unit >= 4 ? 'molar' : unit === 3 ? 'canine' : 'incisor';
  } else {
    toothClass = unit >= 6 ? 'molar' : unit >= 4 ? 'premolar' : unit === 3 ? 'canine' : 'incisor';
  }

  let baseSrc: string =
    toothClass === 'molar'
      ? TOOTH_ATLAS_IMAGES.molar
      : toothClass === 'premolar'
      ? TOOTH_ATLAS_IMAGES.premolar
      : toothClass === 'canine'
      ? TOOTH_ATLAS_IMAGES.canine
      : TOOTH_ATLAS_IMAGES.incisor;

  if (status === 'implant') {
    baseSrc = TOOTH_ATLAS_IMAGES.implant;
  }

  const scale = compact ? 0.68 : 1;
  const decidScale = isDeciduous ? 0.84 : 1;

  let width = 34;
  let height = 74;
  if (toothClass === 'molar') {
    width = unit === 8 ? 40 : unit === 7 ? 42 : 46;
    height = unit === 8 ? 72 : 76;
  } else if (toothClass === 'premolar') {
    width = 36;
    height = 74;
  } else if (toothClass === 'canine') {
    width = 34;
    height = 80;
  } else {
    // Central vs lateral incisor
    if (isUpper) {
      width = unit === 1 ? 37 : 31;
      height = unit === 1 ? 76 : 71;
    } else {
      width = unit === 1 ? 28 : 30;
      height = 68;
    }
  }

  return {
    src: baseSrc,
    width: Math.round(width * scale * decidScale),
    height: Math.round(height * scale * decidScale),
    flipX: !isRightSide,
    flipY: !isUpper,
    isMolar: toothClass === 'molar',
    isDeciduous,
    toothClass,
  };
}

export function getToothLabel(fdi: number, lang: Lang): string {
  const quadrant = Math.floor(fdi / 10);
  const unit = fdi % 10;
  const isUpper = quadrant === 1 || quadrant === 2 || quadrant === 5 || quadrant === 6;
  const isRight = quadrant === 1 || quadrant === 4 || quadrant === 5 || quadrant === 8;
  const isDecid = quadrant >= 5;

  const arch = isUpper ? (lang === 'ar' ? 'علوي' : 'Upper') : lang === 'ar' ? 'سفلي' : 'Lower';
  const side = isRight ? (lang === 'ar' ? 'أيمن' : 'Right') : lang === 'ar' ? 'أيسر' : 'Left';

  if (isDecid) {
    const namesAr: Record<number, string> = {
      1: 'قاطع مركزي لبني',
      2: 'قاطع جانبي لبني',
      3: 'ناب لبني',
      4: 'ضرس لبني أول',
      5: 'ضرس لبني ثانٍ',
    };
    const namesEn: Record<number, string> = {
      1: 'Primary Central Incisor',
      2: 'Primary Lateral Incisor',
      3: 'Primary Canine',
      4: 'Primary First Molar',
      5: 'Primary Second Molar',
    };
    return `${lang === 'ar' ? namesAr[unit] : namesEn[unit]} · ${arch} ${side}`;
  }

  const namesAr: Record<number, string> = {
    1: 'قاطع مركزي',
    2: 'قاطع جانبي',
    3: 'ناب',
    4: 'ضاحك أول',
    5: 'ضاحك ثانٍ',
    6: 'رحى أولى',
    7: 'رحى ثانية',
    8: 'رحى ثالثة (سن عقل)',
  };
  const namesEn: Record<number, string> = {
    1: 'Central Incisor',
    2: 'Lateral Incisor',
    3: 'Canine',
    4: 'First Premolar',
    5: 'Second Premolar',
    6: 'First Molar',
    7: 'Second Molar',
    8: 'Third Molar (Wisdom)',
  };
  return `${lang === 'ar' ? namesAr[unit] : namesEn[unit]} · ${arch} ${side}`;
}
