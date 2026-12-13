// YDS Soru Filtreleme (ExamGo) - Google AdMob Canlı Reklam Yönetim Servisi (ad-service.js)
// %100 Canlı Reklam Modu (Kesinlikle test ID kullanılmaz)

class YDSAdService {
  constructor() {
    this.isNative = false;
    this.platform = 'web'; // 'android', 'ios', 'web'
    this.isInitialized = false;
    this.initPromise = null;
    this.consentFlowDone = false;
    this.privacyOptionsRequired = false;

    this.interstitialLoaded = false;
    this.interstitialLoading = false;
    this.rewardedLoaded = false;
    this.rewardedLoading = false;
    this.appOpenLoading = false;
    this.bannerVisible = false;
    this.bannerHidden = false;
    this.bannerLoading = false;
    this.listenersAttached = false;
    this.appLifecycleAttached = false;

    // Google AdMob Canlı Üretim Kimlikleri
    this.adUnits = {
      android: {
        banner: 'ca-app-pub-4561261731825506/3794853851',
        interstitial: 'ca-app-pub-4561261731825506/3950037571',
        rewarded: 'ca-app-pub-4561261731825506/7328728589',
        appOpen: 'ca-app-pub-4561261731825506/8410310072'
      },
      ios: {
        banner: 'ca-app-pub-4561261731825506/7335195922',
        interstitial: 'ca-app-pub-4561261731825506/3755877715',
        rewarded: 'ca-app-pub-4561261731825506/5891086469',
        appOpen: 'ca-app-pub-4561261731825506/9148676676'
      }
    };

    // Dengeli-Optimize sıklık ve soğuma ayarları
    this.practiceAnswerCount = 0;
    this.interstitialInterval = 8;
    this.sessionQuestionsSolved = 0;
    this.vocabSwipeCount = 0;
    this.vocabInterstitialInterval = 12;
    this.sessionVocabSwiped = 0;

    // Soğuma süreleri
    this.lastInterstitialTime = 0;
    this.minInterstitialIntervalMs = 75 * 1000;
    this.appOpenCooldownMs = 4 * 60 * 60 * 1000; // 4 saat
    this.backgroundEnteredAt = 0;
    this.sessionInterstitialCount = 0;

    // Exponential backoff retry yönetimi (max 3 deneme: 30s, 60s, 120s)
    this.retryDelays = [30000, 60000, 120000];
    this.retryCounts = { banner: 0, interstitial: 0, rewarded: 0, appOpen: 0 };
    this.retryTimers = {};

    // Aktif Rewarded callback yönetimi (tek dinleyici sızıntısını önler)
    this._activeRewardCallback = null;
    this._rewardEarnedInCurrentShow = false;

    // Reklamsız Mod (Ad-Free / Premium)
    this.isAdFree = localStorage.getItem('examgo_ad_free') === 'true' || localStorage.getItem('examdil_ad_free') === 'true';

    // Açılış sayacı (App Open Ad ilk açılışta asla gösterilmez)
    this.launchCount = this._incrementLaunchCount();

    this.checkPlatform();
    this.bootstrap();
  }

  _incrementLaunchCount() {
    try {
      const prev = parseInt(localStorage.getItem('examgo_launch_count') || '0', 10) || 0;
      const next = prev + 1;
      localStorage.setItem('examgo_launch_count', String(next));
      return next;
    } catch {
      return 1;
    }
  }

  _getTodayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  checkPlatform() {
    this.isNative = typeof window.Capacitor !== 'undefined' &&
                    typeof window.Capacitor.isNativePlatform === 'function' &&
                    window.Capacitor.isNativePlatform();
    this.platform = this.isNative ? window.Capacitor.getPlatform() : 'web';
  }

  canRequestAdsNow() {
    if (this.isAdFree || !this.isNative) return false;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    return true;
  }

  // --- 2 Saatlik Odak Modu (Focus Pass - Rewarded ile açılır) ---
  getFocusPassUntil() {
    try {
      return parseInt(localStorage.getItem('examgo_focus_pass_until') || '0', 10) || 0;
    } catch {
      return 0;
    }
  }

  isFocusPassActive() {
    if (this.isAdFree) return false;
    return this.getFocusPassUntil() > Date.now();
  }

  getFocusPassRemainingMs() {
    const rem = this.getFocusPassUntil() - Date.now();
    return rem > 0 ? rem : 0;
  }

  activateFocusPass(hours = 2) {
    const ms = Math.max(1, hours) * 60 * 60 * 1000;
    const until = Date.now() + ms;
    try {
      localStorage.setItem('examgo_focus_pass_until', String(until));
    } catch {}
    window.dispatchEvent(new CustomEvent('focusPassStatusChanged', { detail: { active: true, until } }));
    window.examgoAnalytics?.logEvent('focus_pass_activated', { hours });
    return until;
  }

  bootstrap() {
    // Bağlantı geri geldiğinde retry sayaçlarını sıfırla ve gerekiyorsa bannerı yükle
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.retryCounts = { banner: 0, interstitial: 0, rewarded: 0, appOpen: 0 };
        if (this.isInitialized && !this.bannerVisible && !this.bannerHidden && !this.isAdFree) {
          this.showBanner();
        }
      });
    }

    // 1. Hemen başlatmayı dene
    this.init();

    // 2. DOMContentLoaded kontrolü
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        this.checkPlatform();
        if (!this.isInitialized) this.init();
      });
    }

    // 3. deviceready güvencesi
    document.addEventListener('deviceready', () => {
      this.checkPlatform();
      if (!this.isInitialized) this.init();
    });

    // 4. Capacitor eklentilerinin gecikmeli yüklenmesine karşı retry mekanizması
    let retryCount = 0;
    const retryInterval = setInterval(() => {
      retryCount++;
      this.checkPlatform();
      if (this.isNative && window.Capacitor?.Plugins?.AdMob) {
        if (!this.isInitialized) {
          this.init();
        }
        clearInterval(retryInterval);
      } else if (retryCount > 12) {
        clearInterval(retryInterval);
        this._markConsentFlowDone();
      }
    }, 400);

    // iOS & Android Satın Alım Otomatik Kontrolü
    this.checkSavedPurchases();
  }

  _markConsentFlowDone() {
    if (this.consentFlowDone) return;
    this.consentFlowDone = true;
    window.dispatchEvent(new CustomEvent('adConsentFlowFinished'));
  }

  checkSavedPurchases() {
    const plugins = window.Capacitor?.Plugins || {};
    const billingCandidates = this.platform === 'ios'
      ? [plugins.AppStoreBilling, plugins.GooglePlayBilling]
      : [plugins.GooglePlayBilling, plugins.AppStoreBilling];

    billingCandidates.forEach((Billing) => {
      if (!Billing) return;
      if (typeof Billing.queryPurchases === 'function') {
        Billing.queryPurchases({ productId: 'remove_ads' })
          .then((res) => {
            if (res && (res.hasPurchased || res.isAdFree)) {
              console.log('👑 [YDSAdService] Mağaza satın alımı doğrulandı, reklamsız mod aktif ediliyor.');
              this.setAdFree(true);
            }
          })
          .catch((err) => {
            console.warn('Satın alım kontrolü uyarısı:', err);
          });
      }

      if (typeof Billing.addListener === 'function') {
        try {
          Billing.addListener('onPurchaseCompleted', (data) => {
            if (data && data.isAdFree) {
              this.setAdFree(true);
            }
          });
        } catch (_) {}
      }
    });
  }

  // Tekil initPromise kilidi: Eşzamanlı showBanner() çağrıları aynı initialize sürecini bekler (Deadlock önlenir)
  async init() {
    this.checkPlatform();

    if (!this.isNative) {
      this.isInitialized = true;
      this._markConsentFlowDone();
      return true;
    }

    if (this.isInitialized) return true;
    if (this.initPromise) return this.initPromise;

    const AdMob = window.Capacitor?.Plugins?.AdMob;
    if (!AdMob) {
      return false;
    }

    this.initPromise = (async () => {
      try {
        // Reklamsız mod aktifse AdMob SDK isteği atma
        if (this.isAdFree) {
          this.isInitialized = true;
          this._markConsentFlowDone();
          return true;
        }

        // 1. UMP Gizlilik / Onay Kontrolü (GDPR / EEA)
        try {
          if (typeof AdMob.requestConsentInfo === 'function') {
            const consentInfo = await AdMob.requestConsentInfo({ tagForUnderAgeOfConsent: false });
            this.privacyOptionsRequired = consentInfo?.privacyOptionsRequirementStatus === 'REQUIRED';
            window.dispatchEvent(new CustomEvent('privacyOptionsStatusChanged', {
              detail: { required: this.privacyOptionsRequired }
            }));
            if (consentInfo?.status === 'REQUIRED' && consentInfo?.isConsentFormAvailable && typeof AdMob.showConsentForm === 'function') {
              const updated = await AdMob.showConsentForm();
              this.privacyOptionsRequired = updated?.privacyOptionsRequirementStatus === 'REQUIRED';
              window.dispatchEvent(new CustomEvent('privacyOptionsStatusChanged', {
                detail: { required: this.privacyOptionsRequired }
              }));
            }
          }
        } catch (consentErr) {
          console.warn('[YDSAdService] UMP consent adımı atlandı:', consentErr);
        }

        // 2. iOS ATT İzni (UMP tamamlandıktan sonra, isim modalı açılmadan önce)
        if (this.platform === 'ios' && typeof AdMob.requestTrackingAuthorization === 'function') {
          try {
            await AdMob.requestTrackingAuthorization();
          } catch (attErr) {
            console.log('ATT authorization request:', attErr);
          }
        }

        // 3. AdMob SDK'sını Canlı Modda Başlat (Test modu KAPALI)
        await AdMob.initialize({
          testingDevices: [],
          initializeForTesting: false
        });

        this.isInitialized = true;
        console.log('✅ [YDSAdService] AdMob CANLI modda başlatıldı. Platform:', this.platform);

        this.setupAdListeners(AdMob);
        this.setupAppLifecycleListeners();
        this._markConsentFlowDone();

        // Açılışta SADECE alt banner yüklenir! Interstitial ve Rewarded JUST-IN-TIME (tembel) yüklenir.
        await this.showBanner();

        // Geri dönen kullanıcılar için App Open Ad kontrolü (ilk açılışta asla çıkmaz)
        if (this.canShowAppOpen()) {
          setTimeout(() => {
            this.maybeShowAppOpen();
          }, 900);
        }

        return true;
      } catch (err) {
        console.error('❌ [YDSAdService] AdMob başlatma hatası:', err);
        this._markConsentFlowDone();
        return false;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  async showPrivacyOptionsForm() {
    if (!this.isNative) return false;
    try {
      const AdMob = window.Capacitor?.Plugins?.AdMob;
      if (AdMob && typeof AdMob.showPrivacyOptionsForm === 'function') {
        await AdMob.showPrivacyOptionsForm();
        return true;
      }
    } catch (e) {
      console.warn('[YDSAdService] Gizlilik tercihleri açılamadı:', e);
    }
    return false;
  }

  setupAppLifecycleListeners() {
    if (this.appLifecycleAttached || !this.isNative) return;
    const AppPlugin = window.Capacitor?.Plugins?.App;
    if (!AppPlugin || typeof AppPlugin.addListener !== 'function') return;

    this.appLifecycleAttached = true;
    try {
      AppPlugin.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) {
          this.backgroundEnteredAt = Date.now();
        } else {
          const awayMs = this.backgroundEnteredAt > 0 ? (Date.now() - this.backgroundEnteredAt) : 0;
          this.backgroundEnteredAt = 0;
          if (awayMs >= 30000 && this.canShowAppOpen()) {
            this.maybeShowAppOpen();
          }
        }
      });
    } catch (e) {
      console.warn('App lifecycle dinleyici uyarısı:', e);
    }
  }

  setupAdListeners(AdMob) {
    if (this.listenersAttached) return;
    this.listenersAttached = true;

    try {
      // --- Geçiş Reklamı Olayları ---
      AdMob.addListener('interstitialAdLoaded', () => {
        this.interstitialLoaded = true;
        this.interstitialLoading = false;
        this.retryCounts.interstitial = 0;
      });

      AdMob.addListener('interstitialAdDismissed', () => {
        this.interstitialLoaded = false;
        this.interstitialLoading = false;
        this.sessionInterstitialCount++;
        // Çift istek önlemi: Hemen prepareInterstitial() çağrılmaz; sonraki kullanıcı aksiyonunda tembel yüklenir.
        if (this.sessionInterstitialCount === 2 && !this.isAdFree) {
          const today = this._getTodayISO();
          if (localStorage.getItem('examgo_premium_nudge_date') !== today) {
            window.dispatchEvent(new CustomEvent('showPremiumNudgeBanner'));
          }
        }
      });

      AdMob.addListener('interstitialAdFailedToLoad', (err) => {
        this.interstitialLoaded = false;
        this.interstitialLoading = false;
        console.warn('[YDSAdService] Geçiş reklamı yüklenemedi:', err);
        this.scheduleRetry('interstitial', () => this.ensureInterstitialPrepared());
      });

      AdMob.addListener('interstitialAdFailedToShow', () => {
        this.interstitialLoaded = false;
        this.interstitialLoading = false;
      });

      AdMob.addListener('interstitialAdImpression', () => {
        window.examgoAnalytics?.logEvent('ad_impression', { format: 'interstitial', platform: this.platform });
      });

      // --- Ödüllü Reklam Olayları ---
      AdMob.addListener('onRewardedVideoAdLoaded', () => {
        this.rewardedLoaded = true;
        this.rewardedLoading = false;
        this.retryCounts.rewarded = 0;
      });

      AdMob.addListener('onRewardedVideoAdReward', (reward) => {
        this._rewardEarnedInCurrentShow = true;
        window.examgoAnalytics?.logEvent('rewarded_earned', { platform: this.platform });
        if (typeof this._activeRewardCallback === 'function') {
          const cb = this._activeRewardCallback;
          this._activeRewardCallback = null;
          cb(reward || { amount: 1, type: 'reward' });
        }
      });

      AdMob.addListener('onRewardedVideoAdDismissed', () => {
        this.rewardedLoaded = false;
        this.rewardedLoading = false;
        this._activeRewardCallback = null;
        this._rewardEarnedInCurrentShow = false;
      });

      AdMob.addListener('onRewardedVideoAdFailedToLoad', (err) => {
        this.rewardedLoaded = false;
        this.rewardedLoading = false;
        console.warn('[YDSAdService] Ödüllü reklam yüklenemedi:', err);
        this.scheduleRetry('rewarded', () => this.ensureRewardedPrepared());
      });

      AdMob.addListener('onRewardedVideoAdFailedToShow', () => {
        this.rewardedLoaded = false;
        this.rewardedLoading = false;
        this._activeRewardCallback = null;
      });

      AdMob.addListener('onRewardedVideoAdImpression', () => {
        window.examgoAnalytics?.logEvent('ad_impression', { format: 'rewarded', platform: this.platform });
      });

      // --- Banner Reklam Olayları ---
      AdMob.addListener('bannerAdLoaded', () => {
        this.bannerVisible = true;
        this.bannerHidden = false;
        this.bannerLoading = false;
        this.retryCounts.banner = 0;
      });

      AdMob.addListener('bannerAdSizeChanged', (info) => {
        try {
          const height = info && typeof info.height === 'number' ? info.height : 0;
          document.documentElement.style.setProperty('--ad-banner-height', `${Math.max(0, height)}px`);
        } catch (_) {}
      });

      AdMob.addListener('bannerAdImpression', () => {
        window.examgoAnalytics?.logEvent('ad_impression', { format: 'banner', platform: this.platform });
      });

      AdMob.addListener('bannerAdFailedToLoad', (err) => {
        console.warn('[YDSAdService] Canlı banner yüklenemedi:', err);
        this.bannerVisible = false;
        this.bannerLoading = false;
        this.scheduleRetry('banner', () => {
          if (!this.bannerVisible && !this.bannerHidden) {
            this.showBanner();
          }
        });
      });

      // --- App Open Reklam Olayları ---
      AdMob.addListener('appOpenAdImpression', () => {
        window.examgoAnalytics?.logEvent('ad_impression', { format: 'app_open', platform: this.platform });
      });

      AdMob.addListener('appOpenAdFailedToLoad', () => {
        this.appOpenLoading = false;
      });
    } catch (e) {
      console.warn('AdMob dinleyici kurma uyarısı:', e);
    }
  }

  scheduleRetry(type, fn) {
    if (this.retryTimers[type]) {
      return; // Aktif retry zamanlayıcısı varken çift sayma ve çift istek atmayı önle
    }
    if (this.isAdFree || !this.isNative) return;
    const count = this.retryCounts[type] || 0;
    if (count >= this.retryDelays.length) return; // Max 3 deneme sonrası dur

    const delay = this.retryDelays[count];
    this.retryCounts[type] = count + 1;
    this.retryTimers[type] = setTimeout(() => {
      this.retryTimers[type] = null;
      if (!this.canRequestAdsNow()) return;
      fn();
    }, delay);
  }

  getAdUnitId(type) {
    const p = this.platform === 'ios' ? 'ios' : 'android';
    return this.adUnits[p][type];
  }

  // --- 1. Tam Ekran Canlı Geçiş Reklamı (Lazy Preload + Show) ---
  async ensureInterstitialPrepared() {
    if (!this.canRequestAdsNow() || this.isFocusPassActive()) return false;
    if (this.interstitialLoaded) return true;
    if (this.interstitialLoading) return false;

    const ready = await this.init();
    if (!ready) return false;

    const AdMob = window.Capacitor?.Plugins?.AdMob;
    if (!AdMob) return false;

    this.interstitialLoading = true;
    try {
      const adId = this.getAdUnitId('interstitial');
      await AdMob.prepareInterstitial({
        adId: adId,
        isTesting: false
      });
      this.interstitialLoaded = true;
      this.retryCounts.interstitial = 0;
      return true;
    } catch (e) {
      this.interstitialLoaded = false;
      console.warn('Geçiş reklamı hazırlama uyarısı:', e);
      this.scheduleRetry('interstitial', () => this.ensureInterstitialPrepared());
      return false;
    } finally {
      this.interstitialLoading = false;
    }
  }

  async prepareInterstitial() {
    return this.ensureInterstitialPrepared();
  }

  async showInterstitial(force = false) {
    if (this.isAdFree) {
      return false;
    }

    if (!force && this.isFocusPassActive()) {
      console.log('🛡️ [YDSAdService] 2 saatlik Odak Modu aktif: Geçiş reklamı atlandı.');
      return false;
    }

    const now = Date.now();
    if (!force && (now - this.lastInterstitialTime < this.minInterstitialIntervalMs)) {
      console.log('⏳ [YDSAdService] Geçiş reklamı soğuma süresinde, bekleniyor.');
      return false;
    }

    if (!this.isNative) {
      this.lastInterstitialTime = now;
      this.sessionInterstitialCount++;
      this.showWebMockToast('[Web Modu] Canlı Geçiş Reklamı Gösterildi');
      if (this.sessionInterstitialCount === 2) {
        const today = this._getTodayISO();
        if (localStorage.getItem('examgo_premium_nudge_date') !== today) {
          window.dispatchEvent(new CustomEvent('showPremiumNudgeBanner'));
        }
      }
      return true;
    }

    try {
      const ready = await this.init();
      if (!ready) return false;

      const AdMob = window.Capacitor?.Plugins?.AdMob;
      if (!AdMob) return false;

      if (!this.interstitialLoaded) {
        const prepared = await this.ensureInterstitialPrepared();
        if (!prepared) return false;
      }

      await AdMob.showInterstitial();
      this.lastInterstitialTime = now;
      this.interstitialLoaded = false;
      return true;
    } catch (err) {
      console.warn('[YDSAdService] Canlı geçiş reklamı gösterilemedi:', err);
      this.interstitialLoaded = false;
      return false;
    }
  }

  // Soru çözümünde sayaç artır, 5. soruda tembel hazırla, 8. soruda göster
  onQuestionAnswered() {
    if (this.isAdFree) return;
    this.practiceAnswerCount++;
    this.sessionQuestionsSolved++;

    if (this.practiceAnswerCount === 5 && !this.isFocusPassActive()) {
      this.ensureInterstitialPrepared();
    }

    if (this.practiceAnswerCount >= this.interstitialInterval) {
      this.practiceAnswerCount = 0;
      setTimeout(() => {
        this.showInterstitial();
      }, 800);
    }
  }

  // Ana menüye dönerken doğal geçiş reklamı
  onNavigateHome() {
    if (this.isAdFree) return;
    if (this.sessionQuestionsSolved >= 3 || this.sessionVocabSwiped >= 8) {
      this.sessionQuestionsSolved = 0;
      this.sessionVocabSwiped = 0;
      this.practiceAnswerCount = 0;
      this.vocabSwipeCount = 0;
      this.showInterstitial();
    }
  }

  // Kelime kartı çevrildiğinde: 8. kartta tembel hazırla, 12. kartta göster
  onVocabSwiped() {
    if (this.isAdFree) return;
    this.vocabSwipeCount++;
    this.sessionVocabSwiped++;

    if (this.vocabSwipeCount === 8 && !this.isFocusPassActive()) {
      this.ensureInterstitialPrepared();
    }

    if (this.vocabSwipeCount >= this.vocabInterstitialInterval) {
      this.vocabSwipeCount = 0;
      setTimeout(() => {
        this.showInterstitial();
      }, 500);
    }
  }

  resetQuestionSession() {
    this.sessionQuestionsSolved = 0;
  }

  resetVocabSession() {
    this.sessionVocabSwiped = 0;
    this.vocabSwipeCount = 0;
  }

  // --- 2. Canlı Ödüllü Video Reklamı (Lazy Preload + Show) ---
  async ensureRewardedPrepared() {
    if (!this.canRequestAdsNow()) return false;
    if (this.rewardedLoaded) return true;
    if (this.rewardedLoading) return false;

    const ready = await this.init();
    if (!ready) return false;

    const AdMob = window.Capacitor?.Plugins?.AdMob;
    if (!AdMob) return false;

    this.rewardedLoading = true;
    try {
      const adId = this.getAdUnitId('rewarded');
      await AdMob.prepareRewardVideoAd({
        adId: adId,
        isTesting: false
      });
      this.rewardedLoaded = true;
      this.retryCounts.rewarded = 0;
      return true;
    } catch (e) {
      this.rewardedLoaded = false;
      console.warn('Ödüllü reklam hazırlama uyarısı:', e);
      this.scheduleRetry('rewarded', () => this.ensureRewardedPrepared());
      return false;
    } finally {
      this.rewardedLoading = false;
    }
  }

  async prepareRewarded() {
    return this.ensureRewardedPrepared();
  }

  async showRewarded(onRewardCallback) {
    if (this.isAdFree) {
      if (typeof onRewardCallback === 'function') {
        onRewardCallback({ amount: 1, type: 'reward' });
      }
      return true;
    }

    if (!this.isNative) {
      this.showWebMockToast('[Web Modu] Ödüllü Video İzlendi. Ödül Açıldı!');
      window.examgoAnalytics?.logEvent('rewarded_earned', { platform: 'web' });
      if (typeof onRewardCallback === 'function') {
        onRewardCallback({ amount: 1, type: 'reward' });
      }
      return true;
    }

    try {
      const ready = await this.init();
      if (!ready) return false;

      const AdMob = window.Capacitor?.Plugins?.AdMob;
      if (!AdMob) return false;

      if (!this.rewardedLoaded) {
        const prepared = await this.ensureRewardedPrepared();
        if (!prepared) {
          alert('Ödüllü video şu anda hazırlanamadı. Lütfen internet bağlantınızı kontrol edip birkaç saniye sonra tekrar deneyin.');
          return false;
        }
      }

      this._rewardEarnedInCurrentShow = false;
      this._activeRewardCallback = typeof onRewardCallback === 'function' ? onRewardCallback : null;

      await AdMob.showRewardVideoAd();
      this.rewardedLoaded = false;
      return true;
    } catch (err) {
      console.error('[YDSAdService] Canlı ödüllü reklam gösterilemedi:', err);
      this._activeRewardCallback = null;
      this.rewardedLoaded = false;
      alert('Reklam yüklenirken bir sorun oluştu. Lütfen bağlantınızı kontrol edin.');
      return false;
    }
  }

  // --- 3. App Open Ad (Geri Dönen Kullanıcılar, 4 Saat Soğuma) ---
  canShowAppOpen() {
    if (!this.canRequestAdsNow()) return false;
    if (!this.isInitialized) return false;
    if (this.launchCount <= 1) return false; // İlk kurulum / ilk açılışta asla gösterilmez
    if (this.isFocusPassActive()) return false;
    if (window.ydsApp?.isExamMode || window.ydsApp?.isSprintMode) return false;

    const now = Date.now();
    const lastAppOpenTs = parseInt(localStorage.getItem('examgo_last_app_open_ts') || '0', 10) || 0;
    if (now - lastAppOpenTs < this.appOpenCooldownMs) return false;
    if (now - this.lastInterstitialTime < 60 * 1000) return false;

    return true;
  }

  async maybeShowAppOpen() {
    if (!this.canShowAppOpen() || this.appOpenLoading) return false;
    const AdMob = window.Capacitor?.Plugins?.AdMob;
    if (!AdMob || typeof AdMob.loadAppOpen !== 'function' || typeof AdMob.showAppOpen !== 'function') {
      return false;
    }

    const adId = this.getAdUnitId('appOpen');
    if (!adId) return false;

    this.appOpenLoading = true;
    try {
      await AdMob.loadAppOpen({ adId });
      let loaded = true;
      if (typeof AdMob.isAppOpenLoaded === 'function') {
        const res = await AdMob.isAppOpenLoaded({ adId });
        loaded = !!(res && res.value);
      }
      if (!loaded || !this.canShowAppOpen()) return false;

      await AdMob.showAppOpen({ adId });
      const now = Date.now();
      this.lastInterstitialTime = now;
      try {
        localStorage.setItem('examgo_last_app_open_ts', String(now));
      } catch {}
      return true;
    } catch (err) {
      console.warn('[YDSAdService] App Open reklamı atlandı:', err);
      return false;
    } finally {
      this.appOpenLoading = false;
    }
  }

  // --- 4. Canlı Alt Banner Reklamı (Deadlock & Özyineleme Korumalı) ---
  async resumeBanner() {
    this.checkPlatform();
    if (this.isAdFree || !this.isNative) return false;

    const ready = await this.init();
    if (!ready) return false;

    try {
      const AdMob = window.Capacitor?.Plugins?.AdMob;
      if (AdMob && typeof AdMob.resumeBanner === 'function') {
        await AdMob.resumeBanner();
        this.bannerVisible = true;
        this.bannerHidden = false;
        return true;
      }
    } catch (e) {
      console.warn('resumeBanner uyarısı, banner yeniden oluşturuluyor:', e);
    }

    // Sonsuz özyinelemeyi önlemek için showBanner öncesinde bannerHidden bayrağını temizle
    this.bannerHidden = false;
    this.bannerVisible = false;
    return this.showBanner();
  }

  async showBanner() {
    this.checkPlatform();
    if (this.isAdFree) {
      this.hideBanner();
      return false;
    }

    if (!this.isNative) {
      return false;
    }

    if (this.bannerHidden) {
      return this.resumeBanner();
    }

    if (this.bannerVisible) {
      return true;
    }

    if (this.bannerLoading) return false;

    const ready = await this.init();
    if (!ready || !this.isInitialized || this.isAdFree) {
      return false;
    }

    if (this.bannerVisible || this.bannerLoading) return this.bannerVisible;
    this.bannerLoading = true;

    try {
      const AdMob = window.Capacitor?.Plugins?.AdMob;
      if (!AdMob) {
        return false;
      }

      const adId = this.getAdUnitId('banner');
      await AdMob.showBanner({
        adId: adId,
        adSize: 'ADAPTIVE_BANNER',
        position: 'BOTTOM_CENTER',
        margin: 0,
        isTesting: false
      });

      this.bannerVisible = true;
      this.bannerHidden = false;
      this.retryCounts.banner = 0;
      return true;
    } catch (e) {
      console.warn('⚠️ [YDSAdService] Canlı banner showBanner hatası:', e);
      this.bannerVisible = false;
      this.scheduleRetry('banner', () => {
        if (!this.bannerVisible && !this.bannerHidden) {
          this.showBanner();
        }
      });
      return false;
    } finally {
      this.bannerLoading = false;
    }
  }

  async hideBanner() {
    if (!this.isNative) return;
    try {
      const AdMob = window.Capacitor?.Plugins?.AdMob;
      if (AdMob && this.bannerVisible) {
        await AdMob.hideBanner();
        this.bannerVisible = false;
        this.bannerHidden = true;
        document.documentElement.style.setProperty('--ad-banner-height', '0px');
      }
    } catch (e) {
      console.warn('Banner gizleme uyarısı:', e);
    }
  }

  // --- Reklamsız Mod Yönetimi ---
  setAdFree(enabled) {
    this.isAdFree = !!enabled;
    localStorage.setItem('examgo_ad_free', this.isAdFree ? 'true' : 'false');
    localStorage.setItem('examdil_ad_free', this.isAdFree ? 'true' : 'false');
    if (this.isAdFree) {
      this.hideBanner();
      document.documentElement.style.setProperty('--ad-banner-height', '0px');
    } else {
      this.showBanner();
    }
    window.dispatchEvent(new CustomEvent('adFreeStatusChanged', { detail: { isAdFree: this.isAdFree } }));
    window.dispatchEvent(new CustomEvent('focusPassStatusChanged', { detail: { active: false, until: 0 } }));
  }

  getAdFree() {
    return this.isAdFree;
  }

  // Web / Safari Testinde bildirim
  showWebMockToast(message) {
    const existing = document.getElementById('adMockToast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.id = 'adMockToast';
    toast.className = 'fixed bottom-16 left-1/2 -translate-x-1/2 z-[200] px-4 py-2.5 rounded-2xl bg-gray-900/90 dark:bg-gray-100/90 text-white dark:text-gray-900 text-xs font-semibold shadow-xl backdrop-blur-sm flex items-center gap-1.5 animate-in fade-in';
    toast.innerHTML = '<svg class="w-4 h-4 inline mr-1 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/></svg><span>' + message + '</span>';
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 3200);
  }
}

// Global Ad Service örneğini başlat
window.ydsAdService = new YDSAdService();
