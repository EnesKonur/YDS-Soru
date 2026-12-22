import fs from 'node:fs/promises';
import path from 'node:path';
import { runAppOperatorAgent } from './agents/app-operator.mjs';
import { runCopywriterAgent } from './agents/copywriter.mjs';
import { runCriticAgent } from './agents/critic.mjs';
import { runDesignerAgent } from './agents/designer.mjs';
import { runInstagramPublisherAgent } from './agents/instagram-publisher.mjs';
import { runStrategistAgent } from './agents/strategist.mjs';
import { BRAND_CONFIG } from './config/brand.mjs';
import {
  STUDIO_ROOT,
  buildCandidatePool,
  getIstanbulContext,
  loadExamGoData,
  loadHistory,
  recordPostInHistory,
  saveHistory
} from './lib/data-loader.mjs';
import { publishMediaToHost } from './lib/media-host.mjs';

async function loadDotEnvIfPresent() {
  const envPath = path.join(STUDIO_ROOT, '.env');
  try {
    const raw = await fs.readFile(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    }
  } catch {
    // .env optional (GitHub Actions uses Secrets)
  }
}

function parseCliArgs(argv) {
  const opts = {
    dryRun: process.env.DRY_RUN === 'true' || process.env.DRY_RUN === '1',
    mockAi: process.env.MOCK_AI === 'true' || process.env.MOCK_AI === '1',
    format: process.env.FORCE_FORMAT || 'auto',
    topicHint: process.env.TOPIC_HINT || ''
  };
  for (const arg of argv) {
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--mock-ai') opts.mockAi = true;
    else if (arg.startsWith('--format=')) opts.format = arg.split('=')[1].trim().toLowerCase();
    else if (arg.startsWith('--topic=')) opts.topicHint = arg.split('=').slice(1).join('=').trim();
  }
  if (opts.mockAi) process.env.MOCK_AI = 'true';
  return opts;
}

function formatSummaryMarkdown(report) {
  const lines = [
    `# ExamGo Günlük Instagram Ajan Raporu (${report.dateStr})`,
    '',
    `- **Format:** \`${report.format}\` | **Tema:** \`${report.themeId}\` | **Mod:** ${report.dryRun ? 'DRY RUN (Test)' : 'CANLI YAYIN'}`,
    `- **Seçilen ÖSYM Sorusu:** \`${report.questionId}\` (${report.exam}) — Doğru Cevap: **${report.correctAnswer}**`,
    `- **Hedef Kelime:** \`${report.targetWord}\` (${report.targetWordTr})`,
    `- **Eleştirmen Skoru:** **${report.finalScore}/100** (${report.approved ? 'ONAYLANDI' : 'REVİZYON SONRASI EN İYİ TUR'})`,
    `- **Yayın Durumu:** ${report.publishResult?.published ? `Yayında! Media ID: \`${report.publishResult.mediaId}\`` : 'Taslak / Dry-Run'}`,
    '',
    '## Ajan Süreleri',
    ...report.agentTimings.map((t) => `- **${t.agentName}**: ${(t.durationMs / 1000).toFixed(2)}s (${t.model || 'local'})`),
    '',
    '## Acımasız Eleştirmen Notu',
    `> ${report.criticVerdict?.honest_critique || '-'}`,
    '',
    '## Instagram Açıklaması (Caption)',
    '```text',
    report.copy?.full_caption || '',
    '```',
    '',
    '## İlk Yorum',
    `> ${report.copy?.first_comment || ''}`
  ];
  return lines.join('\n') + '\n';
}

async function main() {
  await loadDotEnvIfPresent();
  const cli = parseCliArgs(process.argv.slice(2));
  const istanbul = getIstanbulContext();
  const format = ['carousel', 'single', 'reel'].includes(cli.format)
    ? cli.format
    : istanbul.scheduledFormat;

  const runId = `${Date.now()}`;
  const outputDir = path.join(STUDIO_ROOT, 'output', istanbul.dateStr);
  await fs.mkdir(outputDir, { recursive: true });

  console.log(`\n=== EXAMGO 6-AJAN INSTAGRAM STÜDYOSU ===`);
  console.log(`Tarih: ${istanbul.trDateLabel} (${istanbul.dateStr}) | Format: ${format} | DryRun: ${cli.dryRun} | MockAI: ${cli.mockAi}`);

  const examGoData = await loadExamGoData();
  const history = await loadHistory();
  const { candidateQuestions, candidateWords } = buildCandidatePool(examGoData, history, cli.topicHint);
  const agentTimings = [];

  // 1. Ajan 1 — Stratejist
  console.log('[1/6] Ajan 1 (Stratejist) günlük konuyu, soruyu ve akışı planlıyor...');
  const stratRes = await runStrategistAgent({
    format,
    candidateQuestions,
    candidateWords,
    history,
    istanbul,
    topicHint: cli.topicHint
  });
  agentTimings.push(stratRes.meta);
  const { brief, groundTruth } = stratRes;
  console.log(`      -> Soru: ${groundTruth.question.id} (${groundTruth.question.correctAnswer}) | Kelime: ${groundTruth.wordInfo.word} (${groundTruth.wordInfo.tr})`);

  // 2. Ajan 2 — Uygulama Operatörü
  console.log('[2/6] Ajan 2 (Uygulama Operatörü) ExamGo uygulamasını açıp gerçek ekran görüntülerini alıyor...');
  const opRes = await runAppOperatorAgent({ brief, groundTruth, outputDir });
  agentTimings.push(opRes.meta);
  console.log(`      -> ${opRes.meta.captureCount} adet uygulama ekran görüntüsü yakalandı.`);

  // 3-4-5. Tasarımcı ↔ Metin Yazarı ↔ Acımasız Eleştirmen Döngüsü
  let bestRound = null;
  let criticFeedback = null;
  const maxRounds = 1 + BRAND_CONFIG.maxRevisions;

  for (let round = 1; round <= maxRounds; round++) {
    const roundDir = path.join(outputDir, `round_${round}`);
    console.log(`[3/6] Ajan 3 (Tasarımcı - Tur ${round}/${maxRounds}) görselleri/videoyu üretiyor...`);
    const designRes = await runDesignerAgent({
      brief,
      groundTruth,
      captures: opRes.captures,
      roundDir,
      criticFeedback
    });
    agentTimings.push(designRes.meta);

    console.log(`[4/6] Ajan 5 (Metin & Etiket Uzmanı - Tur ${round}/${maxRounds}) Instagram açıklamasını yazıyor...`);
    const copyRes = await runCopywriterAgent({
      brief,
      groundTruth,
      istanbul,
      criticFeedback
    });
    agentTimings.push(copyRes.meta);

    console.log(`[5/6] Ajan 4 (Acımasız Eleştirmen - Tur ${round}/${maxRounds}) görselleri ve metni denetliyor...`);
    const criticRes = await runCriticAgent({
      brief,
      groundTruth,
      designResult: designRes,
      copy: copyRes.copy,
      round
    });
    agentTimings.push(criticRes.meta);

    const score = Number(criticRes.verdict.total_score || 0);
    console.log(`      -> Skor: ${score}/100 | Onay: ${criticRes.verdict.approved ? 'EVET' : 'HAYIR'} | Engel: ${criticRes.verdict.critical_blockers.length}`);

    if (!bestRound || score >= bestRound.score) {
      bestRound = {
        round,
        roundDir,
        score,
        designRes,
        copy: copyRes.copy,
        verdict: criticRes.verdict
      };
    }

    if (criticRes.verdict.approved) break;
    criticFeedback = criticRes.verdict;
  }

  // Stage final media files
  const finalDir = path.join(outputDir, 'final');
  await fs.mkdir(finalDir, { recursive: true });
  const mediaFilesForHost = [];

  if (bestRound.designRes.format === 'carousel' || bestRound.designRes.format === 'single') {
    for (const asset of bestRound.designRes.feedAssets) {
      const dest = path.join(finalDir, path.basename(asset.localPath));
      await fs.copyFile(asset.localPath, dest);
      mediaFilesForHost.push({ kind: 'image', localPath: dest });
    }
  } else if (bestRound.designRes.format === 'reel') {
    const mp4Dest = path.join(finalDir, 'reel.mp4');
    const coverDest = path.join(finalDir, 'cover.jpg');
    await fs.copyFile(bestRound.designRes.reelVideo.localPath, mp4Dest);
    await fs.copyFile(bestRound.designRes.reelVideo.coverPath, coverDest);
    mediaFilesForHost.push({ kind: 'video', localPath: mp4Dest });
    mediaFilesForHost.push({ kind: 'cover', localPath: coverDest });
  }

  // Fatal media blocker guard before publishing
  const fatalBlockers = (bestRound.verdict.critical_blockers || []).filter((b) =>
    /eksik|bozuk|hiç|sınırını aşıyor|doğrulanamadı/i.test(b)
  );
  if (fatalBlockers.length > 0 && !cli.dryRun) {
    throw new Error(`Kritik kalite engeli nedeniyle yayın iptal edildi: ${fatalBlockers.join(' | ')}`);
  }

  // 6. Ajan 6 — Medya barındırma + Instagram Yayıncısı
  console.log(`[6/6] Ajan 6 (Instagram Yayıncısı) medya yükleme ve yayın adımını çalıştırıyor...`);
  const hostedMedia = await publishMediaToHost({
    files: mediaFilesForHost,
    dateStr: istanbul.dateStr,
    runId,
    dryRun: cli.dryRun
  });

  const publishResult = await runInstagramPublisherAgent({
    format: bestRound.designRes.format,
    hostedMedia,
    copy: bestRound.copy,
    dryRun: cli.dryRun
  });
  agentTimings.push(publishResult.meta);

  if (publishResult.published) {
    const nextHistory = recordPostInHistory(history, {
      date: istanbul.dateStr,
      format: bestRound.designRes.format,
      questionId: groundTruth.question.id,
      targetWord: groundTruth.wordInfo.word,
      mediaId: publishResult.mediaId,
      score: bestRound.score
    });
    await saveHistory(nextHistory);
  }

  const report = {
    dateStr: istanbul.dateStr,
    runId,
    dryRun: cli.dryRun,
    mockAi: cli.mockAi,
    format: bestRound.designRes.format,
    themeId: brief.theme_id,
    questionId: groundTruth.question.id,
    exam: groundTruth.question.exam,
    correctAnswer: groundTruth.question.correctAnswer,
    targetWord: groundTruth.wordInfo.word,
    targetWordTr: groundTruth.wordInfo.tr,
    selectedRound: bestRound.round,
    finalScore: bestRound.score,
    approved: bestRound.verdict.approved,
    criticVerdict: bestRound.verdict,
    copy: bestRound.copy,
    finalFiles: mediaFilesForHost.map((m) => path.relative(STUDIO_ROOT, m.localPath)),
    publishResult,
    agentTimings
  };

  await fs.writeFile(path.join(outputDir, 'run_report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
  const summaryMd = formatSummaryMarkdown(report);
  await fs.writeFile(path.join(outputDir, 'summary.md'), summaryMd, 'utf8');

  console.log(`\n✅ Tamamlandı! Rapor: ${path.join(outputDir, 'run_report.json')}`);
  console.log(`   Final dosyalar: ${report.finalFiles.join(', ')}\n`);
}

main().catch((err) => {
  console.error('\n❌ Stüdyo çalıştırma hatası:', err);
  process.exit(1);
});
