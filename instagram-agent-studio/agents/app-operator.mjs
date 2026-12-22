import fs from 'node:fs/promises';
import path from 'node:path';
import puppeteer from 'puppeteer';
import { THEMES } from '../config/brand.mjs';
import { REPO_ROOT } from '../lib/data-loader.mjs';

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getLaunchArgs() {
  return [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu'
  ];
}

/**
 * Agent 2: App Operator
 * Launches ExamGo offline in headless Chromium, drives real user journeys,
 * and captures crisp high-DPI app screenshots for the Designer agent.
 */
export async function runAppOperatorAgent({ brief, groundTruth, outputDir }) {
  const startedAt = Date.now();
  const capturesDir = path.join(outputDir, 'app_captures');
  await fs.mkdir(capturesDir, { recursive: true });

  const themeCfg = THEMES[brief.theme_id] || THEMES.midnight_indigo;
  const preferDark = themeCfg.appTheme === 'dark';

  const browser = await puppeteer.launch({
    headless: true,
    args: getLaunchArgs()
  });

  const captured = {};
  const logs = [];

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });

    // Strictly offline mode matching verify_v2_release.js
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      if (req.url().startsWith('file://')) req.continue();
      else req.abort();
    });

    const appUrl = 'file:///' + path.join(REPO_ROOT, 'www', 'index.html').replace(/\\/g, '/');
    await page.goto(appUrl, { waitUntil: 'domcontentloaded' });
    await wait(900);

    // Complete onboarding + set desired app theme
    await page.evaluate((useDark) => {
      const app = window.ydsApp;
      if (!app) throw new Error('window.ydsApp not initialized');
      if (typeof app.selectOnboardingExam === 'function') {
        app.selectOnboardingExam('yds');
        app.completeOnboarding(false);
      }
      if (useDark) {
        document.documentElement.classList.add('dark');
        localStorage.setItem('yds_theme', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        localStorage.setItem('yds_theme', 'light');
      }
    }, preferDark);
    await wait(350);

    for (const step of brief.app_capture_plan || []) {
      const { step_id: stepId, action, param } = step;
      const targetWord = (param || groundTruth.wordInfo.word || 'although').split('|')[0];
      const targetQId = (param || groundTruth.question.id).split('|')[0];
      const targetAns = (param || '').split('|')[1] || groundTruth.question.correctAnswer;

      try {
        if (action === 'home_countdown') {
          await page.evaluate(() => {
            window.ydsApp.closeWordModal?.();
            window.ydsApp.closeDailyQuestion?.();
            window.ydsApp.switchMainTab('today');
            window.scrollTo({ top: 0, behavior: 'instant' });
          });
          await wait(350);
        } else if (action === 'search_word') {
          await page.evaluate((w) => {
            window.ydsApp.closeWordModal?.();
            window.ydsApp.quickSearchWord(w);
          }, targetWord);
          await wait(500);
        } else if (action === 'word_inspector') {
          await page.evaluate(async (w, fallbackW) => {
            window.ydsApp.switchMainTab('search');
            await window.ydsApp.openWordModal(w);
            const meaning = (document.getElementById('modalWordMeaning')?.textContent || '').toLowerCase();
            if (meaning.includes('internet') || meaning.includes('alınamadı') || meaning.includes('bulunamadı')) {
              await window.ydsApp.openWordModal(fallbackW);
            }
          }, targetWord, groundTruth.wordInfo.word);
          await wait(450);
        } else if (action === 'question_unsolved') {
          await page.evaluate((exactQ) => {
            window.ydsApp.closeWordModal?.();
            window.ydsApp.openContextSearchQuestion(exactQ.id, '');
            // Guarantee exact ground-truth question is displayed at index 0
            window.ydsApp.filteredQuestions = [exactQ];
            window.ydsApp.currentIndex = 0;
            window.ydsApp.renderQuestion();
            const qBox = document.getElementById('questionContainer');
            if (qBox) qBox.scrollIntoView({ block: 'start', behavior: 'instant' });
          }, groundTruth.question);
          await wait(450);
        } else if (action === 'question_solved') {
          await page.evaluate((exactQ, ans) => {
            window.ydsApp.closeWordModal?.();
            window.ydsApp.openContextSearchQuestion(exactQ.id, '');
            window.ydsApp.filteredQuestions = [exactQ];
            window.ydsApp.currentIndex = 0;
            window.ydsApp.renderQuestion();
            window.ydsApp.handleOptionSelect(ans);
            const optBox = document.getElementById('optionsContainer');
            if (optBox) optBox.scrollIntoView({ block: 'center', behavior: 'instant' });
          }, groundTruth.question, targetAns);
          await wait(550);
        } else if (action === 'score_converter') {
          await page.evaluate(() => {
            window.ydsApp.closeWordModal?.();
            window.ydsApp.switchMainTab('profile');
            const el = document.getElementById('scoreConvOutputGrid');
            if (el) el.scrollIntoView({ block: 'center', behavior: 'instant' });
          });
          await wait(400);
        } else if (action === 'match_rush') {
          await page.evaluate(() => {
            window.ydsApp.closeWordModal?.();
            window.ydsApp.startMatchRush();
          });
          await wait(450);
        }

        const outPath = path.join(capturesDir, `${stepId}.png`);
        await page.screenshot({ path: outPath, type: 'png' });
        const stat = await fs.stat(outPath);
        if (stat.size < 15_000) {
          throw new Error(`Screenshot ${stepId}.png unexpectedly small (${stat.size} bytes)`);
        }

        const b64 = (await fs.readFile(outPath)).toString('base64');
        captured[stepId] = {
          stepId,
          action,
          path: outPath,
          base64: b64,
          bytes: stat.size
        };
        logs.push(`Captured ${stepId} (${action}) -> ${Math.round(stat.size / 1024)} KB`);

        // Clean up modals after modal-specific captures
        if (action === 'word_inspector') {
          await page.evaluate(() => window.ydsApp.closeWordModal?.());
        } else if (action === 'match_rush') {
          await page.evaluate(() => window.ydsApp.closeMatchRush?.());
        }
      } catch (err) {
        logs.push(`Failed step ${stepId} (${action}): ${err?.message || err}`);
        throw err;
      }
    }
  } finally {
    await browser.close();
  }

  return {
    captures: captured,
    logs,
    meta: {
      agentName: 'Ajan-2-Uygulama-Operatoru',
      durationMs: Date.now() - startedAt,
      captureCount: Object.keys(captured).length
    }
  };
}
