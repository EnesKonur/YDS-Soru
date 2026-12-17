const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { ExamProfileManager, EXAM_PROFILES } = require('./exam-profiles.js');

console.log('=== RUNNING V2.0 RELEASE VERIFICATION ===');

// 1. Mutlak koruma: questions.js degismedi ve INITIAL_YDS_QUESTIONS === 1200
const diffQuestions = execSync('git diff --stat questions.js', { encoding: 'utf8' }).trim();
assert.strictEqual(diffQuestions, '', 'questions.js must remain completely unmodified!');
const { INITIAL_YDS_QUESTIONS, QuestionRepository } = require('./questions.js');
assert.strictEqual(INITIAL_YDS_QUESTIONS.length, 1200, 'INITIAL_YDS_QUESTIONS must stay 1200');
const { PRACTICE_YDS_QUESTIONS } = require('./practice_questions.js');
global.PRACTICE_YDS_QUESTIONS = PRACTICE_YDS_QUESTIONS;
const repo = new QuestionRepository();
assert.strictEqual(repo.getAvailableExams().length, 13, '13 custom exams must be intact');
assert.strictEqual(repo.getAllExamQuestions().length, 1040, '1040 custom exam questions must be intact');
console.log('  [PASS] questions.js intact (0 diff, 1200 authentic + 1040 custom exams)');

// 2. Offline CSS & CDN kaldirma kontrolu
const indexHtml = fs.readFileSync('index.html', 'utf8');
assert.ok(!indexHtml.includes('cdn.tailwindcss.com'), 'cdn.tailwindcss.com must be removed from index.html');
assert.ok(indexHtml.includes('tailwind.bundle.css'), 'tailwind.bundle.css must be linked in index.html');
const cssBundle = fs.readFileSync('tailwind.bundle.css', 'utf8');
assert.ok(cssBundle.length > 20000, 'tailwind.bundle.css must be non-empty compiled bundle');
const styleCss = fs.readFileSync('style.css', 'utf8');
assert.ok(!styleCss.includes('@import url(\'https://fonts.googleapis.com'), 'Blocking @import Google Fonts must be removed from style.css');
console.log('  [PASS] Offline-first CSS & non-blocking fonts verified');

// 2b. Zero-Emoji taramasi (tum HTML/JS/CSS kullanici dosyalari)
const emojiRe = /(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|[\u2600-\u26FF\u2700-\u27BF\uFE0F]|★)/gu;
for (const ef of ['index.html', 'style.css', 'app.js', 'vocab-trainer.js', 'exam-profiles.js', 'growth-service.js', 'ad-service.js', 'question-stats-service.js']) {
  const txt = fs.readFileSync(ef, 'utf8');
  const m = txt.match(emojiRe);
  assert.strictEqual(m ? m.length : 0, 0, `${ef} still contains emoji characters: ${m ? m.join(' ') : ''}`);
}
console.log('  [PASS] Zero emojis verified across all source files');

// 3. www/ eslesme kontrolu
for (const f of ['index.html', 'style.css', 'tailwind.bundle.css', 'exam-profiles.js', 'app.js', 'vocab-trainer.js', 'ad-service.js', 'growth-service.js', 'question-stats-service.js']) {
  const rootBuf = fs.readFileSync(f);
  const wwwBuf = fs.readFileSync(path.join('www', f));
  assert.ok(rootBuf.equals(wwwBuf), `www/${f} is out of sync with root`);
}
console.log('  [PASS] www/ directory 100% synced with root');

// 4. ExamProfileManager ve puan donusturucu kontrolu
const mgr = new ExamProfileManager();
assert.ok(Object.keys(EXAM_PROFILES).length >= 7, 'Must have at least 7 exam profiles');
const ydtMetric = mgr.formatMetricFromAccuracy(75, 'ydt', { total: 80, correct: 60 });
assert.strictEqual(ydtMetric.display, '55.0 Net', 'YDT net formula (60 - 20/4 = 55) failed');
const ieltsMetric = mgr.formatMetricFromAccuracy(80, 'ielts_toefl');
assert.strictEqual(ieltsMetric.display, 'Band 8.0', 'IELTS Band formatting failed');
const conv = mgr.convertScore('yds', 70);
assert.ok(conv && conv.ielts >= 6.0 && conv.toefl >= 80 && conv.ydtNet > 50, 'Score converter bounds failed');
console.log('  [PASS] Multi-exam profiles & score converter verified');

// 5. Headless Puppeteer Offline UI & E2E Flow Test
(async () => {
  const puppeteer = require('puppeteer');
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });

  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  // Tum dis ag isteklerini kes (100% offline simulasyonu)
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = req.url();
    if (url.startsWith('file://')) req.continue();
    else req.abort();
  });

  const fileUrl = 'file:///' + path.resolve('www/index.html').replace(/\\/g, '/');
  await page.goto(fileUrl, { waitUntil: 'domcontentloaded' });
  await new Promise((r) => setTimeout(r, 800));

  const checks = await page.evaluate(() => {
    const app = window.ydsApp;
    if (!app) return { ok: false, reason: 'ydsApp missing' };

    // Tailwind CSS gercekten yuklendi mi?
    const tabBar = document.getElementById('bottomTabBar');
    const tabBarStyle = tabBar ? getComputedStyle(tabBar) : null;

    // AdService balayi kontrolu (henuz 10 soru cozulmeden once)
    const initialGraceCheck = window.ydsAdService ? window.ydsAdService.isInGracePeriod() : null;

    // 1. Onboarding grid
    app.openOnboardingDialog();
    const onbGridCount = document.querySelectorAll('#onboardingExamGrid button').length;
    app.selectOnboardingExam('ydt');
    app.completeOnboarding(false);

    // 2. Sekme gecisleri
    app.switchMainTab('study');
    const studyVisible = !document.getElementById('studyHubView').classList.contains('hidden');
    app.switchMainTab('vocab');
    const vocabVisible = !document.getElementById('vocabHubView').classList.contains('hidden');
    app.switchMainTab('search');
    app.quickSearchWord('although');
    const searchVisible = !document.getElementById('searchHubView').classList.contains('hidden');
    return {
      ok: true,
      tabPos: tabBarStyle ? tabBarStyle.position : 'none',
      onbGridCount,
      studyVisible,
      vocabVisible,
      searchVisible,
      selectedExam: window.examProfileManager.getSelectedProfileId(),
      initialGraceCheck
    };
  });

  // Async sozluk ve baglam aramasi tamamlansin
  await new Promise((r) => setTimeout(r, 350));

  const checks2 = await page.evaluate(async () => {
    const app = window.ydsApp;
    const searchHtml = document.getElementById('contextSearchResultsContainer').innerHTML;
    app.switchMainTab('profile');
    const profileVisible = !document.getElementById('reportView').classList.contains('hidden');
    const convGrid = document.getElementById('scoreConvOutputGrid').children.length;
    app.switchMainTab('today');

    // 3. Gunun Cikmis Sorusu & Dinamik Analiz & 7 Gun Kilidi
    app.openDailyQuestion(0);
    const todayUnlocked = !document.getElementById('dailyQuestionContent').innerHTML.includes('Kısa Video İzle');
    app.answerDailyQuestion('A');
    const analysisRendered = document.getElementById('dailyQuestionContent').innerHTML.includes('Hızlı Çözüm Stratejisi');
    app.dailyArchiveOffset = 2;
    app.renderDailyQuestion();
    const pastLocked = document.getElementById('dailyQuestionContent').innerHTML.includes('Kısa Video İzle');
    app.closeDailyQuestion();

    // 4. 2 Dk Seviye Teshisi, Mikro Set, Match Rush & Odali Arkadas Duellosu
    const streakDayText = document.getElementById('streakDayCount')?.textContent;

    // 4a. Oda olusturma -> Lobi + 6 haneli Oda Kodu gorunumu -> Soru cozumu -> Skor Tablosu
    app.openDuelModal();
    await app.createDuelRoomLobby();
    const lobbyVisible = !document.getElementById('duelLobbyView').classList.contains('hidden');
    const createdRoomCode = (document.getElementById('duelLobbyCodeText')?.textContent || '').trim();
    app.beginActiveDuelQuestions();
    const duelCount = app.filteredQuestions.length;
    const duelQIds = app.filteredQuestions.map(q => q.id);
    const filterHiddenInDuel = document.getElementById('filterBarContainer').classList.contains('hidden');
    const duelBannerVisible = !document.getElementById('duelModeBanner').classList.contains('hidden');
    const duelBannerCode = (document.getElementById('duelBannerCodeText')?.textContent || '').trim();
    for (let i = 0; i < duelCount; i++) {
      app.currentIndex = i;
      if (i === 0) {
        // Ikinci bir arkadasin bu sorudaki canli secimini simule et
        app.activeDuelRoom.participants.push({
          uid: 'u_friend_test',
          name: 'Can',
          exam: 'YDS',
          status: 'solving',
          answered: 1,
          correct: 1,
          wrong: 0,
          total: duelCount,
          elapsedSec: 12,
          picks: { [duelQIds[0]]: { selected: 'C', isCorrect: true, ts: Date.now() } }
        });
      }
      app.handleOptionSelect('A');
      if (i === 0) {
        var duelPeersVisibleAfterAnswer = !document.getElementById('duelQuestionPeersCard')?.classList.contains('hidden');
        var duelPeersText = document.getElementById('duelQuestionPeersList')?.innerText || '';
      }
    }
    await new Promise(r => setTimeout(r, 850));
    const duelScoreboardVisible = !document.getElementById('duelScoreboardView').classList.contains('hidden');
    app.closeDuelModal();
    app.exitSpecialModeToStudy();

    // 4b. Ikinci kisinin ayni Oda Kodu ile odaya katilmasi ve birebir ayni sorulari acmasi
    await app.joinDuelByCode(createdRoomCode);
    app.beginActiveDuelQuestions();
    const joinedQIds = app.filteredQuestions.map(q => q.id);
    app.exitSpecialModeToStudy();

    // 4c. 2 Dk Seviye Teshisi (6 soru -> #specialResultModal + kalicilik)
    app.startPlacementDiagnostic();
    const diagCount = app.filteredQuestions.length;
    for (let i = 0; i < diagCount; i++) {
      app.currentIndex = i;
      app.handleOptionSelect('A');
    }
    await new Promise(r => setTimeout(r, 850));
    const specialResultVisibleAfterDiag = !document.getElementById('specialResultModal').classList.contains('hidden');
    const diagPillText = document.getElementById('diagnosticStatusPill')?.textContent || '';
    app.closeSpecialResultModal();
    app.exitSpecialModeToStudy();

    // 4d. 5 Soruluk Mikro Set -> #specialResultModal
    app.startMicroSet('Kelime Bilgisi');
    const microCount = app.filteredQuestions.length;
    const filterHiddenInMicro = document.getElementById('filterBarContainer').classList.contains('hidden');
    for (let i = 0; i < microCount; i++) {
      app.currentIndex = i;
      app.handleOptionSelect('A');
    }
    await new Promise(r => setTimeout(r, 850));
    const specialResultVisibleAfterMicro = !document.getElementById('specialResultModal').classList.contains('hidden');
    app.closeSpecialResultModal();
    app.exitSpecialModeToStudy();

    // 4e. Vocab Quiz -> Gunluk Gorev 'vocab' ilerlemesi ve +30 XP odulu
    app.openVocabQuizModal('all');
    for (let i = 0; i < 5; i++) {
      app.selectVocabQuizOption(0);
      if (i < 4) app.nextVocabQuizQuestion();
    }
    app.closeVocabQuizModal();
    const qState = app.loadDailyQuests();

    // 4f. Baglam Arama ("Soruyu Coz" 80 soruluk sinav tuzagina dusmemeli)
    app.quickSearchWord('despite');
    await new Promise(r => setTimeout(r, 250));
    const firstCtxBtn = document.querySelector('.ctx-solve-single-btn');
    if (firstCtxBtn) firstCtxBtn.click();
    const ctxStayedOutOfExam = app.isExamMode === false && app.currentView === 'question';
    app.showHomeView();

    // 4g. Match Rush yanlis eslestirme kilidi + 5 cift
    app.startMatchRush();
    const rushLeft = document.getElementById('matchRushLeftCol').children.length;
    app.selectMatchRushItem('left', 0);
    app.selectMatchRushItem('right', 1);
    const rushWrongLocked = app._matchRushWrongLock === true;
    app.closeMatchRush();

    // 5. AdService balayi & SRS kutulari & VocabTrainer exit
    const adSvc = window.ydsAdService;
    const graceCheck = adSvc ? adSvc.isInGracePeriod() : null;
    const srsLoaded = window.vocabTrainer && Array.isArray(window.vocabTrainer.vocabList) && window.vocabTrainer.vocabList.length > 900;

    return {
      searchHasMatch: searchHtml.includes('Soruyu Çöz'),
      profileVisible,
      convGrid,
      todayUnlocked,
      analysisRendered,
      pastLocked,
      streakDayText,
      lobbyVisible,
      createdRoomCode,
      duelCount,
      filterHiddenInDuel,
      duelBannerVisible,
      duelBannerCode,
      duelScoreboardVisible,
      duelPeersVisibleAfterAnswer,
      duelPeersHasFriendPick: (duelPeersText || '').includes('C Şıkkı'),
      sameQuestionsJoined: JSON.stringify(duelQIds) === JSON.stringify(joinedQIds),
      diagCount,
      specialResultVisibleAfterDiag,
      diagPillUpdated: diagPillText.includes('Sonuç:'),
      microCount,
      filterHiddenInMicro,
      specialResultVisibleAfterMicro,
      vocabQuestCompleted: qState.vocab >= 5 && qState.claimed_vocab === true,
      ctxStayedOutOfExam,
      rushLeft,
      rushWrongLocked,
      srsLoaded,
      domEmojiCount: ((document.body.innerText || '').match(/(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|[\u2600-\u26FF\u2700-\u27BF\uFE0F]|★)/gu) || []).length
    };
  });

  // Coklu ekran boyutu & yatay tasma + Gunun Sorusu baslik genisligi + modal otomatik olcekleme testleri
  const viewportResults = [];
  for (const vp of [
    { name: 'compact_360', width: 360, height: 740 },
    { name: 'phone_390', width: 390, height: 844 },
    { name: 'bluestacks_542', width: 542, height: 961 },
    { name: 'tablet_768', width: 768, height: 1024 }
  ]) {
    await page.setViewport({ width: vp.width, height: vp.height });
    await page.evaluate(() => { window.ydsApp.switchMainTab('today'); });
    await new Promise((r) => setTimeout(r, 150));
    const vpMetrics = await page.evaluate(() => {
      const sw = document.documentElement.scrollWidth;
      const iw = window.innerWidth;
      const ih = window.innerHeight;
      const h3 = Array.from(document.querySelectorAll('#homeView h3')).find(el => el.textContent.includes('Günün Gerçek Çıkmış Sorusu'));
      const h3Rect = h3 ? h3.getBoundingClientRect() : null;
      window.ydsApp.openDuelModal('lobby');
      const duelPanel = document.querySelector('#duelModal > div');
      const duelRect = duelPanel ? duelPanel.getBoundingClientRect() : null;
      window.ydsApp.closeDuelModal();
      return {
        sw,
        iw,
        ih,
        noOverflow: sw <= iw,
        dailyTitleWidth: h3Rect ? Math.round(h3Rect.width) : 0,
        duelFitsWidth: duelRect ? duelRect.width <= iw : false,
        duelFitsHeight: duelRect ? duelRect.height <= ih : false
      };
    });
    viewportResults.push({ ...vp, ...vpMetrics });
  }

  await browser.close();

  const merged = { ...checks, ...checks2 };
  console.log('  [E2E Offline Result]', JSON.stringify(merged, null, 2));
  assert.strictEqual(pageErrors.length, 0, 'Uncaught page errors in offline mode: ' + pageErrors.join('; '));
  assert.ok(merged.ok, 'App failed to boot');
  assert.strictEqual(merged.tabPos, 'fixed', 'Tailwind offline CSS failed to apply fixed positioning to #bottomTabBar');
  assert.ok(merged.onbGridCount >= 7, 'Onboarding grid should render >= 7 exams');
  assert.strictEqual(merged.selectedExam, 'ydt', 'Selected exam profile should persist');
  assert.ok(merged.studyVisible && merged.vocabVisible && merged.searchVisible && merged.profileVisible, 'All 5 bottom tabs must switch properly');
  assert.ok(merged.searchHasMatch, 'Context search must find matching questions for "although"');
  assert.strictEqual(merged.convGrid, 6, 'Score converter must render 6 equivalent cards');
  assert.ok(merged.todayUnlocked && merged.analysisRendered && merged.pastLocked, 'Daily authentic question VIP + 7-day lock check failed');
  assert.ok(/^\d+$/.test(merged.streakDayText) && !merged.streakDayText.includes('Gün'), 'streakDayCount must be pure number without duplicate "Gün" label');
  assert.ok(merged.lobbyVisible && merged.createdRoomCode.length === 6, 'Duel room must show 6-char Oda Kodu lobby');
  assert.ok(merged.filterHiddenInDuel && merged.duelBannerVisible && merged.duelBannerCode === merged.createdRoomCode, 'Duel banner with Oda Kodu and locked filter chrome required');
  assert.ok(merged.duelScoreboardVisible && merged.sameQuestionsJoined, 'Duel scoreboard & cross-device identical question code resolution required');
  assert.ok(merged.duelPeersVisibleAfterAnswer && merged.duelPeersHasFriendPick, 'Collaborative live friend pick must display after answering question');
  assert.strictEqual(merged.domEmojiCount, 0, 'Rendered DOM must contain 0 emojis');
  console.log('  [Multi-Viewport Result]', JSON.stringify(viewportResults));
  for (const r of viewportResults) {
    assert.ok(r.noOverflow, `Horizontal overflow at ${r.name}: scrollWidth=${r.sw} > innerWidth=${r.iw}`);
    assert.ok(r.dailyTitleWidth >= 240, `Daily question title crushed at ${r.name}: width=${r.dailyTitleWidth}`);
    assert.ok(r.duelFitsWidth && r.duelFitsHeight, `Duel modal exceeded viewport at ${r.name}`);
  }
  assert.ok(merged.diagCount === 6 && merged.specialResultVisibleAfterDiag && merged.diagPillUpdated, 'Diagnostic must open dedicated result modal and persist pill');
  assert.ok(merged.microCount === 5 && merged.filterHiddenInMicro && merged.specialResultVisibleAfterMicro, 'Micro set must complete cleanly into dedicated modal');
  assert.ok(merged.vocabQuestCompleted, 'Vocab quiz must advance daily vocab quest to 5/5 and claim XP');
  assert.ok(merged.ctxStayedOutOfExam, 'Context search single question must not trap user inside 80-question exam');
  assert.strictEqual(merged.rushLeft, 5, 'Match Rush must render 5 pairs');
  assert.strictEqual(merged.rushWrongLocked, true, 'Match Rush must show wrong-pair visual flash before clearing');
  assert.strictEqual(merged.initialGraceCheck, true, 'New user must start in 10-question ad grace period');
  assert.strictEqual(merged.srsLoaded, true, 'VocabTrainer must load 900+ words');

  console.log('\n>>> V2.0.1 RELEASE VERIFICATION PASSED 100%! <<<');
})().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
