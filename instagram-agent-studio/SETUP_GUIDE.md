# ExamGo 6-Ajanlı Bulut Instagram Stüdyosu — Kurulum Rehberi

Bu sistem, bilgisayarın kapalı olsa bile **her gün Türkiye saatiyle 19:00 civarında** GitHub Actions bulut sunucularında çalışarak 6 uzman ajanla sıfırdan günlük içerik üretir, denetler ve `@examgo_yds` hesabında yayınlar.

> **Önemli Güvenlik Notu:** Şifreni asla GitHub'a veya koda yazmazsın. Instagram yalnızca resmi ve ücretsiz **Meta Instagram Graph API Token** ile yetkilendirilir.

---

## 1. 6 Ajanın Görev Dağılımı

1. **Ajan 1 — İçerik Stratejisti (`agents/strategist.mjs`):** `questions.js` (1.200 gerçek ÖSYM sorusu) ve `vocab-data.js` (962 akademik kelime) içinden daha önce paylaşılmamış en vurucu soru + kelime çiftini seçer, günün formatını (`carousel` / `single` / `reel`) ve temasını belirler.
2. **Ajan 2 — Uygulama Operatörü (`agents/app-operator.mjs`):** `www/index.html` uygulamasını gerçek headless tarayıcıda açar; kelime arama, tıkla-çevir sözlük, soru çözümü ve geri sayım ekranlarının yüksek çözünürlüklü ekran görüntülerini yakalar.
3. **Ajan 3 — Görsel & Video Tasarımcısı (`agents/designer.mjs`):** Uygulama ekran görüntülerini telefon çerçeveli modern 4:5 (1080×1350 JPEG) slayt kartlarına veya Türkçe seslendirmeli 9:16 (1080×1920 MP4) Reels videosuna dönüştürür. Taşma/kesilme kontrolünü otomatik yapar.
4. **Ajan 5 — Metin, Etiket & Büyüme Uzmanı (`agents/copywriter.mjs`):** İlk 125 karakteri kancalı açıklamayı, 8–12 hedef odaklı etiketi ve gönderi yayınlandıktan hemen sonra atılacak ilk yorumu hazırlar.
5. **Ajan 4 — Acımasız Eleştirmen (`agents/critic.mjs`):** Üretilen **tüm slayt/sahne görsellerini** Gemini Vision ile bizzat inceler; 82/100 altında puan verirse Tasarımcı ve Metin Yazarına somut revizyon görevi verip tekrar ürettirir (en fazla 2 revizyon turu).
6. **Ajan 6 — Instagram Yayıncısı (`agents/instagram-publisher.mjs`):** Medyaları HTTPS üzerine yükleyip Instagram Graph API v22.0 üzerinden gönderiyi ve ilk yorumu yayınlar.

---

## 2. Gerekli Hesaplar ve GitHub Secrets Kurulumu

GitHub deponda **Settings → Secrets and variables → Actions → New repository secret** yolunu izle ve şu secret'ları ekle:

### A) Gemini API Anahtarı
- **Secret Adı:** `GEMINI_API_KEY`
- **Nasıl Alınır:** [Google AI Studio](https://aistudio.google.com/apikey) üzerinden yeni bir API key oluştur.

### B) Medya Barındırma (Ücretsiz Cloudinary — Gizli Repolarla da Çalışır)
Instagram API görselleri ve videoları internetten indirir, bu yüzden herkese açık HTTPS linki gerekir:
1. [Cloudinary](https://cloudinary.com/) üzerinden ücretsiz hesap aç (aylık 25 GB ücretsiz).
2. Dashboard'dan şu 3 bilgiyi GitHub Secrets'a ekle:
   - `CLOUDINARY_CLOUD_NAME`
   - `CLOUDINARY_API_KEY`
   - `CLOUDINARY_API_SECRET`
   - *(Opsiyonel)* `MEDIA_HOST` = `cloudinary`

### C) Instagram Profesyonel Hesap & Graph API Token (Şifresiz)
1. Instagram uygulamasından hesabını ücretsiz **Profesyonel Hesap → İşletme (Business)** moduna geçir (`Ayarlar → Hesap türü ve araçları → Profesyonel hesaba geçiş yap`).
2. [Meta for Developers](https://developers.facebook.com/) üzerinden ücretsiz bir Uygulama (*App*) oluştur → **Instagram** ürününü (*API setup with Instagram login*) ekle.
3. Instagram hesabını test kullanıcısı olarak bağlayıp `instagram_business_basic`, `instagram_business_content_publish` (ve istersen ilk yorum için `instagram_business_manage_comments`) izinleriyle **uzun ömürlü Access Token** ve **Instagram User ID** değerlerini al.
4. GitHub Secrets'a ekle:
   - `IG_USER_ID`
   - `IG_ACCESS_TOKEN`

> **60 Günlük Token Yenileme:** Token süresi yaklaşmadan önce yerelde `IG_ACCESS_TOKEN=... npm run refresh-token` çalıştırarak şifresiz yeni 60 günlük token üretebilirsin.

---

## 3. İlk Test (Dry-Run) Nasıl Çalıştırılır?

GitHub'da **Actions → Daily ExamGo Instagram Agents → Run workflow** butonuna tıkla:
- `dry_run`: `true` seç (Instagram'da paylaşmadan tüm 6 ajanı çalıştırır).
- `force_format`: `carousel` (veya `reel` / `single`).
- Çalışma bitince **Artifacts → `examgo-instagram-daily-output`** zip dosyasını indirip üretilen slaytları, Reels videosunu ve Eleştirmen raporunu inceleyebilirsin.
- Her şey içine sindiğinde otomatik cron (`45 15 * * *` UTC = 18:45 TRT) her gün kendiliğinden çalışacaktır.
