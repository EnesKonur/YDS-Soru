/**
 * Brand, schedule, theme, and safe-zone configuration for ExamGo Instagram Studio.
 */

export const BRAND_CONFIG = {
  appName: 'ExamGo',
  handle: process.env.IG_HANDLE || '@examgo_yds',
  ctaUrl: process.env.APP_CTA_URL || 'https://eneskonur.github.io/indir?src=ig',
  shortCtaUrl: 'eneskonur.github.io/indir',
  timezone: 'Europe/Istanbul',
  dailyRunTimeLabel: '19:00 TRT',
  maxRevisions: 2,
  approvalThreshold: 82
};

export const UPCOMING_EXAMS = [
  { id: 'yokdil_1', name: '2027 YÖKDİL/1', date: '2027-02-28' },
  { id: 'yds_1', name: '2027 YDS/1', date: '2027-03-28' },
  { id: 'ydt_1', name: '2027 YDT', date: '2027-06-20' }
];

// Weekday index in JS Date.getDay(): 0=Sun, 1=Mon, ..., 6=Sat
export const WEEKLY_FORMAT_ROTATION = {
  0: 'carousel', // Pazar
  1: 'carousel', // Pazartesi
  2: 'carousel', // Salı
  3: 'reel',     // Çarşamba
  4: 'carousel', // Perşembe
  5: 'single',   // Cuma
  6: 'reel'      // Cumartesi
};

export const PILLARS = [
  {
    id: 'osym_trap_quiz',
    label: 'ÖSYM Tuzak Sorusu',
    goal: 'Yüksek yorum ve kaydetme — adayların %70+ yanıldığı gerçek soru analizi'
  },
  {
    id: 'word_in_context',
    label: 'Gerçek Soruda Kelime Avı',
    goal: 'ExamGo kelime arama özelliğini göstererek uygulama indirme dönüşümü'
  },
  {
    id: 'ten_second_tactic',
    label: '10 Saniyede Net Taktik',
    goal: 'Bağlaç/edat/zaman ayrımı kuralını net şema ve soruyla öğretmek'
  },
  {
    id: 'exam_countdown_vocab',
    label: 'Sınav Geri Sayımı & Kritik 3 Kelime',
    goal: '2027 YÖKDİL/YDS aciliyet hissi + paylaşılabilir akademik kelime kartı'
  }
];

export const THEMES = {
  midnight_indigo: {
    id: 'midnight_indigo',
    name: 'Gece Akademi',
    appTheme: 'dark',
    bgGradient: 'linear-gradient(155deg, #0b1026 0%, #171e45 55%, #0f172a 100%)',
    cardBg: 'rgba(15, 23, 42, 0.84)',
    cardBorder: 'rgba(129, 140, 248, 0.35)',
    textPrimary: '#f8fafc',
    textSecondary: '#cbd5e1',
    accent: '#818cf8',
    accentStrong: '#6366f1',
    accentSoft: 'rgba(99, 102, 241, 0.18)',
    badgeText: '#e0e7ff',
    success: '#34d399',
    danger: '#fb7185',
    orbA: 'rgba(99, 102, 241, 0.34)',
    orbB: 'rgba(56, 189, 248, 0.24)'
  },
  academic_ivory: {
    id: 'academic_ivory',
    name: 'Editorial Kağıt',
    appTheme: 'light',
    bgGradient: 'linear-gradient(155deg, #f8fafc 0%, #eef2ff 55%, #f1f5f9 100%)',
    cardBg: 'rgba(255, 255, 255, 0.94)',
    cardBorder: 'rgba(79, 70, 229, 0.22)',
    textPrimary: '#0f172a',
    textSecondary: '#475569',
    accent: '#4f46e5',
    accentStrong: '#4338ca',
    accentSoft: 'rgba(79, 70, 229, 0.10)',
    badgeText: '#312e81',
    success: '#059669',
    danger: '#e11d48',
    orbA: 'rgba(79, 70, 229, 0.14)',
    orbB: 'rgba(14, 165, 233, 0.14)'
  },
  emerald_sprint: {
    id: 'emerald_sprint',
    name: 'Zümrüt Sprint',
    appTheme: 'dark',
    bgGradient: 'linear-gradient(155deg, #052e2b 0%, #064e3b 52%, #0f172a 100%)',
    cardBg: 'rgba(6, 40, 34, 0.86)',
    cardBorder: 'rgba(52, 211, 153, 0.35)',
    textPrimary: '#f8fafc',
    textSecondary: '#d1fae5',
    accent: '#34d399',
    accentStrong: '#10b981',
    accentSoft: 'rgba(16, 185, 129, 0.20)',
    badgeText: '#d1fae5',
    success: '#34d399',
    danger: '#fda4af',
    orbA: 'rgba(16, 185, 129, 0.30)',
    orbB: 'rgba(45, 212, 191, 0.20)'
  },
  crimson_trap: {
    id: 'crimson_trap',
    name: 'ÖSYM Tuzak Alarmı',
    appTheme: 'dark',
    bgGradient: 'linear-gradient(155deg, #1f0a17 0%, #3b0d24 52%, #111827 100%)',
    cardBg: 'rgba(24, 16, 29, 0.88)',
    cardBorder: 'rgba(251, 113, 133, 0.38)',
    textPrimary: '#fff1f2',
    textSecondary: '#e2e8f0',
    accent: '#fb7185',
    accentStrong: '#f43f5e',
    accentSoft: 'rgba(244, 63, 94, 0.20)',
    badgeText: '#ffe4e6',
    success: '#34d399',
    danger: '#fb7185',
    orbA: 'rgba(244, 63, 94, 0.28)',
    orbB: 'rgba(251, 191, 36, 0.16)'
  }
};

export const CANVAS_SPECS = {
  feed: { width: 1080, height: 1350, aspectRatio: '4:5', safeMargin: 64 },
  reel: {
    width: 1080,
    height: 1920,
    aspectRatio: '9:16',
    safeTop: 220,
    safeBottom: 420,
    safeRight: 140,
    safeLeft: 68
  }
};
