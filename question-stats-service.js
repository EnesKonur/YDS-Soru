// YDS Soru Filtreleme - Topluluk Soru Çözülme & Başarı İstatistiği Servisi (question-stats-service.js)
// Cloud Firestore tabanlı kota dostu, atomik batch çalışan istatistik altyapısı

class QuestionStatsService {
  constructor() {
    this.db = null;
    this.isInitialized = false;
    this.initPromise = null;

    // Bellek içi önbellek (Memory Cache)
    // Yapı: { [testId]: { [questionId]: { total: number, correct: number } } }
    this.statsCache = {};

    // Oturum süresince gönderilmeyi bekleyen cevaplar (Alıştırma modu için tampon)
    this.pendingPracticeSubmissions = [];

    // Firebase Proje Yapılandırması (examgo-yds)
    this.firebaseConfig = {
      apiKey: "AIzaSyBoUY4qc7OZpD9fP7wew7fi3AjB94pV2rY",
      authDomain: "examgo-yds.firebaseapp.com",
      projectId: "examgo-yds",
      storageBucket: "examgo-yds.firebasestorage.app",
      messagingSenderId: "842990064495",
      appId: "1:842990064495:web:a3218e76f64e357c094e9a",
      measurementId: "G-5BK7EH023R"
    };

    // Cold start eşiği: 20'den az çözülen sorular arayüzde gösterilmez
    this.COLD_START_THRESHOLD = 20;

    this.init();
  }

  // Firebase Yapılandırmasını dinamik olarak güncelleme imkanı (gerekirse)
  configure(customConfig) {
    if (customConfig && typeof customConfig === 'object') {
      this.firebaseConfig = { ...this.firebaseConfig, ...customConfig };
      this.isInitialized = false;
      this.db = null;
      this.init();
    }
  }

  async init() {
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        // Firebase Compat kütüphanesi yüklü mü kontrol et
        if (typeof window.firebase === 'undefined') {
          console.log('[QuestionStatsService] Firebase SDK henüz yüklenmedi veya çevrimdışı.');
          this.initPromise = null;
          return false;
        }

        // Firebase App'i başlat veya mevcut olanı al
        let app;
        if (!window.firebase.apps || window.firebase.apps.length === 0) {
          app = window.firebase.initializeApp(this.firebaseConfig);
        } else {
          app = window.firebase.app();
        }

        this.db = window.firebase.firestore();
        try {
          this.db.settings({ experimentalAutoDetectLongPolling: true, merge: true });
        } catch (_) {}
        this.isInitialized = true;
        console.log('[QuestionStatsService] Cloud Firestore bağlantısı hazır.');
        return true;
      } catch (err) {
        console.warn('[QuestionStatsService] Firestore başlatılamadı (çevrimdışı mod):', err?.message || err);
        this.isInitialized = false;
        this.initPromise = null;
        return false;
      }
    })();

    return this.initPromise;
  }

  // Soru nesnesinden veya ID'sinden ilgili doküman testId'sini tespit eder
  resolveTestId(questionOrId) {
    if (!questionOrId) return "practice_all";
    const qid = typeof questionOrId === 'string' ? questionOrId : questionOrId.id;
    if (!qid) return "practice_all";

    // Deneme soruları: yds-2025-yds1-42 -> yds-2025-yds1
    if (qid.startsWith('yds-')) {
      const parts = qid.split('-');
      if (parts.length >= 3) {
        return `${parts[0]}-${parts[1]}-${parts[2]}`;
      }
    }

    // Alıştırma soruları: practice-1 ... practice-227 tek dokümanda gruplanır
    if (qid.startsWith('practice-')) {
      return "practice_all";
    }

    return "practice_all";
  }

  /**
   * 1. fetchTestStats(testId: string)
   * question_stats/{testId} dokümanını tek seferde çeker.
   * Hata durumunda veya internet yoksa sessizce null döner.
   * Veriyi test süresince bellekte (statsCache) saklar.
   */
  async fetchTestStats(testId) {
    if (!testId) return null;

    // Bellekte zaten varsa anında dön (kota dostu sıfır network)
    if (this.statsCache[testId]) {
      return this.statsCache[testId];
    }

    try {
      const ready = await this.init();
      if (!ready || !this.db) {
        return null;
      }

      const docRef = this.db.collection('question_stats').doc(testId);
      const snapshot = await docRef.get();

      if (snapshot.exists) {
        const data = this._normalizeStatsDoc(snapshot.data() || {});
        this.statsCache[testId] = data;
        return data;
      } else {
        // Doküman henüz yoksa boş map sakla
        this.statsCache[testId] = {};
        return this.statsCache[testId];
      }
    } catch (err) {
      // Çevrimdışı veya ağ hatası: sessizce null dön, ana akışı asla bloklama
      console.warn(`[QuestionStatsService] fetchTestStats(${testId}) atlandı:`, err?.message || err);
      return null;
    }
  }

  /**
   * Firestore dokümanındaki hem yeni iç içe map'leri ({ "practice-1": { total, correct } })
   * hem de eski v1.3.0 düz noktalı alanları ({ "practice-1.total": 1 }) birleştirerek normalize eder.
   */
  _normalizeStatsDoc(rawData) {
    const normalized = {};
    Object.entries(rawData || {}).forEach(([key, val]) => {
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        if (!normalized[key]) {
          normalized[key] = { total: 0, correct: 0 };
        }
        normalized[key].total += Number(val.total) || 0;
        normalized[key].correct += Number(val.correct) || 0;
      } else if (key.endsWith('.total')) {
        const baseId = key.slice(0, -6);
        if (!normalized[baseId]) {
          normalized[baseId] = { total: 0, correct: 0 };
        }
        normalized[baseId].total += Number(val) || 0;
      } else if (key.endsWith('.correct')) {
        const baseId = key.slice(0, -8);
        if (!normalized[baseId]) {
          normalized[baseId] = { total: 0, correct: 0 };
        }
        normalized[baseId].correct += Number(val) || 0;
      }
    });
    return normalized;
  }

  /**
   * Bellekteki veriden tek bir soruya ait istatistiği getirir.
   * Döndürür: { total: number, correct: number } | null
   */
  getQuestionStat(testId, questionId) {
    if (!testId || !questionId) return null;
    const testData = this.statsCache[testId];
    if (!testData) return null;
    if (testData[questionId]) return testData[questionId];

    const flatTotalKey = `${questionId}.total`;
    const flatCorrectKey = `${questionId}.correct`;
    if (testData[flatTotalKey] !== undefined || testData[flatCorrectKey] !== undefined) {
      return {
        total: Number(testData[flatTotalKey]) || 0,
        correct: Number(testData[flatCorrectKey]) || 0
      };
    }
    return null;
  }

  /**
   * 2. submitTestStats(testId: string, results: Array<{ questionId: string, isCorrect: boolean }>)
   * Test tamamlandığında veya sonlandırıldığında tetiklenir.
   * Firestore FieldValue.increment(1) kullanarak yarış durumlarını (race condition)
   * önleyecek atomik bir toplu güncelleme yapar.
   * İşlem arka planda (fire-and-forget) çalışır.
   */
  async submitTestStats(testId, results) {
    if (!testId || !Array.isArray(results) || results.length === 0) {
      return;
    }

    // 1. Önce bellek içi cache'i anında güncelle (kullanıcı arayüzde gecikmesiz görsün)
    if (!this.statsCache[testId]) {
      this.statsCache[testId] = {};
    }
    const currentTestCache = this.statsCache[testId];
    results.forEach(r => {
      if (!r || !r.questionId) return;
      if (!currentTestCache[r.questionId]) {
        currentTestCache[r.questionId] = { total: 0, correct: 0 };
      }
      currentTestCache[r.questionId].total += 1;
      if (r.isCorrect) {
        currentTestCache[r.questionId].correct += 1;
      }
    });

    // 2. Firestore'a fire-and-forget atomik güncelleme gönder
    this._performAtomicSubmit(testId, results).catch(err => {
      console.warn(`[QuestionStatsService] submitTestStats(${testId}) arka plan gönderimi başarısız:`, err?.message || err);
    });
  }

  async _performAtomicSubmit(testId, results) {
    const ready = await this.init();
    if (!ready || !this.db || !window.firebase?.firestore?.FieldValue) {
      return;
    }

    const { increment } = window.firebase.firestore.FieldValue;
    const counts = {};

    results.forEach(r => {
      if (!r || !r.questionId) return;
      if (!counts[r.questionId]) {
        counts[r.questionId] = { total: 0, correct: 0 };
      }
      counts[r.questionId].total += 1;
      if (r.isCorrect) {
        counts[r.questionId].correct += 1;
      }
    });

    const updates = {};
    Object.entries(counts).forEach(([qid, c]) => {
      const entry = { total: increment(c.total) };
      if (c.correct > 0) {
        entry.correct = increment(c.correct);
      }
      updates[qid] = entry;
    });

    if (Object.keys(updates).length === 0) return;

    const docRef = this.db.collection('question_stats').doc(testId);
    await docRef.set(updates, { merge: true });
    console.log(`[QuestionStatsService] ${results.length} sorunun istatistiği Firestore'a atomik olarak aktarıldı (${testId}).`);
  }

  // --- Kota Dostu Haftalık Topluluk Ligi (question_stats/weekly_league_YYYY_WW tek dokümanı) ---
  getCurrentWeekKey() {
    const d = new Date();
    const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
    return `weekly_league_${utc.getUTCFullYear()}_W${String(weekNo).padStart(2, '0')}`;
  }

  getLocalLeagueUid() {
    try {
      let uid = localStorage.getItem('examgo_league_uid');
      if (!uid) {
        uid = 'u_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
        localStorage.setItem('examgo_league_uid', uid);
      }
      return uid;
    } catch {
      return 'u_local';
    }
  }

  async fetchWeeklyLeague(forceRefresh = false) {
    const weekDocId = this.getCurrentWeekKey();
    if (!forceRefresh && this.statsCache[weekDocId]?.entries) {
      return this.statsCache[weekDocId].entries;
    }

    try {
      const ready = await this.init();
      if (!ready || !this.db) return null;

      const snap = await this.db.collection('question_stats').doc(weekDocId).get();
      const raw = snap.exists ? (snap.data() || {}) : {};
      const entries = [];
      Object.entries(raw).forEach(([uid, val]) => {
        if (val && typeof val === 'object' && typeof val.xp === 'number') {
          entries.push({
            uid,
            name: String(val.name || 'Aday').slice(0, 22),
            exam: String(val.exam || 'YDS'),
            xp: Number(val.xp) || 0,
            ts: Number(val.ts) || 0
          });
        }
      });
      entries.sort((a, b) => b.xp - a.xp);
      this.statsCache[weekDocId] = { entries: entries.slice(0, 30) };
      return this.statsCache[weekDocId].entries;
    } catch (err) {
      console.warn('[QuestionStatsService] Haftalık lig okunamadı:', err?.message || err);
      return null;
    }
  }

  async submitWeeklyLeagueXp(name, examShortName, weeklyXp) {
    const xp = Math.max(0, Math.round(Number(weeklyXp) || 0));
    if (xp <= 0) return false;
    const weekDocId = this.getCurrentWeekKey();
    const uid = this.getLocalLeagueUid();
    const safeName = String(name || 'Aday').trim().slice(0, 20) || 'Aday';
    const safeExam = String(examShortName || 'YDS').slice(0, 14);

    try {
      const ready = await this.init();
      if (!ready || !this.db) return false;
      await this.db.collection('question_stats').doc(weekDocId).set({
        [uid]: {
          name: safeName,
          exam: safeExam,
          xp,
          ts: Date.now()
        }
      }, { merge: true });
      delete this.statsCache[weekDocId];
      return true;
    } catch (err) {
      console.warn('[QuestionStatsService] Haftalık lig güncellenemedi:', err?.message || err);
      return false;
    }
  }

  // --- Arkadaşlarla Ortak Soru Çözüm & Düello Odaları (question_stats/duel_room_<CODE>) ---
  normalizeDuelRoomCode(raw) {
    let s = String(raw || '').trim().toUpperCase();
    if (!s) return '';

    // Eğer kullanıcı paylaşım metni veya link yapıştırdıysa ?room= veya ?challenge= içinden kodu çıkar
    const linkMatch = s.match(/(?:ROOM|CHALLENGE)=([A-Z0-9-]{4,20})/i);
    if (linkMatch && linkMatch[1]) {
      s = linkMatch[1].toUpperCase();
    } else if (s.includes(' ')) {
      const codeToken = s.match(/\b(?:EG-[A-F0-9]{4}(?:-\d+S\d+)?|[0-9A-F]{4}[5A][0-6]|[A-Z0-9]{6})\b/);
      if (codeToken && codeToken[0]) {
        s = codeToken[0].toUpperCase();
      }
    }

    s = s.replace(/[^A-Z0-9-]/g, '');
    if (!s) return '';

    // Eski format EG-7B2C veya EG-7B2C-4S68 ise olduğu gibi dön (uyumluluk)
    if (s.startsWith('EG-')) {
      return s;
    }
    // Tireleri kaldırıp 6 haneli standart oda kodunu al
    return s.replace(/-/g, '').slice(0, 8);
  }

  _normalizeDuelRoomDoc(code, rawData) {
    const d = rawData || {};
    const participantsMap = (d.participants && typeof d.participants === 'object') ? d.participants : {};
    const participants = Object.values(participantsMap)
      .filter((p) => p && typeof p === 'object')
      .map((p) => {
        const cleanPicks = {};
        if (p.picks && typeof p.picks === 'object') {
          Object.entries(p.picks).forEach(([qid, pk]) => {
            if (pk && typeof pk === 'object' && pk.selected) {
              cleanPicks[String(qid)] = {
                selected: String(pk.selected).slice(0, 2),
                isCorrect: !!pk.isCorrect,
                ts: Number(pk.ts) || 0
              };
            }
          });
        }
        return {
          uid: String(p.uid || ''),
          name: String(p.name || 'Aday').slice(0, 22),
          exam: String(p.exam || 'YDS').slice(0, 16),
          status: String(p.status || 'lobby'),
          answered: Number(p.answered) || 0,
          correct: Number(p.correct) || 0,
          wrong: Number(p.wrong) || 0,
          total: Number(p.total) || Number(d.count) || 5,
          elapsedSec: Number(p.elapsedSec) || 0,
          isHost: !!p.isHost,
          picks: cleanPicks,
          updatedAt: Number(p.updatedAt) || 0
        };
      });

    // Önce bitiren/yüksek doğru, eşitlikte kısa süre, hâlâ çözenler arkada
    participants.sort((a, b) => {
      const aDone = a.status === 'finished' ? 1 : 0;
      const bDone = b.status === 'finished' ? 1 : 0;
      if (aDone !== bDone) return bDone - aDone;
      if (a.correct !== b.correct) return b.correct - a.correct;
      if (aDone && bDone && a.elapsedSec !== b.elapsedSec) return a.elapsedSec - b.elapsedSec;
      return (b.answered || 0) - (a.answered || 0);
    });

    return {
      roomCode: d.roomCode || code,
      hostUid: d.hostUid || '',
      hostName: d.hostName || 'Kurucu',
      category: d.category || 'all',
      count: Number(d.count) || (Array.isArray(d.questionIds) ? d.questionIds.length : 5) || 5,
      questionIds: Array.isArray(d.questionIds) ? d.questionIds : [],
      createdAt: Number(d.createdAt) || Date.now(),
      syncedFromCloud: true,
      participants
    };
  }

  async createOrJoinDuelRoom(code, roomMeta = null, participantState = null) {
    const cleanCode = this.normalizeDuelRoomCode(code);
    if (!cleanCode) return null;

    const uid = this.getLocalLeagueUid();
    const docId = `duel_room_${cleanCode}`;
    const payload = {
      roomCode: cleanCode,
      updatedAt: Date.now()
    };

    if (roomMeta && typeof roomMeta === 'object') {
      if (roomMeta.createdAt) payload.createdAt = roomMeta.createdAt;
      if (roomMeta.hostUid) payload.hostUid = roomMeta.hostUid;
      if (roomMeta.hostName) payload.hostName = String(roomMeta.hostName).slice(0, 22);
      if (roomMeta.category) payload.category = String(roomMeta.category);
      if (roomMeta.count) payload.count = Number(roomMeta.count) || 5;
      if (Array.isArray(roomMeta.questionIds) && roomMeta.questionIds.length > 0) {
        payload.questionIds = roomMeta.questionIds;
      }
    }

    if (participantState && typeof participantState === 'object') {
      const pUid = participantState.uid || uid;
      const pEntry = {
        uid: pUid,
        name: String(participantState.name || 'Aday').slice(0, 22),
        exam: String(participantState.exam || 'YDS').slice(0, 16),
        status: String(participantState.status || 'lobby'),
        answered: Number(participantState.answered) || 0,
        correct: Number(participantState.correct) || 0,
        wrong: Number(participantState.wrong) || 0,
        total: Number(participantState.total) || Number(roomMeta?.count) || 5,
        elapsedSec: Number(participantState.elapsedSec) || 0,
        isHost: !!participantState.isHost,
        updatedAt: Date.now()
      };
      if (participantState.picks && typeof participantState.picks === 'object') {
        const cleanPicks = {};
        Object.entries(participantState.picks).forEach(([qid, pk]) => {
          if (pk && typeof pk === 'object' && pk.selected) {
            cleanPicks[String(qid)] = {
              selected: String(pk.selected).slice(0, 2),
              isCorrect: !!pk.isCorrect,
              ts: Number(pk.ts) || Date.now()
            };
          }
        });
        pEntry.picks = cleanPicks;
      }
      payload.participants = { [pUid]: pEntry };
    }

    try {
      const ready = await this.init();
      if (!ready || !this.db) return null;
      const docRef = this.db.collection('question_stats').doc(docId);
      await docRef.set(payload, { merge: true });
      const snap = await docRef.get();
      if (snap.exists) {
        return this._normalizeDuelRoomDoc(cleanCode, snap.data());
      }
      return null;
    } catch (err) {
      console.warn(`[QuestionStatsService] createOrJoinDuelRoom(${cleanCode}) çevrimdışı/hata:`, err?.message || err);
      return null;
    }
  }

  async fetchDuelRoom(code) {
    const cleanCode = this.normalizeDuelRoomCode(code);
    if (!cleanCode) return null;
    try {
      const ready = await this.init();
      if (!ready || !this.db) return null;
      const snap = await this.db.collection('question_stats').doc(`duel_room_${cleanCode}`).get();
      if (!snap.exists) return null;
      return this._normalizeDuelRoomDoc(cleanCode, snap.data());
    } catch (err) {
      console.warn(`[QuestionStatsService] fetchDuelRoom(${cleanCode}) okunamadı:`, err?.message || err);
      return null;
    }
  }

  subscribeDuelRoom(code, onUpdate) {
    const cleanCode = this.normalizeDuelRoomCode(code);
    if (!cleanCode || typeof onUpdate !== 'function') return () => {};
    let unsub = null;
    let cancelled = false;

    this.init().then((ready) => {
      if (cancelled || !ready || !this.db) return;
      const docRef = this.db.collection('question_stats').doc(`duel_room_${cleanCode}`);
      unsub = docRef.onSnapshot((snap) => {
        if (!cancelled && snap && snap.exists) {
          onUpdate(this._normalizeDuelRoomDoc(cleanCode, snap.data()));
        }
      }, (err) => {
        console.warn(`[QuestionStatsService] subscribeDuelRoom(${cleanCode}) dinleyici uyarısı:`, err?.message || err);
      });
    }).catch(() => {});

    return () => {
      cancelled = true;
      if (typeof unsub === 'function') {
        try { unsub(); } catch (_) {}
      }
    };
  }
}

// Global servis tekil örneği
window.questionStatsService = new QuestionStatsService();
