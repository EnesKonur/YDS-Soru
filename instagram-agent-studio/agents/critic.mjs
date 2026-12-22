import { BRAND_CONFIG } from '../config/brand.mjs';
import { runStructuredAgent } from '../lib/gemini-client.mjs';

const CRITIC_SCHEMA = {
  type: 'object',
  properties: {
    approved: { type: 'boolean' },
    total_score: { type: 'integer' },
    scores: {
      type: 'object',
      properties: {
        hook_power: { type: 'integer' },
        academic_accuracy: { type: 'integer' },
        visual_readability: { type: 'integer' },
        app_integration: { type: 'integer' },
        engagement_cta: { type: 'integer' },
        caption_hashtags: { type: 'integer' }
      },
      required: [
        'hook_power',
        'academic_accuracy',
        'visual_readability',
        'app_integration',
        'engagement_cta',
        'caption_hashtags'
      ]
    },
    critical_blockers: { type: 'array', items: { type: 'string' } },
    honest_critique: { type: 'string' },
    designer_fixes: { type: 'array', items: { type: 'string' } },
    copywriter_fixes: { type: 'array', items: { type: 'string' } }
  },
  required: [
    'approved',
    'total_score',
    'scores',
    'critical_blockers',
    'honest_critique',
    'designer_fixes',
    'copywriter_fixes'
  ]
};

function runDeterministicQa({ brief, groundTruth, designResult, copy }) {
  const blockers = [];
  const designerFixes = [];
  const copywriterFixes = [];

  if (designResult.layoutAudit?.hasOverflow) {
    blockers.push(`DOM metin taşması tespit edildi: ${designResult.layoutAudit.issues.join(' | ')}`);
    designerFixes.push('Taşan başlık veya gövde metinlerini kısalt ve font ölçeğini küçült.');
  }

  if (brief.format === 'carousel' || brief.format === 'single') {
    if (!designResult.feedAssets || designResult.feedAssets.length === 0) {
      blockers.push('Hiç JPEG görsel üretilmedi.');
    } else {
      for (const a of designResult.feedAssets) {
        if (a.bytes < 20_000) {
          blockers.push(`Slayt ${a.slideNumber} dosya boyutu çok küçük (${a.bytes} bayt), bozuk olabilir.`);
        }
      }
    }
  } else if (brief.format === 'reel') {
    if (!designResult.reelVideo || designResult.reelVideo.bytes < 80_000) {
      blockers.push('Reel MP4 dosyası eksik veya bozuk.');
    }
    const dur = designResult.reelVideo?.durationSec || 0;
    if (dur < 5 || dur > 90) {
      blockers.push(`Reel süresi Instagram sınırları dışında (${dur}s).`);
    }
  }

  // Verify ground truth answer accuracy on solution slides/scenes
  const expectedAns = groundTruth.question.correctAnswer;
  const solutionSlide = (brief.slides || []).find((s) => s.role === 'solution');
  if (solutionSlide) {
    const combined = `${solutionSlide.badge} ${solutionSlide.headline} ${solutionSlide.highlight_chip}`;
    if (!combined.includes(expectedAns)) {
      blockers.push(`Çözüm slaytında doğru şık (${expectedAns}) doğrulanamadı.`);
      designerFixes.push(`Çözüm slaytında doğru cevabın "${expectedAns}" olduğunu net biçimde göster.`);
    }
  }

  // Copy checks
  if (!copy.hook_line || copy.hook_line.length > 135) {
    copywriterFixes.push('İlk kanca cümlesini (hook_line) 125 karakterin altına indir.');
  }
  if ((copy._allHashtags || []).length < 6 || (copy._allHashtags || []).length > 14) {
    copywriterFixes.push('Hashtag sayısını 8–12 arasında tut.');
  }
  if (!copy.full_caption || copy.full_caption.length > 2100) {
    blockers.push('Instagram açıklama metni 2100 karakter sınırını aşıyor.');
  }

  return { blockers, designerFixes, copywriterFixes };
}

/**
 * Agent 4: Brutally Honest Critic & Multimodal QA Reviewer
 * Inspects every rendered JPEG/PNG image via Gemini Vision + deterministic checks.
 */
export async function runCriticAgent({ brief, groundTruth, designResult, copy, round }) {
  const det = runDeterministicQa({ brief, groundTruth, designResult, copy });

  // Collect visual assets to send as inline base64 images
  const visualAssets =
    brief.format === 'reel'
      ? (designResult.reelSceneAssets || []).map((s) => ({
          label: `Reel Sahne ${s.sceneNumber}`,
          mimeType: s.mimeType || 'image/png',
          base64: s.base64
        }))
      : (designResult.feedAssets || []).map((s) => ({
          label: `Slayt ${s.slideNumber}`,
          mimeType: s.mimeType || 'image/jpeg',
          base64: s.base64
        }));

  const systemInstruction = `Sen acımasız derecede dürüst, standartları yüksek bir Instagram Büyüme ve Akademik Kalite Direktörüsün.
Görevin: Üretilen görselleri BİZZAT inceleyerek yayına hazır olup olmadığını değerlendirmek ve zayıf noktaları hiç yumuşatmadan söylemek.

PUANLAMA (Toplam 100 Puan):
- hook_power (0-20): İlk görsel/kanca 1.5 saniyede kaydırmayı durduruyor mu?
- academic_accuracy (0-20): ÖSYM sorusu ve "${groundTruth.question.correctAnswer}" doğru cevabı + "${groundTruth.wordInfo.word}" anlamı %100 doğru mu?
- visual_readability (0-20): Telefondan bakınca metinler rahat okunuyor mu, kesilme/taşma/kontrast sorunu var mı?
- app_integration (0-15): Telefon çerçevesi içinde gerçek ExamGo ekranı net, inandırıcı ve değer katıyor mu?
- engagement_cta (0-15): Kaydetme, yorum veya indirme dürtüsü güçlü mü?
- caption_hashtags (0-10): İlk cümle, satır boşlukları ve 8-12 etiket hedefe tam oturuyor mu?

ONAY EŞİĞİ: total_score >= ${BRAND_CONFIG.approvalThreshold} ve critical_blockers boşsa approved=true ver. Değilse net designer_fixes ve copywriter_fixes yaz.`;

  const textPayload = `TUR: ${round}
FORMAT: ${brief.format}
GERÇEK ÖSYM SORUSU (GROUND TRUTH):
${JSON.stringify(
  {
    id: groundTruth.question.id,
    exam: groundTruth.question.exam,
    questionText: groundTruth.question.questionText,
    options: groundTruth.question.options,
    correctAnswer: groundTruth.question.correctAnswer
  },
  null,
  2
)}

GERÇEK KELİME (GROUND TRUTH):
${JSON.stringify(groundTruth.wordInfo, null, 2)}

OTOMATİK TEKNİK KONTROL:
${JSON.stringify(det, null, 2)}

TASARIMCI SLAYT/SAHNE METİNLERİ:
${JSON.stringify(brief.format === 'reel' ? brief.reel_plan?.scenes : brief.slides, null, 2)}

METİN & ETİKET YAZARI ÇIKTISI:
${JSON.stringify(
  {
    hook_line: copy.hook_line,
    full_caption: copy.full_caption,
    first_comment: copy.first_comment,
    hashtags: copy._allHashtags
  },
  null,
  2
)}

Ekli ${visualAssets.length} adet render edilmiş görseli incele ve kararını ver.`;

  const inputBlocks = [
    { type: 'text', text: textPayload },
    ...visualAssets.map((v) => ({
      type: 'image',
      data: v.base64,
      mime_type: v.mimeType
    }))
  ];

  const criticModel = process.env.GEMINI_CRITIC_MODEL || process.env.GEMINI_MODEL || 'gemini-4-hydrogen';

  const res = await runStructuredAgent({
    agentName: `Ajan-4-Elestirmen-Tur-${round}`,
    model: criticModel,
    systemInstruction,
    input: inputBlocks,
    schema: CRITIC_SCHEMA,
    mockOutput: () => {
      const hasDetBlockers = det.blockers.length > 0;
      const total = hasDetBlockers ? 68 : 90;
      return {
        approved: !hasDetBlockers && total >= BRAND_CONFIG.approvalThreshold,
        total_score: total,
        scores: {
          hook_power: 18,
          academic_accuracy: 20,
          visual_readability: hasDetBlockers ? 10 : 18,
          app_integration: 14,
          engagement_cta: 12,
          caption_hashtags: 8
        },
        critical_blockers: det.blockers,
        honest_critique: hasDetBlockers
          ? `Teknik engel bulundu: ${det.blockers.join('; ')}`
          : `Görseller temiz, ExamGo ekranı net okunuyor, ${groundTruth.question.correctAnswer} cevabı doğru vurgulanmış ve etiketler nişle uyumlu. Yayına hazır.`,
        designer_fixes: det.designerFixes,
        copywriter_fixes: det.copywriterFixes
      };
    }
  });

  const verdict = res.data;
  verdict.critical_blockers = Array.from(
    new Set([...(verdict.critical_blockers || []), ...det.blockers])
  );
  verdict.designer_fixes = Array.from(
    new Set([...(verdict.designer_fixes || []), ...det.designerFixes])
  );
  verdict.copywriter_fixes = Array.from(
    new Set([...(verdict.copywriter_fixes || []), ...det.copywriterFixes])
  );

  // Enforce objective approval gate
  const score = Number(verdict.total_score || 0);
  verdict.approved =
    score >= BRAND_CONFIG.approvalThreshold && verdict.critical_blockers.length === 0;

  return { verdict, meta: res.meta };
}
