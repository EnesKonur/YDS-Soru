// YDS Kelime Antrenmanı (Tinder Tarzı Swipe & Flashcard Motoru)

class VocabTrainer {
  constructor() {
    this.vocabList = [];
    this.learnedVocab = new Set();
    this.unlearnedQueue = [];
    this.container = null;
    this.currentCard = null;
    this.isAnimating = false;
    this.swipeThreshold = 75;
    this.activeDeckKey = 'all';
    this.SRS_STORAGE_KEY = 'examgo_vocab_srs';
    this.SRS_INTERVALS_MS = {
      1: 12 * 60 * 60 * 1000,       // 12 saat
      2: 2 * 24 * 60 * 60 * 1000,   // 2 gün
      3: 5 * 24 * 60 * 60 * 1000,   // 5 gün
      4: 12 * 24 * 60 * 60 * 1000,  // 12 gün
      5: 30 * 24 * 60 * 60 * 1000   // 30 gün (Usta)
    };
    this.srsMap = {};

    this.init();
  }

  init() {
    try {
      const saved = localStorage.getItem('learned_vocab');
      if (saved) {
        this.learnedVocab = new Set(JSON.parse(saved));
      }
    } catch (e) {
      console.error('Error loading learned vocab:', e);
    }

    this.loadSRSData();
    this.loadVocabList();
  }

  loadSRSData() {
    try {
      const raw = localStorage.getItem(this.SRS_STORAGE_KEY);
      this.srsMap = raw ? (JSON.parse(raw) || {}) : {};
    } catch {
      this.srsMap = {};
    }

    // Mevcut learned_vocab verisini kayıpsız olarak Kutu 4'e migrate et
    let migrated = false;
    const now = Date.now();
    this.learnedVocab.forEach((word) => {
      const key = String(word || '').toLowerCase();
      if (key && !this.srsMap[key]) {
        this.srsMap[key] = {
          box: 4,
          nextReview: now + this.SRS_INTERVALS_MS[4],
          lastSeen: now,
          wrongCount: 0
        };
        migrated = true;
      }
    });
    if (migrated) this.saveSRSData();
  }

  saveSRSData() {
    try {
      localStorage.setItem(this.SRS_STORAGE_KEY, JSON.stringify(this.srsMap || {}));
    } catch (e) {}
  }

  loadVocabList() {
    if (typeof VOCAB_LIST !== 'undefined' && Array.isArray(VOCAB_LIST) && VOCAB_LIST.length > 0) {
      this.vocabList = VOCAB_LIST;
      this.prepareQueue();
    } else {
      setTimeout(() => {
        if (typeof VOCAB_LIST !== 'undefined' && Array.isArray(VOCAB_LIST)) {
          this.vocabList = VOCAB_LIST;
          this.prepareQueue();
        }
      }, 300);
    }
  }

  getVocabItemTags(item) {
    if (!item) return ['all'];
    if (Array.isArray(item._domainTags)) return item._domainTags;
    if (window.examProfileManager && typeof window.examProfileManager.classifyDomainTags === 'function') {
      item._domainTags = window.examProfileManager.classifyDomainTags(item.word, item.tr, item.freq || 0);
    } else {
      item._domainTags = ['ydt', 'academic_c1'];
    }
    return item._domainTags;
  }

  getSRSStats() {
    const now = Date.now();
    const counts = { due: 0, box1: 0, box2: 0, box3: 0, box4: 0, box5: 0 };
    Object.values(this.srsMap || {}).forEach((entry) => {
      if (!entry || !entry.box) return;
      const b = Math.max(1, Math.min(5, Number(entry.box) || 1));
      counts[`box${b}`] = (counts[`box${b}`] || 0) + 1;
      if ((entry.nextReview || 0) <= now) {
        counts.due++;
      }
    });
    return counts;
  }

  updateSRSStatsUI() {
    const s = this.getSRSStats();
    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
    setTxt('srsDueCountText', s.due);
    setTxt('srsBox1Count', s.box1);
    setTxt('srsBox2Count', s.box2);
    setTxt('srsBox3Count', s.box3);
    setTxt('srsBox4Count', s.box4);
    setTxt('srsBox5Count', s.box5);

    const badge = document.getElementById('bottomTabSrsBadge');
    if (badge) {
      if (s.due > 0) {
        badge.textContent = s.due > 99 ? '99+' : String(s.due);
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
    }
  }

  prepareQueue(deckKey = this.activeDeckKey || 'all') {
    if (!this.vocabList || this.vocabList.length === 0) {
      if (typeof VOCAB_LIST !== 'undefined' && Array.isArray(VOCAB_LIST)) {
        this.vocabList = VOCAB_LIST;
      }
    }
    this.activeDeckKey = deckKey || 'all';
    const now = Date.now();
    const list = this.vocabList || [];

    if (this.activeDeckKey === 'srs_due') {
      const dueItems = list.filter((v) => {
        const entry = this.srsMap[String(v.word || '').toLowerCase()];
        return entry && (entry.nextReview || 0) <= now;
      });
      if (dueItems.length > 0) {
        this.unlearnedQueue = dueItems.sort((a, b) => {
          const ea = this.srsMap[a.word.toLowerCase()]?.nextReview || 0;
          const eb = this.srsMap[b.word.toLowerCase()]?.nextReview || 0;
          return ea - eb;
        });
      } else {
        // Tekrarı gelen yoksa yeni öğrenilecek en sık kelimelerden 15 adet sun
        this.unlearnedQueue = list
          .filter((v) => !this.learnedVocab.has(v.word))
          .slice(0, 15)
          .sort(() => Math.random() - 0.5);
      }
      this.updateStats();
      this.updateSRSStatsUI();
      return;
    }

    let targetDomain = this.activeDeckKey;
    if (targetDomain === 'recommended') {
      const profile = window.examProfileManager?.getSelectedProfile();
      targetDomain = profile?.domain && profile.domain !== 'all' ? profile.domain : 'all';
    }

    let pool = list.filter((v) => !this.learnedVocab.has(v.word));
    if (targetDomain && targetDomain !== 'all') {
      const domainFiltered = pool.filter((v) => this.getVocabItemTags(v).includes(targetDomain));
      if (domainFiltered.length >= 10) {
        pool = domainFiltered;
      }
    }

    this.unlearnedQueue = pool.sort(() => Math.random() - 0.5);
    this.updateStats();
    this.updateSRSStatsUI();
  }

  updateStats() {
    const countEl = document.getElementById('vocabRemainingCount');
    if (countEl) {
      countEl.textContent = this.unlearnedQueue.length;
    }
    const badgeEl = document.getElementById('vocabLearnedBadge');
    if (badgeEl) {
      badgeEl.textContent = this.learnedVocab.size;
    }
  }

  start(deckKey = 'recommended') {
    window.ydsAdService?.resetVocabSession();
    this._returnTab = window.ydsApp?.currentMainTab || 'vocab';
    this.loadVocabList();
    this.prepareQueue(deckKey);

    ['homeView', 'studyHubView', 'vocabHubView', 'searchHubView', 'reportView', 'questionView'].forEach((id) => {
      document.getElementById(id)?.classList.add('hidden');
    });
    const vocabView = document.getElementById('vocabTrainingView');
    if (vocabView) vocabView.classList.remove('hidden');
    document.getElementById('bottomTabBar')?.classList.add('hidden');

    if (window.ydsApp) {
      window.ydsApp.currentView = 'vocab';
    }

    const backBtn = document.getElementById('headerBackHomeBtn');
    const brandTitle = document.getElementById('headerBrandTitle');
    const searchContainer = document.getElementById('headerSearchContainer');
    const filterBar = document.getElementById('filterBarContainer');
    const examBanner = document.getElementById('examModeBanner');

    if (backBtn) {
      backBtn.classList.remove('hidden');
      backBtn.classList.add('flex');
      backBtn.onclick = (e) => {
        if (e) e.preventDefault();
        this.exit();
      };
    }
    if (brandTitle) brandTitle.classList.add('hidden');
    if (searchContainer) searchContainer.classList.add('hidden');
    if (filterBar) filterBar.classList.add('hidden');
    if (examBanner) examBanner.classList.add('hidden');

    this.container = document.getElementById('vocabCardContainer');
    this.renderCards();
    window.ydsAdService?.showBanner();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  exit() {
    const vocabView = document.getElementById('vocabTrainingView');
    if (vocabView) vocabView.classList.add('hidden');

    if (window.ydsApp && typeof window.ydsApp.switchMainTab === 'function') {
      const targetTab = (this._returnTab && this._returnTab !== 'profile') ? this._returnTab : 'vocab';
      window.ydsApp.switchMainTab(targetTab, true);
      window.ydsAdService?.showBanner();
    } else if (window.ydsApp && typeof window.ydsApp.showHomeView === 'function') {
      window.ydsApp.showHomeView();
    } else {
      const homeView = document.getElementById('homeView');
      if (homeView) homeView.classList.remove('hidden');
      const backBtn = document.getElementById('headerBackHomeBtn');
      if (backBtn) {
        backBtn.classList.add('hidden');
        backBtn.classList.remove('flex');
      }
      const brandTitle = document.getElementById('headerBrandTitle');
      if (brandTitle) brandTitle.classList.remove('hidden');
    }
  }

  getWordOccurrenceCount(word) {
    if (window.ydsApp && typeof window.ydsApp.getExamOccurrenceCount === 'function') {
      const c = window.ydsApp.getExamOccurrenceCount(word);
      if (c > 0) return c;
    }
    const found = (this.vocabList || []).find(v => v.word.toLowerCase() === word.toLowerCase());
    return found ? found.freq : 1;
  }

  renderCards() {
    if (!this.container) {
      this.container = document.getElementById('vocabCardContainer');
      if (!this.container) return;
    }
    this.container.innerHTML = '';
    this.currentCard = null;

    if (this.unlearnedQueue.length === 0) {
      const isSrsMode = this.activeDeckKey === 'srs_due';
      const titleMsg = isSrsMode ? 'Bugünkü Tekrarlar Tamamlandı!' : 'Bu Paketteki Kelimeleri Bitirdin!';
      const descMsg = isSrsMode
        ? 'Harika iş! Tekrar zamanı gelen tüm kelimeleri gözden geçirdin. İstersen yeni kelimelerle devam edebilirsin.'
        : 'Seçili paketteki kelimeleri başarıyla tamamladın. Kelime merkezine dönebilir veya başka bir paket seçebilirsin.';
      this.container.innerHTML = `
        <div class="flex flex-col items-center justify-center h-full text-center p-6 bg-white dark:bg-gray-800 rounded-3xl shadow-xl border border-indigo-100 dark:border-gray-700 space-y-3">
          <div class="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center shadow-inner text-emerald-600 dark:text-emerald-400">
            <svg class="w-9 h-9" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z"/></svg>
          </div>
          <h3 class="text-xl font-black text-gray-900 dark:text-white">${titleMsg}</h3>
          <p class="text-xs sm:text-sm text-gray-500 dark:text-gray-400 max-w-xs">${descMsg}</p>
          <div class="w-full max-w-xs space-y-2 pt-2">
            <button type="button" onclick="window.vocabTrainer.start('recommended')" class="w-full py-3 px-4 bg-gradient-to-r from-indigo-600 to-violet-600 text-white rounded-2xl font-black text-xs sm:text-sm shadow-md active:scale-95 transition">
              Yeni Kelime Paketi Çalış
            </button>
            <button type="button" onclick="window.vocabTrainer.exit()" class="w-full py-2.5 px-4 bg-slate-100 dark:bg-gray-700 text-gray-800 dark:text-gray-100 rounded-2xl font-bold text-xs transition">
              Kelime Merkezine Dön
            </button>
            <button type="button" onclick="window.vocabTrainer.resetLearnedVocab()" class="text-[11px] font-bold text-gray-400 hover:text-rose-500 pt-1 inline-block">
              Öğrenilenleri Sıfırla
            </button>
          </div>
        </div>
      `;
      return;
    }

    // İlk 3 kartı al ve ters sırada ekle
    const cardsToRender = this.unlearnedQueue.slice(0, 3).reverse();

    cardsToRender.forEach((item, idx) => {
      const isTop = (idx === cardsToRender.length - 1);
      const qCount = this.getWordOccurrenceCount(item.word);
      const srsEntry = this.srsMap?.[String(item.word || '').toLowerCase()];
      const srsBox = srsEntry?.box ? Math.max(1, Math.min(5, Number(srsEntry.box))) : 1;
      const cardEl = document.createElement('div');
      cardEl.className = 'vocab-card';
      cardEl.dataset.word = item.word;

      // Türkçe anlamları virgülle ayrılmışsa diziye çevir
      const meanings = String(item.tr || '').split(',').map(m => m.trim()).filter(Boolean);

      cardEl.innerHTML = `
        <!-- ÖN YÜZ (İngilizce) -->
        <div class="vocab-card-face vocab-card-front bg-gradient-to-b from-white via-white to-slate-50 dark:from-gray-800 dark:via-gray-800 dark:to-gray-900">
          <!-- Üst Bilgi Barı -->
          <div class="flex items-center justify-between w-full z-10 pointer-events-auto">
            <div class="flex items-center space-x-1.5 px-3 py-1.5 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/80 text-[11px] font-black shadow-2xs">
              <svg class="w-3.5 h-3.5 text-amber-500" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M12.395 2.553a1 1 0 00-1.45-.385c-.345.23-.614.558-.822.88-.527.82-1.124 1.956-1.528 3.013a22.25 22.25 0 00-1.148 4.288A4.978 4.978 0 006 12a5 5 0 0010 0c0-.82-.2-1.594-.555-2.278a22.348 22.348 0 00-1.6-3.84c-.392-.74-.82-1.47-1.45-2.329zm-3.82 8.64a3 3 0 015.425 0c.26.474.4.998.4 1.54 0 1.657-1.343 3-3 3s-3-1.343-3-3c0-.542.14-1.066.4-1.54z" clip-rule="evenodd"/></svg>
              <span>Sınavlarda ${item.freq} Kez • Kutu ${srsBox}</span>
            </div>
            
            <button type="button" class="goToQuestionsBtn flex items-center space-x-1 px-3 py-1.5 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 text-white text-[11px] font-extrabold shadow-sm shadow-indigo-500/30 transition transform active:scale-95" title="Kelimenin geçtiği sorulara git">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"/></svg>
              <span>${qCount} Soruya Git</span>
              <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M9 5l7 7-7 7"/></svg>
            </button>
          </div>

          <!-- Geri Bildirim Rozetleri -->
          <div class="vocab-feedback nope">BİLMİYORUM</div>
          <div class="vocab-feedback like">ÖĞRENDİM</div>

          <!-- Kelime ve İpucu (Orta) -->
          <div class="flex-1 flex flex-col items-center justify-center my-4">
            <h2 class="text-4xl sm:text-5xl font-black text-gray-900 dark:text-white capitalize tracking-tight text-center px-4 leading-tight">
              ${item.word}
            </h2>
            <div class="mt-4 inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-full bg-indigo-50/80 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 text-xs font-bold border border-indigo-100 dark:border-indigo-900/40 animate-pulse">
              <span>Anlamı görmek için dokunun</span>
            </div>
          </div>

          <!-- Alt Çevir Butonu -->
          <div class="w-full flex justify-center z-10 pointer-events-auto">
            <button type="button" class="flipCardBtn w-full py-2.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700/60 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold flex items-center justify-center space-x-2 transition active:scale-98">
              <svg class="w-4 h-4 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
              <span>Türkçe Anlamı Göster</span>
            </button>
          </div>
        </div>

        <!-- ARKA YÜZ (Türkçe Anlamlar) -->
        <div class="vocab-card-face vocab-card-back bg-gradient-to-b from-slate-50 via-white to-indigo-50/40 dark:from-gray-900 dark:via-gray-800 dark:to-indigo-950/30">
          <!-- Üst Bilgi Barı -->
          <div class="flex items-center justify-between w-full z-10 pointer-events-auto">
            <span class="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1.5 rounded-2xl border border-indigo-100 dark:border-indigo-900/50">
              Türkçe Karşılıkları
            </span>
            
            <button type="button" class="goToQuestionsBtn flex items-center space-x-1 px-3 py-1.5 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 text-white text-[11px] font-extrabold shadow-sm shadow-indigo-500/30 transition transform active:scale-95" title="Kelimenin geçtiği sorulara git">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"/></svg>
              <span>${qCount} Soruya Git</span>
              <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M9 5l7 7-7 7"/></svg>
            </button>
          </div>

          <!-- Türkçe Anlam Kutusu (Orta) -->
          <div class="flex-1 flex flex-col items-center justify-center my-3 space-y-3 px-2">
            <h3 class="text-2xl sm:text-3xl font-black text-indigo-600 dark:text-indigo-400 capitalize">
              ${item.word}
            </h3>

            <div class="w-full flex flex-col items-center gap-2">
              ${meanings.map(m => `
                <div class="px-4 py-2 rounded-xl bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100 font-bold text-base sm:text-lg border border-indigo-100/80 dark:border-gray-600 shadow-2xs text-center w-full max-w-[280px]">
                  ${m}
                </div>
              `).join('')}
            </div>
          </div>

          <!-- Alt Çevir Butonu -->
          <div class="w-full flex justify-center z-10 pointer-events-auto">
            <button type="button" class="flipCardBtn w-full py-2.5 px-4 rounded-2xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/80 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold flex items-center justify-center space-x-2 transition active:scale-98">
              <svg class="w-4 h-4 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
              <span>Karta Geri Dön</span>
            </button>
          </div>
        </div>
      `;

      // Buton olayları
      const qBtns = cardEl.querySelectorAll('.goToQuestionsBtn');
      qBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();
          this.goToQuestions(item.word);
        });
      });

      const flipBtns = cardEl.querySelectorAll('.flipCardBtn');
      flipBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();
          this.flipCard(cardEl);
        });
      });

      if (isTop) {
        this.currentCard = cardEl;
        this.attachCardEvents(cardEl);
      }

      this.container.appendChild(cardEl);
    });
  }

  flipCard(card) {
    if (!card) card = this.currentCard;
    if (card) {
      card.classList.toggle('flipped');
    }
  }

  flipCurrent() {
    this.flipCard(this.currentCard);
  }

  attachCardEvents(card) {
    let isPointerDown = false;
    let startX = 0;
    let startY = 0;
    let currentX = 0;
    let currentY = 0;
    let isDragging = false;

    const onPointerDown = (e) => {
      if (this.isAnimating) return;
      if (e.target.closest('button')) return;

      isPointerDown = true;
      isDragging = false;
      startX = e.clientX;
      startY = e.clientY;
      currentX = 0;
      currentY = 0;

      card.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e) => {
      if (!isPointerDown) return;

      const deltaX = e.clientX - startX;
      const deltaY = e.clientY - startY;

      if (!isDragging) {
        if (Math.hypot(deltaX, deltaY) > 8) {
          isDragging = true;
          card.classList.add('dragging');
        }
      }

      if (isDragging) {
        currentX = deltaX;
        currentY = deltaY;

        const rotate = currentX * 0.08;
        card.style.transform = `translate(${currentX}px, ${currentY}px) rotate(${rotate}deg)`;

        const nopeEl = card.querySelector('.vocab-feedback.nope');
        const likeEl = card.querySelector('.vocab-feedback.like');

        if (currentX > 0) {
          if (likeEl) likeEl.style.opacity = Math.min(currentX / 70, 1);
          if (nopeEl) nopeEl.style.opacity = 0;
          card.style.borderColor = 'rgba(16, 185, 129, 0.5)';
        } else {
          if (nopeEl) nopeEl.style.opacity = Math.min(Math.abs(currentX) / 70, 1);
          if (likeEl) likeEl.style.opacity = 0;
          card.style.borderColor = 'rgba(239, 68, 68, 0.5)';
        }
      }
    };

    const onPointerUp = (e) => {
      if (!isPointerDown) return;
      isPointerDown = false;

      try {
        card.releasePointerCapture(e.pointerId);
      } catch (err) {}

      card.classList.remove('dragging');

      if (!isDragging) {
        // Tıklama / Dokunma -> Kartı Çevir
        this.flipCard(card);
        return;
      }

      isDragging = false;

      if (currentX > this.swipeThreshold) {
        this.executeSwipe('right', card);
      } else if (currentX < -this.swipeThreshold) {
        this.executeSwipe('left', card);
      } else {
        // Geri toparlan
        card.style.transition = 'transform 0.28s cubic-bezier(0.175, 0.885, 0.32, 1.25), border-color 0.25s ease';
        card.style.transform = '';
        card.style.borderColor = '';
        const nopeEl = card.querySelector('.vocab-feedback.nope');
        const likeEl = card.querySelector('.vocab-feedback.like');
        if (nopeEl) nopeEl.style.opacity = 0;
        if (likeEl) likeEl.style.opacity = 0;

        setTimeout(() => {
          card.style.transition = '';
        }, 280);
      }
    };

    const onPointerCancel = (e) => {
      if (!isPointerDown) return;
      isPointerDown = false;
      isDragging = false;
      card.classList.remove('dragging');
      card.style.transform = '';
      card.style.borderColor = '';
    };

    card.addEventListener('pointerdown', onPointerDown);
    card.addEventListener('pointermove', onPointerMove);
    card.addEventListener('pointerup', onPointerUp);
    card.addEventListener('pointercancel', onPointerCancel);
  }

  swipeCurrent(direction) {
    if (this.isAnimating || !this.currentCard) return;
    this.executeSwipe(direction, this.currentCard);
  }

  executeSwipe(direction, card) {
    if (this.isAnimating || !card) return;
    this.isAnimating = true;

    const isLearned = (direction === 'right');
    const wordObj = this.unlearnedQueue.shift();

    if (isLearned) {
      card.classList.add('swipe-right');
      const likeEl = card.querySelector('.vocab-feedback.like');
      if (likeEl) likeEl.style.opacity = 1;
      if (wordObj) {
        this.learnedVocab.add(wordObj.word);
        this.saveLearnedVocab();
        const key = String(wordObj.word || '').toLowerCase();
        const prev = this.srsMap[key] || { box: 0, wrongCount: 0 };
        const nextBox = Math.min(5, (prev.box || 0) + 1);
        this.srsMap[key] = {
          box: nextBox,
          nextReview: Date.now() + (this.SRS_INTERVALS_MS[nextBox] || this.SRS_INTERVALS_MS[2]),
          lastSeen: Date.now(),
          wrongCount: prev.wrongCount || 0
        };
        this.saveSRSData();
      }
      window.ydsApp?.recordDailyActivity?.(1);
      window.ydsApp?.recordQuestProgress?.('vocab', 1);
      window.ydsApp?.addXp?.(5, 'vocab_swipe');
    } else {
      card.classList.add('swipe-left');
      const nopeEl = card.querySelector('.vocab-feedback.nope');
      if (nopeEl) nopeEl.style.opacity = 1;
      if (wordObj) {
        const key = String(wordObj.word || '').toLowerCase();
        const prev = this.srsMap[key] || { box: 1, wrongCount: 0 };
        this.srsMap[key] = {
          box: 1,
          nextReview: Date.now() + 10 * 60 * 1000,
          lastSeen: Date.now(),
          wrongCount: (prev.wrongCount || 0) + 1
        };
        this.saveSRSData();
        this.unlearnedQueue.push(wordObj);
      }
    }

    this.updateStats();
    this.updateSRSStatsUI();
    window.ydsAdService?.onVocabSwiped();

    setTimeout(() => {
      this.isAnimating = false;
      this.renderCards();
    }, 320);
  }

  goToQuestions(word) {
    const vocabView = document.getElementById('vocabTrainingView');
    if (vocabView) vocabView.classList.add('hidden');

    if (window.ydsApp && typeof window.ydsApp.searchWordInExams === 'function') {
      window.ydsApp.searchWordInExams(word);
    } else if (window.ydsApp && typeof window.ydsApp.showQuestionView === 'function') {
      window.ydsApp.showQuestionView('practice');
      const kwInput = document.getElementById('keywordInput');
      if (kwInput) {
        kwInput.value = word;
        const clearBtn = document.getElementById('clearKeywordBtn');
        if (clearBtn) clearBtn.classList.remove('hidden');
      }
      if (typeof window.ydsApp.applyFilters === 'function') {
        window.ydsApp.applyFilters();
      }
    }
  }

  saveLearnedVocab() {
    try {
      localStorage.setItem('learned_vocab', JSON.stringify(Array.from(this.learnedVocab)));
    } catch (e) {
      console.error('Could not save learned vocab:', e);
    }
  }

  openLearnedVocabModal() {
    const modal = document.getElementById('learnedVocabModal');
    const container = document.getElementById('learnedVocabListContainer');
    if (!modal || !container) return;

    if (this.learnedVocab.size === 0) {
      container.innerHTML = `
        <div class="text-center py-10 text-gray-400 dark:text-gray-500">
          <div class="w-12 h-12 mx-auto mb-2 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-500 flex items-center justify-center">
            <svg class="w-6 h-6" fill="currentColor" viewBox="0 0 20 20"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/></svg>
          </div>
          <p class="font-bold text-sm">Henüz öğrendiğiniz bir kelime yok.</p>
          <p class="text-xs mt-1">Kartı sağa kaydırarak veya yeşil butona basarak kelimeleri buraya ekleyebilirsiniz.</p>
        </div>
      `;
    } else {
      const arr = Array.from(this.learnedVocab);
      let html = '';

      arr.forEach(word => {
        const found = (this.vocabList || []).find(v => v.word.toLowerCase() === word.toLowerCase()) || { word, tr: 'Çeviri mevcut', freq: 1 };
        const qCount = this.getWordOccurrenceCount(found.word);

        html += `
          <div class="flex items-center justify-between p-3.5 bg-white dark:bg-gray-700/60 rounded-2xl border border-gray-100 dark:border-gray-600 shadow-2xs hover:border-indigo-200 dark:hover:border-indigo-500 transition">
            <div class="min-w-0 flex-1 pr-3">
              <div class="font-black text-gray-900 dark:text-white capitalize text-base tracking-tight">${found.word}</div>
              <div class="text-xs text-gray-500 dark:text-gray-300 font-medium truncate">${found.tr}</div>
            </div>
            <button onclick="window.vocabTrainer.closeLearnedVocabModal(); window.vocabTrainer.goToQuestions('${found.word}')" class="flex-shrink-0 flex items-center space-x-1 px-3 py-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-900/50 rounded-xl hover:bg-indigo-100 transition shadow-2xs" title="Sorularda Gör">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"/></svg>
              <span>${qCount} Soru</span>
            </button>
          </div>
        `;
      });
      container.innerHTML = html;
    }

    modal.classList.remove('hidden');
    const modalBox = modal.querySelector('div:nth-child(2)');
    if (modalBox) {
      setTimeout(() => {
        modalBox.classList.remove('scale-95', 'opacity-0');
      }, 10);
    }
  }

  closeLearnedVocabModal() {
    const modal = document.getElementById('learnedVocabModal');
    if (!modal) return;
    const modalBox = modal.querySelector('div:nth-child(2)');
    if (modalBox) modalBox.classList.add('scale-95', 'opacity-0');
    setTimeout(() => {
      modal.classList.add('hidden');
    }, 200);
  }

  resetLearnedVocab() {
    if (confirm('Tüm kelime öğrenme geçmişini sıfırlamak istediğinize emin misiniz?')) {
      this.learnedVocab.clear();
      this.srsMap = {};
      this.saveLearnedVocab();
      this.saveSRSData();
      this.prepareQueue();
      this.renderCards();
      this.closeLearnedVocabModal();
    }
  }
}

// Global örnek ve kancalar
window.vocabTrainer = new VocabTrainer();

window.startVocabTraining = function() {
  if (window.vocabTrainer) {
    window.vocabTrainer.start();
  }
};

window.addEventListener('DOMContentLoaded', () => {
  if (!window.vocabTrainer) {
    window.vocabTrainer = new VocabTrainer();
  }

  function attachToApp() {
    if (window.ydsApp) {
      window.ydsApp.startVocabTraining = () => window.vocabTrainer.start();
      window.ydsApp.openLearnedVocabModal = () => window.vocabTrainer.openLearnedVocabModal();
      window.ydsApp.closeLearnedVocabModal = () => window.vocabTrainer.closeLearnedVocabModal();
      window.ydsApp.resetLearnedVocab = () => window.vocabTrainer.resetLearnedVocab();

      const origHome = window.ydsApp.showHomeView;
      if (origHome && !window.ydsApp._vocabPatched) {
        window.ydsApp._vocabPatched = true;
        window.ydsApp.showHomeView = function() {
          const vocabView = document.getElementById('vocabTrainingView');
          if (vocabView) vocabView.classList.add('hidden');
          origHome.call(this);
        };
      }
    } else {
      setTimeout(attachToApp, 100);
    }
  }
  attachToApp();
});
