// ExamGo - Tutundurma ve Organik Büyüme Servisi (growth-service.js)
// Yerel Bildirimler, In-App Review ve Paylaşılabilir Canvas Skor Kartları

class ExamGoGrowthService {
  constructor() {
    this.REVIEW_COOLDOWN_MS = 90 * 24 * 60 * 60 * 1000; // 90 gün
    this.SOFT_REVIEW_DECLINE_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000; // 30 gün
    this.APP_DOWNLOAD_URL = 'https://eneskonur.github.io/indir';
    this.REMINDER_IDS = [1001, 1002];
  }

  isNative() {
    return typeof window.Capacitor !== 'undefined' &&
           typeof window.Capacitor.isNativePlatform === 'function' &&
           window.Capacitor.isNativePlatform();
  }

  // --- 1. Yerel Günlük Hatırlatıcı Bildirimler ---
  isRemindersEnabled() {
    return localStorage.getItem('examgo_reminders_enabled') === 'true';
  }

  isReminderPromptDismissed() {
    return localStorage.getItem('examgo_reminder_prompt_dismissed') === 'true';
  }

  dismissReminderPrompt() {
    try {
      localStorage.setItem('examgo_reminder_prompt_dismissed', 'true');
    } catch {}
  }

  _buildReminderMessages() {
    const profile = window.examProfileManager?.getSelectedProfile?.() || { shortName: 'YDS' };
    const srsDue = window.vocabTrainer?.getSRSStats?.()?.due || 0;
    const streak = (() => {
      try { return JSON.parse(localStorage.getItem('yds_streak_data') || '{}').streak || 0; } catch { return 0; }
    })();

    const morningTitle = `ExamGo • Bugünün Gerçek Çıkmış Sorusu Hazır!`;
    const morningBody = `${profile.shortName} hedefin için bugünkü orijinal ÖSYM çıkmış sorusunu kaçırma.`;

    const eveningTitle = streak > 0
      ? `ExamGo • ${streak} Günlük Serini Koru!`
      : `ExamGo • ${profile.shortName} Günlük 5 Dk Tekrar`;
    const eveningBody = srsDue > 0
      ? `Bugün tekrar zamanı gelen ${srsDue} kelimen ve günlük görevin seni bekliyor!`
      : `${profile.shortName} için bugünün 3 görevini tamamla ve ligde yüksel!`;

    return { morningTitle, morningBody, eveningTitle, eveningBody };
  }

  async enableDailyReminders() {
    const LocalNotifications = window.Capacitor?.Plugins?.LocalNotifications;
    if (this.isNative() && LocalNotifications) {
      try {
        if (typeof LocalNotifications.checkPermissions === 'function') {
          let perm = await LocalNotifications.checkPermissions();
          if (perm?.display !== 'granted' && typeof LocalNotifications.requestPermissions === 'function') {
            perm = await LocalNotifications.requestPermissions();
          }
          if (perm?.display !== 'granted') {
            alert('Bildirim izni verilmedi. Cihaz ayarlarından ExamGo bildirimlerine izin verebilirsiniz.');
            return false;
          }
        }

        try {
          await LocalNotifications.cancel({
            notifications: this.REMINDER_IDS.map((id) => ({ id }))
          });
        } catch (_) {}

        const { morningTitle, morningBody, eveningTitle, eveningBody } = this._buildReminderMessages();

        await LocalNotifications.schedule({
          notifications: [
            {
              id: 1001,
              title: morningTitle,
              body: morningBody,
              schedule: { on: { hour: 9, minute: 30 }, repeats: true, allowWhileIdle: false }
            },
            {
              id: 1002,
              title: eveningTitle,
              body: eveningBody,
              schedule: { on: { hour: 20, minute: 30 }, repeats: true, allowWhileIdle: false }
            }
          ]
        });
      } catch (err) {
        console.warn('[GrowthService] Yerel bildirim planlama hatası:', err);
        return false;
      }
    }

    try {
      localStorage.setItem('examgo_reminders_enabled', 'true');
      localStorage.setItem('examgo_reminder_prompt_dismissed', 'true');
    } catch {}
    window.examgoAnalytics?.logEvent('reminders_enabled');
    return true;
  }

  async refreshRemindersIfEnabled() {
    if (this.isRemindersEnabled() && this.isNative()) {
      await this.enableDailyReminders();
    }
  }

  async disableDailyReminders() {
    const LocalNotifications = window.Capacitor?.Plugins?.LocalNotifications;
    if (this.isNative() && LocalNotifications) {
      try {
        await LocalNotifications.cancel({
          notifications: this.REMINDER_IDS.map((id) => ({ id }))
        });
      } catch (_) {}
    }

    try {
      localStorage.setItem('examgo_reminders_enabled', 'false');
    } catch {}
    window.examgoAnalytics?.logEvent('reminders_disabled');
    return true;
  }

  // --- 2. Uygulama İçi Puanlama (In-App Review & Akıllı Ön-Soru) ---
  canPromptSoftReview() {
    try {
      if (localStorage.getItem('examgo_review_completed') === 'true') return false;
      const lastPrompt = parseInt(localStorage.getItem('examgo_last_review_prompt_ts') || '0', 10) || 0;
      if (Date.now() - lastPrompt < this.REVIEW_COOLDOWN_MS) return false;
      const lastDeclined = parseInt(localStorage.getItem('examgo_review_declined_ts') || '0', 10) || 0;
      if (Date.now() - lastDeclined < this.SOFT_REVIEW_DECLINE_COOLDOWN_MS) return false;
      return true;
    } catch {
      return false;
    }
  }

  recordSoftReviewDecline() {
    try {
      localStorage.setItem('examgo_review_declined_ts', String(Date.now()));
    } catch {}
    window.examgoAnalytics?.logEvent('soft_review_declined');
  }

  async maybeRequestReview(reason = 'milestone') {
    try {
      const lastPrompt = parseInt(localStorage.getItem('examgo_last_review_prompt_ts') || '0', 10) || 0;
      if (Date.now() - lastPrompt < this.REVIEW_COOLDOWN_MS) {
        return false;
      }

      const InAppReview = window.Capacitor?.Plugins?.InAppReview;
      if (this.isNative() && InAppReview && typeof InAppReview.requestReview === 'function') {
        await InAppReview.requestReview();
      }

      localStorage.setItem('examgo_last_review_prompt_ts', String(Date.now()));
      localStorage.setItem('examgo_review_completed', 'true');
      window.examgoAnalytics?.logEvent('review_prompt_requested', { reason });
      return true;
    } catch (err) {
      console.warn('[GrowthService] In-App Review uyarısı:', err);
      return false;
    }
  }

  // --- 3. Paylaşılabilir Skor & Seri Kartı (1080x1080 Canvas PNG) ---
  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  renderShareCardDataUrl({ badge, title, bigMetric, subMetric, stats = [], footerNote = 'ExamGo • eneskonur.github.io/indir' }) {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Arka plan degrade
    const bgGrad = ctx.createLinearGradient(0, 0, 1080, 1080);
    bgGrad.addColorStop(0, '#312e81');
    bgGrad.addColorStop(0.5, '#4338ca');
    bgGrad.addColorStop(1, '#6d28d9');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1080, 1080);

    // Dekoratif ışık halkaları
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.arc(920, 160, 260, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(251, 191, 36, 0.12)';
    ctx.beginPath();
    ctx.arc(140, 920, 220, 0, Math.PI * 2);
    ctx.fill();

    // Üst Rozet
    ctx.font = 'bold 34px sans-serif';
    const badgeText = String(badge || 'EXAMGO PERFORMANS').toUpperCase();
    const badgeWidth = Math.min(720, ctx.measureText(badgeText).width + 90);
    this._roundRect(ctx, (1080 - badgeWidth) / 2, 110, badgeWidth, 72, 36);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, 540, 147);

    // Başlık
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText(String(title || 'YDS Hazırlık Özeti'), 540, 265);

    // Ana Skor Kartı
    this._roundRect(ctx, 110, 340, 860, 330, 44);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.stroke();

    ctx.fillStyle = '#fcd34d';
    ctx.font = '900 132px sans-serif';
    ctx.fillText(String(bigMetric || '0'), 540, 475);

    ctx.fillStyle = '#e0e7ff';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(String(subMetric || ''), 540, 595);

    // 3 Alt İstatistik Kutusu
    const safeStats = (stats || []).slice(0, 3);
    if (safeStats.length > 0) {
      const gap = 28;
      const boxW = (860 - gap * (safeStats.length - 1)) / safeStats.length;
      safeStats.forEach((st, idx) => {
        const bx = 110 + idx * (boxW + gap);
        const by = 715;
        this._roundRect(ctx, bx, by, boxW, 170, 30);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = '900 54px sans-serif';
        ctx.fillText(String(st.value ?? '0'), bx + boxW / 2, by + 72);

        ctx.fillStyle = '#c7d2fe';
        ctx.font = 'bold 26px sans-serif';
        ctx.fillText(String(st.label ?? ''), bx + boxW / 2, by + 128);
      });
    }

    // Alt İmza
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(footerNote, 540, 975);

    return canvas.toDataURL('image/png');
  }

  async shareResultCard(cardOptions) {
    const shareTitle = cardOptions?.title || 'ExamGo Başarım';
    const rawText = cardOptions?.shareText || `${shareTitle} - ${cardOptions?.bigMetric || ''} | ExamGo YDS/YÖKDİL/YDT`;
    const shareText = rawText.includes('eneskonur.github.io/indir')
      ? rawText
      : `${rawText}\n\nSen de ücretsiz dene: ${this.APP_DOWNLOAD_URL}?src=sharecard`;

    try {
      const dataUrl = this.renderShareCardDataUrl(cardOptions || {});
      const SharePlugin = window.Capacitor?.Plugins?.Share;
      const FilesystemPlugin = window.Capacitor?.Plugins?.Filesystem;

      if (this.isNative() && SharePlugin && typeof SharePlugin.share === 'function') {
        if (dataUrl && FilesystemPlugin && typeof FilesystemPlugin.writeFile === 'function') {
          try {
            const base64Data = dataUrl.split(',')[1];
            const fileName = `examgo-card-${Date.now()}.png`;
            const writeRes = await FilesystemPlugin.writeFile({
              path: fileName,
              data: base64Data,
              directory: 'CACHE'
            });
            await SharePlugin.share({
              title: shareTitle,
              text: shareText,
              files: [writeRes.uri],
              dialogTitle: 'Sonucunu Paylaş'
            });
            window.examgoAnalytics?.logEvent('share_card_created', { channel: 'native_image' });
            return true;
          } catch (_) {
            // Dosya paylaşımı desteklenmezse metin paylaşımına düş
          }
        }

        await SharePlugin.share({
          title: shareTitle,
          text: shareText,
          dialogTitle: 'Sonucunu Paylaş'
        });
        window.examgoAnalytics?.logEvent('share_card_created', { channel: 'native_text' });
        return true;
      }

      // Web ortamı fallback
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: shareTitle, text: shareText });
        window.examgoAnalytics?.logEvent('share_card_created', { channel: 'web_share' });
        return true;
      }

      if (dataUrl) {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = 'examgo-sonuc.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.examgoAnalytics?.logEvent('share_card_created', { channel: 'web_download' });
        return true;
      }
    } catch (err) {
      if (err && String(err.message || err).toLowerCase().includes('cancel')) {
        return false;
      }
      console.warn('[GrowthService] Paylaşım uyarısı:', err);
    }
    return false;
  }

  async shareAppInvite() {
    const profile = window.examProfileManager?.getSelectedProfile?.() || { shortName: 'YDS' };
    const title = 'ExamGo — YDS / YÖKDİL / YDT / IELTS Hazırlık';
    const text = `${profile.shortName} hazırlığında her gün 1 gerçek çıkmış ÖSYM sorusu, kelimeye göre soru arama ve 5 dk Sprint ile çalışıyorum! Sen de ücretsiz dene: ${this.APP_DOWNLOAD_URL}?src=invite`;
    try {
      const SharePlugin = window.Capacitor?.Plugins?.Share;
      if (this.isNative() && SharePlugin && typeof SharePlugin.share === 'function') {
        await SharePlugin.share({
          title,
          text,
          url: `${this.APP_DOWNLOAD_URL}?src=invite`,
          dialogTitle: 'ExamGo Uygulamasını Paylaş'
        });
        window.examgoAnalytics?.logEvent('app_invite_shared', { channel: 'native' });
        return true;
      }

      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title, text, url: `${this.APP_DOWNLOAD_URL}?src=invite` });
        window.examgoAnalytics?.logEvent('app_invite_shared', { channel: 'web_share' });
        return true;
      }

      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        window.examgoAnalytics?.logEvent('app_invite_shared', { channel: 'clipboard' });
        alert('Davet bağlantısı kopyalandı! Arkadaşına yapıştırıp gönderebilirsin.');
        return true;
      }
    } catch (err) {
      if (err && String(err.message || err).toLowerCase().includes('cancel')) {
        return false;
      }
      console.warn('[GrowthService] Davet paylaşım uyarısı:', err);
    }
    return false;
  }
}

window.examgoGrowth = new ExamGoGrowthService();
