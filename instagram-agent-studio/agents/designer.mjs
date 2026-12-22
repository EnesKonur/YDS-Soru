import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import puppeteer from 'puppeteer';
import { BRAND_CONFIG, CANVAS_SPECS, THEMES } from '../config/brand.mjs';
import { generateTurkishVoiceover, runStructuredAgent } from '../lib/gemini-client.mjs';

const execFileAsync = promisify(execFile);

const REVISION_SLIDES_SCHEMA = {
  type: 'object',
  properties: {
    slides: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          slide_number: { type: 'integer' },
          role: { type: 'string' },
          badge: { type: 'string' },
          headline: { type: 'string' },
          body: { type: 'string' },
          highlight_chip: { type: 'string' },
          screenshot_key: { type: 'string' },
          footer_note: { type: 'string' }
        },
        required: ['slide_number', 'role', 'badge', 'headline', 'body', 'highlight_chip', 'screenshot_key', 'footer_note']
      }
    },
    reel_scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          scene_number: { type: 'integer' },
          duration_sec: { type: 'number' },
          badge: { type: 'string' },
          on_screen_text: { type: 'string' },
          sub_caption: { type: 'string' },
          screenshot_key: { type: 'string' }
        },
        required: ['scene_number', 'duration_sec', 'badge', 'on_screen_text', 'sub_caption', 'screenshot_key']
      }
    }
  },
  required: ['slides', 'reel_scenes']
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getBrowserArgs() {
  return ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'];
}

function buildFeedSlideHtml({ slide, totalSlides, theme, screenshotDataUri, question, wordInfo, fontScale = 1.0 }) {
  const isQuestion = slide.role === 'question' || slide.role === 'single_card';
  const isCta = slide.role === 'cta';
  const isHook = slide.role === 'hook';

  const optionsHtml = isQuestion && question?.options
    ? `<div class="options-grid">
        ${Object.entries(question.options)
          .map(
            ([k, v]) => `
          <div class="opt-pill">
            <span class="opt-key">${escapeHtml(k)}</span>
            <span class="opt-val">${escapeHtml(v)}</span>
          </div>`
          )
          .join('')}
      </div>`
    : '';

  const phoneFrameHtml = screenshotDataUri
    ? `<div class="phone-shell ${isHook ? 'phone-tilted' : ''}">
        <img class="phone-screen" src="${screenshotDataUri}" alt="ExamGo Ekranı" />
      </div>`
    : '';

  const progressDots =
    totalSlides > 1
      ? `<div class="dots">${Array.from({ length: totalSlides }, (_, idx) => {
          const active = idx + 1 === slide.slide_number ? 'active' : '';
          return `<span class="dot ${active}"></span>`;
        }).join('')}</div>`
      : '';

  const slideCounter =
    totalSlides > 1 ? `<span class="counter">${slide.slide_number} / ${totalSlides}</span>` : `<span class="counter">${escapeHtml(BRAND_CONFIG.handle)}</span>`;

  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px;
    height: 1350px;
    overflow: hidden;
    font-family: 'Plus Jakarta Sans', 'Inter', 'Noto Sans', 'Segoe UI', 'DejaVu Sans', sans-serif;
    color: ${theme.textPrimary};
    background: ${theme.bgGradient};
    -webkit-font-smoothing: antialiased;
  }
  .canvas {
    position: relative;
    width: 1080px;
    height: 1350px;
    overflow: hidden;
    padding: 58px 64px 52px 64px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 24px;
  }
  .bg-decor {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    z-index: 0;
  }
  .orb {
    position: absolute;
    border-radius: 9999px;
    filter: blur(80px);
  }
  .orb-a { width: 520px; height: 520px; top: -140px; right: -120px; background: ${theme.orbA}; }
  .orb-b { width: 460px; height: 460px; bottom: -140px; left: -100px; background: ${theme.orbB}; }
  .grid-overlay {
    position: absolute;
    inset: 0;
    background-image: radial-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px);
    background-size: 28px 28px;
    z-index: 0;
  }
  .topbar, .main-stage, .footer { position: relative; z-index: 2; }
  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .brand-pill {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    padding: 10px 18px;
    border-radius: 999px;
    background: ${theme.cardBg};
    border: 1.5px solid ${theme.cardBorder};
    font-weight: 800;
    font-size: 22px;
    letter-spacing: 0.02em;
  }
  .brand-dot {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: ${theme.accent};
    box-shadow: 0 0 16px ${theme.accent};
  }
  .badge {
    padding: 10px 20px;
    border-radius: 999px;
    background: ${theme.accentSoft};
    border: 1.5px solid ${theme.cardBorder};
    color: ${theme.badgeText};
    font-size: 20px;
    font-weight: 800;
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }
  .main-stage {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 24px;
    min-height: 0;
  }
  .copy-card {
    background: ${theme.cardBg};
    border: 1.5px solid ${theme.cardBorder};
    border-radius: 32px;
    padding: 34px 38px;
    box-shadow: 0 24px 55px rgba(2, 6, 23, 0.28);
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .headline {
    font-size: ${Math.round((isHook || isCta ? 50 : 41) * fontScale)}px;
    line-height: 1.16;
    font-weight: 900;
    letter-spacing: -0.02em;
  }
  .body-text {
    font-size: ${Math.round((isQuestion ? 25 : 27) * fontScale)}px;
    line-height: 1.44;
    color: ${theme.textSecondary};
    font-weight: 500;
    white-space: pre-line;
  }
  .chip-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 4px;
  }
  .highlight-chip {
    display: inline-flex;
    align-items: center;
    padding: 10px 20px;
    border-radius: 16px;
    background: ${theme.accentStrong};
    color: #ffffff;
    font-weight: 800;
    font-size: ${Math.round(22 * fontScale)}px;
    letter-spacing: 0.01em;
  }
  .secondary-chip {
    display: inline-flex;
    align-items: center;
    padding: 10px 18px;
    border-radius: 16px;
    background: ${theme.accentSoft};
    border: 1px solid ${theme.cardBorder};
    color: ${theme.badgeText};
    font-weight: 700;
    font-size: ${Math.round(20 * fontScale)}px;
  }
  .split-area {
    display: grid;
    grid-template-columns: ${isQuestion ? '1.18fr 0.82fr' : '1.04fr 0.96fr'};
    gap: 26px;
    align-items: center;
    min-height: 0;
  }
  .options-grid {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .opt-pill {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px 18px;
    border-radius: 18px;
    background: ${theme.cardBg};
    border: 1.5px solid ${theme.cardBorder};
    font-size: ${Math.round(22 * fontScale)}px;
    font-weight: 600;
  }
  .opt-key {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: ${theme.accentSoft};
    color: ${theme.badgeText};
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-weight: 900;
    flex-shrink: 0;
  }
  .opt-val {
    line-height: 1.25;
  }
  .phone-wrap {
    display: flex;
    justify-content: center;
    align-items: center;
  }
  .phone-shell {
    width: ${isQuestion ? '335px' : '365px'};
    height: ${isQuestion ? '650px' : '640px'};
    border-radius: 44px;
    padding: 12px;
    background: linear-gradient(145deg, #1e293b, #020617);
    border: 3px solid rgba(255, 255, 255, 0.22);
    box-shadow: 0 30px 70px rgba(0, 0, 0, 0.45);
    position: relative;
    overflow: hidden;
  }
  .phone-tilted {
    transform: rotate(-1.5deg);
  }
  .phone-notch {
    position: absolute;
    top: 18px;
    left: 50%;
    transform: translateX(-50%);
    width: 96px;
    height: 20px;
    border-radius: 999px;
    background: #020617;
    z-index: 3;
  }
  .phone-screen {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
    border-radius: 34px;
    display: block;
  }
  .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 14px;
    border-top: 1px solid ${theme.cardBorder};
    gap: 16px;
  }
  .footer-note {
    font-size: 22px;
    font-weight: 700;
    color: ${theme.textSecondary};
  }
  .footer-right {
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .dots {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 999px;
    background: rgba(148, 163, 184, 0.38);
  }
  .dot.active {
    width: 28px;
    background: ${theme.accent};
  }
  .counter {
    font-size: 21px;
    font-weight: 800;
    color: ${theme.badgeText};
  }
</style>
</head>
<body>
  <div class="canvas" id="artboard">
    <div class="bg-decor">
      <div class="orb orb-a"></div>
      <div class="orb orb-b"></div>
      <div class="grid-overlay"></div>
    </div>

    <div class="topbar">
      <div class="brand-pill">
        <span class="brand-dot"></span>
        <span>${escapeHtml(BRAND_CONFIG.appName)} • ${escapeHtml(BRAND_CONFIG.handle)}</span>
      </div>
      <div class="badge">${escapeHtml(slide.badge)}</div>
    </div>

    <div class="main-stage">
      <div class="copy-card">
        <h1 class="headline" data-audit="text">${escapeHtml(slide.headline)}</h1>
        ${!isQuestion ? `<p class="body-text" data-audit="text">${escapeHtml(slide.body)}</p>` : ''}
        <div class="chip-row">
          <span class="highlight-chip" data-audit="text">${escapeHtml(slide.highlight_chip)}</span>
          ${wordInfo && (slide.role === 'app_proof' || slide.role === 'vocab_takeaway') ? `<span class="secondary-chip" data-audit="text">${escapeHtml(wordInfo.word)} = ${escapeHtml(wordInfo.tr)}</span>` : ''}
        </div>
      </div>

      <div class="split-area">
        <div>
          ${
            isQuestion
              ? `<div class="copy-card" style="padding: 26px 30px; margin-bottom: 16px;">
                   <p class="body-text" style="font-size:${Math.round(24 * fontScale)}px; color:${theme.textPrimary};" data-audit="text">${escapeHtml(slide.body)}</p>
                 </div>
                 ${optionsHtml}`
              : `<div class="copy-card" style="padding: 28px 32px;">
                   <div style="font-size: 18px; font-weight: 800; color: ${theme.accent}; text-transform: uppercase; letter-spacing: 0.06em;">
                     EXAMGO GERÇEK EKRAN GÖRÜNTÜSÜ
                   </div>
                   <p class="body-text" style="font-size: ${Math.round(24 * fontScale)}px;" data-audit="text">
                     ${
                       isCta
                         ? `• 1.200+ Gerçek Çıkmış ÖSYM Sorusu\n• 13 Adet 80 Soruluk Tam Deneme\n• Kelime Yaz → Anında Soruda Gör\n• %100 Çevrimdışı Çalışma`
                         : `Sınavda karşına çıkacak gerçek soru düzeni ve tek tık Türkçe kelime çözümü doğrudan uygulamadan alınmıştır.`
                     }
                   </p>
                 </div>`
          }
        </div>
        <div class="phone-wrap">${phoneFrameHtml}</div>
      </div>
    </div>

    <div class="footer">
      <div class="footer-note" data-audit="text">${escapeHtml(slide.footer_note)}</div>
      <div class="footer-right">
        ${progressDots}
        ${slideCounter}
      </div>
    </div>
  </div>
</body>
</html>`;
}

function buildReelSceneHtml({ scene, totalScenes, theme, screenshotDataUri, fontScale = 1.0 }) {
  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px;
    height: 1920px;
    overflow: hidden;
    font-family: 'Plus Jakarta Sans', 'Inter', 'Noto Sans', 'Segoe UI', 'DejaVu Sans', sans-serif;
    color: ${theme.textPrimary};
    background: ${theme.bgGradient};
  }
  .canvas {
    position: relative;
    width: 1080px;
    height: 1920px;
    overflow: hidden;
    padding: ${CANVAS_SPECS.reel.safeTop}px ${CANVAS_SPECS.reel.safeRight}px ${CANVAS_SPECS.reel.safeBottom}px ${CANVAS_SPECS.reel.safeLeft}px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 24px;
  }
  .bg-decor {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    z-index: 0;
  }
  .orb-a {
    position: absolute; width: 640px; height: 640px; top: -120px; right: -120px;
    border-radius: 50%; filter: blur(90px); background: ${theme.orbA};
  }
  .orb-b {
    position: absolute; width: 580px; height: 580px; bottom: 120px; left: -120px;
    border-radius: 50%; filter: blur(90px); background: ${theme.orbB};
  }
  .header, .phone-center, .bottom-banner { position: relative; z-index: 2; }
  .header {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .pill-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .badge {
    display: inline-flex;
    padding: 10px 22px;
    border-radius: 999px;
    background: ${theme.accentStrong};
    color: #ffffff;
    font-size: 23px;
    font-weight: 900;
    letter-spacing: 0.04em;
  }
  .step-tag {
    font-size: 22px;
    font-weight: 800;
    color: ${theme.badgeText};
  }
  .hook-box {
    background: ${theme.cardBg};
    border: 2px solid ${theme.cardBorder};
    border-radius: 28px;
    padding: 28px 32px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.32);
  }
  .on-screen {
    font-size: ${Math.round(40 * fontScale)}px;
    line-height: 1.2;
    font-weight: 900;
  }
  .phone-center {
    flex: 1;
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 0;
  }
  .phone-shell {
    width: 440px;
    height: 760px;
    border-radius: 48px;
    padding: 14px;
    background: linear-gradient(145deg, #1e293b, #020617);
    border: 3px solid rgba(255, 255, 255, 0.25);
    box-shadow: 0 32px 72px rgba(0, 0, 0, 0.48);
    overflow: hidden;
  }
  .phone-screen {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
    border-radius: 36px;
  }
  .bottom-banner {
    background: ${theme.cardBg};
    border: 1.5px solid ${theme.cardBorder};
    border-radius: 22px;
    padding: 20px 26px;
    text-align: center;
  }
  .sub-caption {
    font-size: ${Math.round(28 * fontScale)}px;
    font-weight: 800;
    color: ${theme.textPrimary};
  }
</style>
</head>
<body>
  <div class="canvas" id="artboard">
    <div class="bg-decor">
      <div class="orb-a"></div>
      <div class="orb-b"></div>
    </div>

    <div class="header">
      <div class="pill-row">
        <span class="badge">${escapeHtml(scene.badge)}</span>
        <span class="step-tag">${scene.scene_number} / ${totalScenes} • ${escapeHtml(BRAND_CONFIG.appName)}</span>
      </div>
      <div class="hook-box">
        <div class="on-screen" data-audit="text">${escapeHtml(scene.on_screen_text)}</div>
      </div>
    </div>

    <div class="phone-center">
      <div class="phone-shell">
        ${screenshotDataUri ? `<img class="phone-screen" src="${screenshotDataUri}" alt="ExamGo Reel" />` : ''}
      </div>
    </div>

    <div class="bottom-banner">
      <div class="sub-caption" data-audit="text">${escapeHtml(scene.sub_caption)}</div>
    </div>
  </div>
</body>
</html>`;
}

async function renderHtmlWithOverflowCheck({ page, buildHtmlFn, width, height, outPath, imgType }) {
  let fontScale = 1.0;
  let lastAudit = { hasOverflow: false, issues: [] };

  await page.setViewport({ width, height, deviceScaleFactor: 1 });

  for (let attempt = 0; attempt < 4; attempt++) {
    const html = buildHtmlFn(fontScale);
    await page.setContent(html, { waitUntil: 'load' });

    lastAudit = await page.evaluate((vw, vh) => {
      const issues = [];
      const docEl = document.documentElement;
      if (docEl.scrollHeight > vh + 2 || docEl.scrollWidth > vw + 2) {
        issues.push(`Artboard overflow: ${docEl.scrollWidth}x${docEl.scrollHeight} > ${vw}x${vh}`);
      }
      document.querySelectorAll('[data-audit="text"]').forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.right > vw - 12 || rect.bottom > vh - 12) {
          issues.push(`Element overflow: "${(el.textContent || '').slice(0, 40)}"`);
        }
      });
      return { hasOverflow: issues.length > 0, issues };
    }, width, height);

    if (!lastAudit.hasOverflow) break;
    fontScale = Number((fontScale - 0.1).toFixed(2));
  }

  const screenshotOpts =
    imgType === 'jpeg'
      ? { path: outPath, type: 'jpeg', quality: 95 }
      : { path: outPath, type: 'png' };
  await page.screenshot(screenshotOpts);
  return lastAudit;
}

async function refineDesignForRevision({ brief, criticFeedback }) {
  const prompt = `Aşağıdaki eleştirmen düzeltme isteklerine göre slayt veya sahne metinlerini iyileştir.
KURALLAR:
- selected_question_id ve correctAnswer bilgisini ASLA değiştirme.
- screenshot_key değerlerini koru.
- Metinleri daha kısa, keskin ve yüksek kontrastlı yap.

ELEŞTİRMEN GERİ BİLDİRİMİ:
${JSON.stringify(criticFeedback.designer_fixes || [], null, 2)}

MEVCUT SLAYTLAR:
${JSON.stringify(brief.slides || [], null, 2)}

MEVCUT REEL SAHNELERİ:
${JSON.stringify(brief.reel_plan?.scenes || [], null, 2)}`;

  const res = await runStructuredAgent({
    agentName: 'Ajan-3-Tasarimci-Revizyon',
    systemInstruction: 'Sen Instagram eğitim tasarımı editörüsün. Eleştirmenin verdiği tasarım/metin düzeltmelerini uygula ve aynı yapıda geri döndür.',
    input: prompt,
    schema: REVISION_SLIDES_SCHEMA,
    mockOutput: () => ({
      slides: (brief.slides || []).map((s) => ({
        ...s,
        headline: s.headline.length > 70 ? `${s.headline.slice(0, 67)}...` : s.headline
      })),
      reel_scenes: brief.reel_plan?.scenes || []
    })
  });

  if (Array.isArray(res.data.slides) && res.data.slides.length > 0) {
    brief.slides = res.data.slides;
  }
  if (Array.isArray(res.data.reel_scenes) && res.data.reel_scenes.length > 0 && brief.reel_plan) {
    brief.reel_plan.scenes = res.data.reel_scenes;
  }
}

async function assembleReelMp4({ sceneFiles, voiceoverPath, outputMp4Path }) {
  // Build concatenated smooth-motion vertical MP4 with 30fps h264 + aac + faststart
  const inputs = [];
  const filterParts = [];
  const totalScenes = sceneFiles.length;

  for (let i = 0; i < totalScenes; i++) {
    const sf = sceneFiles[i];
    const dur = Math.max(2.5, Number(sf.durationSec) || 3.8);
    inputs.push('-loop', '1', '-t', String(dur), '-i', sf.path);
    const frames = Math.round(dur * 30);
    filterParts.push(
      `[${i}:v]scale=1080:1920,zoompan=z='min(zoom+0.0012,1.06)':d=${frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x1920:fps=30,format=yuv420p[v${i}]`
    );
  }

  inputs.push('-i', voiceoverPath);
  const concatInputs = Array.from({ length: totalScenes }, (_, i) => `[v${i}]`).join('');
  filterParts.push(`${concatInputs}concat=n=${totalScenes}:v=1:a=0[vout]`);

  const args = [
    '-y',
    ...inputs,
    '-filter_complex',
    filterParts.join(';'),
    '-map', '[vout]',
    '-map', `${totalScenes}:a`,
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '21',
    '-pix_fmt', 'yuv420p',
    '-r', '30',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-shortest',
    '-movflags', '+faststart',
    outputMp4Path
  ];

  await execFileAsync('ffmpeg', args);

  // Verify MP4 via ffprobe
  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'stream=codec_type,codec_name,width,height:format=duration',
    '-of', 'json',
    outputMp4Path
  ]);

  const probe = JSON.parse(stdout || '{}');
  const streams = probe.streams || [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');
  const durationSec = Number(probe.format?.duration || 0);

  if (!videoStream || videoStream.width !== 1080 || videoStream.height !== 1920) {
    throw new Error(`Invalid Reel video dimensions: ${JSON.stringify(videoStream)}`);
  }
  if (!audioStream) {
    throw new Error('Reel MP4 is missing AAC audio stream.');
  }
  return { durationSec, videoStream, audioStream };
}

/**
 * Agent 3: Visual & Video Designer
 * Renders Instagram-ready 4:5 JPEGs (carousel/single) or 9:16 H.264/AAC MP4 Reel + cover.jpg.
 */
export async function runDesignerAgent({
  brief,
  groundTruth,
  captures,
  roundDir,
  criticFeedback = null
}) {
  const startedAt = Date.now();
  await fs.mkdir(roundDir, { recursive: true });

  if (criticFeedback && (criticFeedback.designer_fixes || []).length > 0) {
    await refineDesignForRevision({ brief, criticFeedback });
  }

  const theme = THEMES[brief.theme_id] || THEMES.midnight_indigo;
  const fallbackCap = Object.values(captures)[0];

  const getScreenshotUri = (key) => {
    const cap = captures[key] || fallbackCap;
    return cap ? `data:image/png;base64,${cap.base64}` : '';
  };

  const browser = await puppeteer.launch({ headless: true, args: getBrowserArgs() });
  const layoutIssues = [];
  const feedAssets = [];
  const reelSceneAssets = [];
  let reelVideo = null;

  try {
    const page = await browser.newPage();

    if (brief.format === 'carousel' || brief.format === 'single') {
      const slides = brief.format === 'single' ? brief.slides.slice(0, 1) : brief.slides;
      for (let i = 0; i < slides.length; i++) {
        const slide = slides[i];
        const outFile = path.join(roundDir, `slide_${String(i + 1).padStart(2, '0')}.jpg`);
        const audit = await renderHtmlWithOverflowCheck({
          page,
          width: CANVAS_SPECS.feed.width,
          height: CANVAS_SPECS.feed.height,
          outPath: outFile,
          imgType: 'jpeg',
          buildHtmlFn: (scale) =>
            buildFeedSlideHtml({
              slide,
              totalSlides: slides.length,
              theme,
              screenshotDataUri: getScreenshotUri(slide.screenshot_key),
              question: groundTruth.question,
              wordInfo: groundTruth.wordInfo,
              fontScale: scale
            })
        });

        if (audit.hasOverflow) {
          layoutIssues.push(`slide_${i + 1}: ${audit.issues.join('; ')}`);
        }
        const buf = await fs.readFile(outFile);
        feedAssets.push({
          kind: 'image',
          slideNumber: i + 1,
          localPath: outFile,
          base64: buf.toString('base64'),
          mimeType: 'image/jpeg',
          bytes: buf.length
        });
      }
    } else if (brief.format === 'reel') {
      const scenes = brief.reel_plan?.scenes || [];
      for (let i = 0; i < scenes.length; i++) {
        const scene = scenes[i];
        const scenePng = path.join(roundDir, `reel_scene_${String(i + 1).padStart(2, '0')}.png`);
        const audit = await renderHtmlWithOverflowCheck({
          page,
          width: CANVAS_SPECS.reel.width,
          height: CANVAS_SPECS.reel.height,
          outPath: scenePng,
          imgType: 'png',
          buildHtmlFn: (scale) =>
            buildReelSceneHtml({
              scene,
              totalScenes: scenes.length,
              theme,
              screenshotDataUri: getScreenshotUri(scene.screenshot_key),
              fontScale: scale
            })
        });

        if (audit.hasOverflow) {
          layoutIssues.push(`reel_scene_${i + 1}: ${audit.issues.join('; ')}`);
        }

        const buf = await fs.readFile(scenePng);
        reelSceneAssets.push({
          kind: 'image',
          sceneNumber: i + 1,
          durationSec: scene.duration_sec || 3.8,
          path: scenePng,
          localPath: scenePng,
          base64: buf.toString('base64'),
          mimeType: 'image/png',
          bytes: buf.length
        });
      }

      // Render cover.jpg from Scene 1
      const coverPath = path.join(roundDir, 'cover.jpg');
      await renderHtmlWithOverflowCheck({
        page,
        width: CANVAS_SPECS.reel.width,
        height: CANVAS_SPECS.reel.height,
        outPath: coverPath,
        imgType: 'jpeg',
        buildHtmlFn: (scale) =>
          buildReelSceneHtml({
            scene: scenes[0],
            totalScenes: scenes.length,
            theme,
            screenshotDataUri: getScreenshotUri(scenes[0]?.screenshot_key),
            fontScale: scale
          })
      });

      const voiceoverPath = path.join(roundDir, 'voiceover.wav');
      const totalPlannedSec = reelSceneAssets.reduce((acc, s) => acc + s.durationSec, 0);
      const ttsInfo = await generateTurkishVoiceover({
        text: brief.reel_plan?.voiceover_script,
        style: brief.reel_plan?.voice_style,
        outputPath: voiceoverPath,
        fallbackDurationSec: Math.ceil(totalPlannedSec)
      });

      const mp4Path = path.join(roundDir, 'reel.mp4');
      const probeInfo = await assembleReelMp4({
        sceneFiles: reelSceneAssets,
        voiceoverPath,
        outputMp4Path: mp4Path
      });

      const mp4Stat = await fs.stat(mp4Path);
      reelVideo = {
        kind: 'video',
        localPath: mp4Path,
        coverPath,
        bytes: mp4Stat.size,
        durationSec: probeInfo.durationSec,
        ttsUsed: ttsInfo.usedTts,
        probe: probeInfo
      };
    }
  } finally {
    await browser.close();
  }

  return {
    format: brief.format,
    feedAssets,
    reelSceneAssets,
    reelVideo,
    layoutAudit: {
      hasOverflow: layoutIssues.length > 0,
      issues: layoutIssues
    },
    meta: {
      agentName: 'Ajan-3-Tasarimci',
      durationMs: Date.now() - startedAt
    }
  };
}
