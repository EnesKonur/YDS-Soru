// ExamGo - Çoklu İngilizce Dil Sınavı Profilleri, Alan Sınıflandırıcı & Puan Dönüştürücü (exam-profiles.js)

const EXAM_PROFILES = {
  yds: {
    id: 'yds',
    name: 'YDS / e-YDS',
    shortName: 'YDS',
    badge: 'YDS • Akademik & Kamu',
    subtitle: 'YDS / e-YDS 80 Soruluk Sınav Sistemi',
    scoreType: 'yds_100',
    unitLabel: 'Puan',
    maxScore: 100,
    targets: [55, 70, 80, 90],
    defaultTarget: 70,
    domain: 'all',
    priorityCategories: ['Kelime Bilgisi', 'Dilbilgisi', 'Cloze Test', 'Cümle Tamamlama', 'Okuma Anlama'],
    upcomingExam: { title: '2027-YDS/1 Sınavı', date: '2027-03-28', label: '28 Mart 2027 • Pazar' },
    description: '80 soruda doğru × 1,25 puan sistemi (yanlış doğruyu götürmez).'
  },
  yokdil_fen: {
    id: 'yokdil_fen',
    name: 'YÖKDİL Fen',
    shortName: 'YÖKDİL Fen',
    badge: 'YÖKDİL • Fen Bilimleri',
    subtitle: 'YÖKDİL Fen Bilimleri Hazırlığı',
    scoreType: 'yds_100',
    unitLabel: 'Puan',
    maxScore: 100,
    targets: [55, 65, 75, 85],
    defaultTarget: 65,
    domain: 'fen',
    priorityCategories: ['Kelime Bilgisi', 'Dilbilgisi', 'Cloze Test', 'Ceviri', 'Okuma Anlama'],
    upcomingExam: { title: '2027-YÖKDİL/1 (Fen)', date: '2027-02-28', label: '28 Şubat 2027 • Pazar' },
    description: 'Mühendislik, doğa, uzay, çevre ve teknoloji odaklı kelime ve okumalar.'
  },
  yokdil_saglik: {
    id: 'yokdil_saglik',
    name: 'YÖKDİL Sağlık',
    shortName: 'YÖKDİL Sağlık',
    badge: 'YÖKDİL • Sağlık Bilimleri',
    subtitle: 'YÖKDİL Sağlık Bilimleri Hazırlığı',
    scoreType: 'yds_100',
    unitLabel: 'Puan',
    maxScore: 100,
    targets: [55, 65, 75, 85],
    defaultTarget: 65,
    domain: 'saglik',
    priorityCategories: ['Kelime Bilgisi', 'Dilbilgisi', 'Cloze Test', 'Ceviri', 'Okuma Anlama'],
    upcomingExam: { title: '2027-YÖKDİL/1 (Sağlık)', date: '2027-02-28', label: '28 Şubat 2027 • Pazar' },
    description: 'Tıp, biyoloji, klinik araştırmalar ve halk sağlığı odaklı kelime ve metinler.'
  },
  yokdil_sosyal: {
    id: 'yokdil_sosyal',
    name: 'YÖKDİL Sosyal',
    shortName: 'YÖKDİL Sosyal',
    badge: 'YÖKDİL • Sosyal Bilimler',
    subtitle: 'YÖKDİL Sosyal Bilimler Hazırlığı',
    scoreType: 'yds_100',
    unitLabel: 'Puan',
    maxScore: 100,
    targets: [55, 65, 75, 85],
    defaultTarget: 65,
    domain: 'sosyal',
    priorityCategories: ['Kelime Bilgisi', 'Dilbilgisi', 'Cümle Tamamlama', 'Paragraf Tamamlama', 'Okuma Anlama'],
    upcomingExam: { title: '2027-YÖKDİL/1 (Sosyal)', date: '2027-02-28', label: '28 Şubat 2027 • Pazar' },
    description: 'Tarih, psikoloji, sosyoloji, ekonomi ve edebiyat odaklı kelime ve metinler.'
  },
  ydt: {
    id: 'ydt',
    name: 'YDT (YKS-Dil)',
    shortName: 'YDT',
    badge: 'YKS-Dil • 80 Soru Net',
    subtitle: 'YKS Yabancı Dil Testi Hazırlığı',
    scoreType: 'ydt_net_80',
    unitLabel: 'Net',
    maxScore: 80,
    targets: [45, 55, 65, 72],
    defaultTarget: 60,
    domain: 'ydt',
    priorityCategories: ['Kelime Bilgisi', 'Dilbilgisi', 'Diyalog Tamamlama', 'Anlamca En Yakın Cümle', 'Okuma Anlama'],
    upcomingExam: { title: '2027-YDT (YKS-Dil)', date: '2027-06-20', label: '20 Haziran 2027 • Pazar' },
    description: '4 yanlış 1 doğruyu götürür (Doğru - Yanlış / 4) net hesaplama sistemi.'
  },
  proficiency: {
    id: 'proficiency',
    name: 'Hazırlık Atlama',
    shortName: 'Proficiency',
    badge: 'Üniversite Muafiyet',
    subtitle: 'Üniversite Hazırlık Atlama & Muafiyet',
    scoreType: 'yds_100',
    unitLabel: 'Puan',
    maxScore: 100,
    targets: [60, 70, 80, 90],
    defaultTarget: 70,
    domain: 'proficiency',
    priorityCategories: ['Kelime Bilgisi', 'Dilbilgisi', 'Cloze Test', 'Okuma Anlama', 'Paragraf Tamamlama'],
    upcomingExam: { title: 'Üniversite Muafiyet Sınavı', date: '2027-01-25', label: 'Ocak / Haziran / Eylül Dönemleri' },
    description: 'Reading, akademik kelime, bağlaçlar ve use-of-english odaklı hızlı hazırlık.'
  },
  tipdil: {
    id: 'tipdil',
    name: 'TIPDİL',
    shortName: 'TIPDİL',
    badge: 'TUS / DUS Dil Barajı',
    subtitle: 'TIPDİL Sağlık İngilizcesi Hazırlığı',
    scoreType: 'yds_100',
    unitLabel: 'Puan',
    maxScore: 100,
    targets: [50, 60, 70, 80],
    defaultTarget: 55,
    domain: 'saglik',
    priorityCategories: ['Kelime Bilgisi', 'Dilbilgisi', 'Cloze Test', 'Okuma Anlama', 'Cümle Tamamlama'],
    upcomingExam: { title: '2027-TIPDİL/1 Sınavı', date: '2027-03-14', label: 'Mart & Ağustos Dönemleri' },
    description: '50 baraj puanı için tıp terminolojisi ve yüksek getirili gramer/okuma setleri.'
  },
  ielts_toefl: {
    id: 'ielts_toefl',
    name: 'IELTS / TOEFL / PTE',
    shortName: 'IELTS/TOEFL',
    badge: 'Uluslararası Akademik',
    subtitle: 'IELTS, TOEFL & PTE Reading + Vocab',
    scoreType: 'ielts_band',
    unitLabel: 'Band',
    maxScore: 9,
    targets: [6.0, 6.5, 7.0, 8.0],
    defaultTarget: 6.5,
    domain: 'academic_c1',
    priorityCategories: ['Okuma Anlama', 'Kelime Bilgisi', 'Paragraf Tamamlama', 'Anlamca En Yakın Cümle'],
    upcomingExam: { title: 'Haftalık IELTS / TOEFL Oturumları', date: '2027-01-30', label: 'Her Hafta Sınav Takvimi' },
    description: 'Academic Word List (C1/C2), çıkarım okuma soruları ve eşanlamlı kelime gücü.'
  },
  general: {
    id: 'general',
    name: 'Genel Akademik İngilizce',
    shortName: 'Genel İngilizce',
    badge: 'B1–C1 Gelişim',
    subtitle: 'Günlük Akademik İngilizce & Kelime',
    scoreType: 'yds_100',
    unitLabel: 'Seviye',
    maxScore: 100,
    targets: [60, 75, 85, 95],
    defaultTarget: 75,
    domain: 'all',
    priorityCategories: ['Kelime Bilgisi', 'Okuma Anlama', 'Diyalog Tamamlama', 'Dilbilgisi'],
    upcomingExam: { title: 'Kişisel 30 Günlük Gelişim Hedefi', date: '2027-01-16', label: 'Günde 10 Dakika Rutin' },
    description: 'Sınav baskısı olmadan günde 5 dakika kelime, telaffuz ve okuma geliştirme.'
  }
};

const DOMAIN_KEYWORDS = {
  saglik: [
    'disease', 'patient', 'clinical', 'medical', 'health', 'brain', 'blood', 'immune', 'cell',
    'therapy', 'cancer', 'symptom', 'chronic', 'cardio', 'virus', 'bacteria', 'vaccine',
    'medicine', 'doctor', 'hospital', 'surgery', 'diagnosis', 'mental', 'sleep', 'nutrition',
    'gene', 'protein', 'muscle', 'tissue', 'organ', 'antibiotic', 'pain', 'infection',
    'mortality', 'vitamin', 'diet', 'hormone', 'nervous', 'respiratory', 'dental'
  ],
  fen: [
    'energy', 'climate', 'species', 'quantum', 'carbon', 'planet', 'ocean', 'solar', 'robot',
    'engineering', 'chemical', 'physics', 'atmosphere', 'ecosystem', 'evolution', 'fossil',
    'water', 'soil', 'forest', 'temperature', 'satellite', 'algorithm', 'computer', 'digital',
    'network', 'laser', 'atom', 'molecule', 'particle', 'geology', 'earthquake', 'wildlife',
    'agricultural', 'crop', 'biodiversity', 'renewable', 'emission', 'telescope', 'astron'
  ],
  sosyal: [
    'society', 'history', 'culture', 'economy', 'economic', 'political', 'ancient', 'empire',
    'language', 'education', 'psychology', 'philosoph', 'literature', 'art', 'museum', 'law',
    'policy', 'government', 'urban', 'population', 'trade', 'civilization', 'archaeolog',
    'social', 'behavior', 'tradition', 'community', 'media', 'ethics', 'moral', 'democracy',
    'religion', 'century', 'medieval', 'author', 'novel', 'linguistic'
  ]
};

const CONJUNCTION_WORDS = new Set([
  'although', 'though', 'even though', 'despite', 'in spite of', 'whereas', 'while',
  'however', 'nevertheless', 'nonetheless', 'moreover', 'furthermore', 'therefore',
  'consequently', 'thus', 'hence', 'because', 'since', 'unless', 'provided', 'whereas',
  'meanwhile', 'instead', 'otherwise', 'regardless', 'albeit', 'thereby', 'moreover'
]);

const DOMAIN_PACK_LABELS = {
  recommended: 'Sınavıma Özel',
  all: 'Tüm Kelimeler',
  saglik: 'Sağlık & TIPDİL',
  fen: 'Fen & Teknoloji',
  sosyal: 'Sosyal Bilimler',
  ydt: 'YDT / Hazırlık Çekirdek',
  academic_c1: 'IELTS / TOEFL C1',
  conjunctions: 'Bağlaç & Kritik Yapılar'
};

class ExamProfileManager {
  constructor() {
    this.STORAGE_KEY = 'examgo_selected_exam_profile';
    this.TARGET_KEY = 'examgo_exam_score_target';
  }

  getAllProfiles() {
    return Object.values(EXAM_PROFILES);
  }

  getProfile(id) {
    return EXAM_PROFILES[id] || EXAM_PROFILES.yds;
  }

  getSelectedProfileId() {
    try {
      const saved = localStorage.getItem(this.STORAGE_KEY);
      return saved && EXAM_PROFILES[saved] ? saved : 'yds';
    } catch {
      return 'yds';
    }
  }

  getSelectedProfile() {
    return this.getProfile(this.getSelectedProfileId());
  }

  setSelectedProfile(id) {
    const profile = this.getProfile(id);
    try {
      localStorage.setItem(this.STORAGE_KEY, profile.id);
      const savedTarget = parseFloat(localStorage.getItem(this.TARGET_KEY) || '0');
      if (!savedTarget || !profile.targets.includes(savedTarget)) {
        localStorage.setItem(this.TARGET_KEY, String(profile.defaultTarget));
      }
    } catch {}
    return profile;
  }

  getTargetForProfile(profileId) {
    const profile = this.getProfile(profileId || this.getSelectedProfileId());
    try {
      const val = parseFloat(localStorage.getItem(this.TARGET_KEY) || '0');
      if (val && profile.targets.includes(val)) return val;
    } catch {}
    return profile.defaultTarget;
  }

  setTargetForProfile(value, profileId) {
    const profile = this.getProfile(profileId || this.getSelectedProfileId());
    const num = Number(value);
    const chosen = profile.targets.includes(num) ? num : profile.defaultTarget;
    try {
      localStorage.setItem(this.TARGET_KEY, String(chosen));
    } catch {}
    return chosen;
  }

  // Bir metni (soru veya kelime) çalışma anında alan etiketleriyle sınıflandır (orijinal veriyi değiştirmez)
  classifyDomainTags(text = '', trMeaning = '', freq = 0) {
    const combined = `${text} ${trMeaning}`.toLowerCase();
    const tags = new Set();

    for (const [domain, keywords] of Object.entries(DOMAIN_KEYWORDS)) {
      if (keywords.some((kw) => combined.includes(kw))) {
        tags.add(domain);
      }
    }

    const cleanWord = String(text || '').trim().toLowerCase();
    if (CONJUNCTION_WORDS.has(cleanWord) || cleanWord.includes(' ')) {
      tags.add('conjunctions');
    }

    if (freq >= 100) {
      tags.add('ydt');
      tags.add('proficiency');
    }
    if (freq > 0 && freq < 140) {
      tags.add('academic_c1');
    }
    if (tags.size === 0) {
      tags.add('academic_c1');
      tags.add('ydt');
    }

    return Array.from(tags);
  }

  // 0-100 normalize başarı yüzdesinden (accuracy) seçili sınavın puan/net/band karşılığını üret
  formatMetricFromAccuracy(accuracyPct, profileId, stats = null) {
    const profile = this.getProfile(profileId || this.getSelectedProfileId());
    const pct = Math.max(0, Math.min(100, Number(accuracyPct) || 0));

    if (profile.scoreType === 'ydt_net_80') {
      // Eğer elimizde gerçek doğru/yanlış varsa 80 soruya ölçekli net hesabı
      let net = (pct / 100) * 80 - ((100 - pct) / 100) * 80 * 0.25;
      if (stats && stats.total > 0) {
        const cRate = stats.correct / stats.total;
        const wRate = (stats.total - stats.correct) / stats.total;
        net = (cRate * 80) - (wRate * 80 * 0.25);
      }
      net = Math.max(0, Math.min(80, Math.round(net * 4) / 4));
      return {
        value: net,
        display: `${net.toFixed(1)} Net`,
        percentOfTarget: Math.min(100, Math.round((net / this.getTargetForProfile(profile.id)) * 100)),
        bandLabel: this.getCefrBandLabel(pct)
      };
    }

    if (profile.scoreType === 'ielts_band') {
      const band = this.percentToIeltsBand(pct);
      const target = this.getTargetForProfile(profile.id);
      return {
        value: band,
        display: `Band ${band.toFixed(1)}`,
        percentOfTarget: Math.min(100, Math.round((band / target) * 100)),
        bandLabel: `TOEFL ~${this.percentToToefl(pct)}`
      };
    }

    const score = Math.round(pct * 10) / 10;
    const target = this.getTargetForProfile(profile.id);
    return {
      value: score,
      display: `${score.toFixed(1)} ${profile.unitLabel}`,
      percentOfTarget: Math.min(100, Math.round((score / target) * 100)),
      bandLabel: this.getYdsLevelBadge(score, profile.id)
    };
  }

  getYdsLevelBadge(score, profileId = 'yds') {
    if (score >= 90) return 'A Seviyesi (İleri)';
    if (score >= 80) return 'B Seviyesi (Çok İyi)';
    if (score >= 70) return 'C Seviyesi (İyi)';
    if (score >= 60) return 'D Seviyesi (Orta-Üst)';
    if (score >= 50) return profileId === 'tipdil' ? 'TIPDİL Barajı Geçildi' : 'E Seviyesi (Temel)';
    return 'Gelişim Aşaması';
  }

  getCefrBandLabel(pct) {
    if (pct >= 88) return 'C2 Mastery';
    if (pct >= 74) return 'C1 Advanced';
    if (pct >= 58) return 'B2 Upper-Int';
    if (pct >= 42) return 'B1 Intermediate';
    return 'A2 Foundation';
  }

  percentToIeltsBand(pct) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    const raw = 4.0 + (p / 100) * 5.0;
    return Math.round(raw * 2) / 2;
  }

  percentToToefl(pct) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    return Math.round(32 + (p / 100) * 88);
  }

  percentToPte(pct) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    return Math.round(30 + (p / 100) * 60);
  }

  // Sınav Puanı Eşdeğerlik Dönüştürücüsü (ÖSYM/YÖK tabanlı yaklaşım)
  convertScore(fromType, rawValue) {
    const v = Number(rawValue);
    if (isNaN(v)) return null;

    let ydsEquiv = 0;
    if (fromType === 'yds' || fromType === 'yokdil' || fromType === 'tipdil') {
      ydsEquiv = Math.max(0, Math.min(100, v));
    } else if (fromType === 'ydt_net') {
      // 80 soruluk YDT netinden yaklaşık YDS puanına dönüşüm
      const net = Math.max(0, Math.min(80, v));
      ydsEquiv = Math.max(0, Math.min(100, (net / 80) * 100));
    } else if (fromType === 'ielts') {
      const band = Math.max(4.0, Math.min(9.0, v));
      ydsEquiv = Math.max(30, Math.min(100, ((band - 4.0) / 5.0) * 70 + 30));
    } else if (fromType === 'toefl') {
      const toefl = Math.max(0, Math.min(120, v));
      ydsEquiv = Math.max(20, Math.min(100, (toefl / 120) * 100));
    } else if (fromType === 'pte') {
      const pte = Math.max(10, Math.min(90, v));
      ydsEquiv = Math.max(20, Math.min(100, ((pte - 10) / 80) * 100));
    }

    const ydtNet = Math.round(((ydsEquiv / 100) * 80) * 4) / 4;
    const ielts = Math.round((4.0 + (Math.max(0, ydsEquiv - 30) / 70) * 5.0) * 2) / 2;
    const toefl = Math.round((ydsEquiv / 100) * 120);
    const pte = Math.round(10 + (ydsEquiv / 100) * 80);

    return {
      yds: Math.round(ydsEquiv * 10) / 10,
      yokdil: Math.round(Math.min(100, ydsEquiv + 3.5) * 10) / 10,
      ydtNet: Math.min(80, Math.max(0, ydtNet)),
      ielts: Math.min(9.0, Math.max(4.0, ielts)),
      toefl: Math.min(120, Math.max(0, toefl)),
      pte: Math.min(90, Math.max(10, pte)),
      cefr: this.getCefrBandLabel(ydsEquiv)
    };
  }
}

if (typeof window !== 'undefined') {
  window.EXAM_PROFILES = EXAM_PROFILES;
  window.DOMAIN_PACK_LABELS = DOMAIN_PACK_LABELS;
  window.examProfileManager = new ExamProfileManager();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { EXAM_PROFILES, DOMAIN_PACK_LABELS, ExamProfileManager };
}
