import { BRAND_CONFIG } from '../config/brand.mjs';
import { runStructuredAgent } from '../lib/gemini-client.mjs';

const COPYWRITER_SCHEMA = {
  type: 'object',
  properties: {
    hook_line: { type: 'string' },
    caption_body: { type: 'string' },
    cta_line: { type: 'string' },
    hashtags: {
      type: 'object',
      properties: {
        niche: { type: 'array', items: { type: 'string' } },
        topic: { type: 'array', items: { type: 'string' } },
        broad: { type: 'array', items: { type: 'string' } }
      },
      required: ['niche', 'topic', 'broad']
    },
    full_caption: { type: 'string' },
    first_comment: { type: 'string' },
    alt_text: { type: 'string' },
    strategy_note: { type: 'string' }
  },
  required: [
    'hook_line',
    'caption_body',
    'cta_line',
    'hashtags',
    'full_caption',
    'first_comment',
    'alt_text',
    'strategy_note'
  ]
};

function sanitizeHashtag(tag) {
  const clean = String(tag || '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/^#+/, '');
  return clean ? `#${clean}` : null;
}

function buildMockCopy({ brief, groundTruth, istanbul }) {
  const q = groundTruth.question;
  const w = groundTruth.wordInfo;
  const nextExam = istanbul.countdowns[0];
  const countdownNote = nextExam ? `${nextExam.name} sınavına ${nextExam.daysLeft} gün kaldı!` : '2027 sınav maratonu başladı!';

  const hookLine = `${brief.hook} (${q.exam})`;
  const captionBody =
    `Gerçek ÖSYM sorusunda geçen "${w.word}" (${w.tr}) kelimesini tek dokunuşla çözmeyi öğren.\n\n` +
    `📌 Nasıl çözülür?\n` +
    `1) ExamGo arama kutusuna "${w.word}" yaz.\n` +
    `2) Bu kelimenin geçtiği tüm gerçek çıkmış soruları saniyeler içinde gör.\n` +
    `3) Şıkkı işaretle, Türkçe analiz ve kritik kelimeleri anında öğren.\n\n` +
    `⏳ ${countdownNote} Her gün 1 gerçek soru + 10 dakikalık sprint ile netlerini yükselt.`;

  const ctaLine =
    brief.format === 'single'
      ? `Sence doğru cevap hangisi? Yorumda şıkkını yaz! 👇\n📲 Ücretsiz indir: ${BRAND_CONFIG.shortCtaUrl} (Biyografide)`
      : `Sınavdan önce tekrar etmek için KAYDET 🔖 Arkadaşına gönder!\n📲 Ücretsiz indir: ${BRAND_CONFIG.shortCtaUrl} (Biyografide)`;

  const hashtags = {
    niche: ['#ydshazırlık', '#yökdilhazırlık', '#ydt2027', '#ydsçalışma'],
    topic: ['#ydskelime', `#${w.word.toLowerCase().replace(/[^a-z0-9]/g, '')}`, '#çıkmışsorular', '#ingilizcesınav'],
    broad: ['#yds', '#yökdil', '#ösym', '#examgo']
  };

  const allTags = [...hashtags.niche, ...hashtags.topic, ...hashtags.broad].slice(0, 12);
  const fullCaption = `${hookLine}\n\n${captionBody}\n\n${ctaLine}\n\n${allTags.join(' ')}`;

  return {
    hook_line: hookLine,
    caption_body: captionBody,
    cta_line: ctaLine,
    hashtags,
    full_caption: fullCaption,
    first_comment: `Doğru cevabı ve tüm çıkmış soruları internetsiz çözmek için ExamGo ücretsiz: ${BRAND_CONFIG.ctaUrl} 🚀`,
    alt_text: `${q.exam} ${q.category} sorusu ve ${w.word} kelimesinin ExamGo uygulamasındaki Türkçe analizi.`,
    strategy_note: 'İlk 125 karakterde merak uyandıran kanca + kaydetme odaklı 3 adımlı değer + 12 hedef odaklı etiket.'
  };
}

/**
 * Agent 5: Instagram Copywriter, Hashtag & Growth Specialist
 */
export async function runCopywriterAgent({
  brief,
  groundTruth,
  istanbul,
  criticFeedback = null
}) {
  const isRevision = Boolean(criticFeedback && (criticFeedback.copywriter_fixes || []).length > 0);

  const systemInstruction = `Sen Türkiye YDS / YÖKDİL / YDT nişinde çalışan Instagram büyüme ve metin yazarısın.
Görevin: Gönderinin keşfete düşmesini, kaydedilmesini ve ExamGo indirme linkine tıklanmasını sağlayan açıklamayı, ilk yorumu ve etiket setini üretmek.

KESİN KURALLAR:
1. hook_line EN FAZLA 125 karakter olmalı (Instagram'da "...devamını gör" kesilmesinden önce dikkat çekmeli).
2. Eğer format "single" ise caption içinde DOĞRU ŞIKKI SÖYLEME; kullanıcıyı yoruma tahmin yazmaya davet et.
3. Eğer format "carousel" veya "reel" ise "KAYDET" ve "Arkadaşına gönder" tetikleyicisi koy ve biyografideki ${BRAND_CONFIG.shortCtaUrl} linkine yönlendir.
4. Hashtag sayısı toplam 8–12 arası olmalı (niche + topic + broad dengeli). Spam veya ilgisiz etiket YASAK.
5. full_caption 2100 karakteri kesinlikle aşmamalı; okunaklı satır boşlukları içermeli.
6. first_comment gönderi yayınlandıktan hemen sonra sabitlenecek ilk yorumdur; merak/sohbet başlatıcı ve uygulama linkini (${BRAND_CONFIG.ctaUrl}) içermeli.`;

  const prompt = `BUGÜN: ${istanbul.trDateLabel}
FORMAT: ${brief.format}
KULLANILAN ÖSYM SORUSU: ${groundTruth.question.exam} #${groundTruth.question.questionNumber} (${groundTruth.question.category}) — Doğru Cevap: ${groundTruth.question.correctAnswer}) ${groundTruth.question.options[groundTruth.question.correctAnswer]}
HEDEF KELİME: ${groundTruth.wordInfo.word} (${groundTruth.wordInfo.tr})
YAKLAŞAN SINAVLAR: ${istanbul.countdowns.map((c) => `${c.name}: ${c.daysLeft} gün`).join(' | ')}

STRATEJİST ÖZETİ:
${JSON.stringify({ hook: brief.hook, sub_hook: brief.sub_hook, save_trigger: brief.save_trigger, comment_trigger: brief.comment_trigger }, null, 2)}

${isRevision ? `ELEŞTİRMEN REVİZYON İSTEKLERİ:\n${JSON.stringify(criticFeedback.copywriter_fixes, null, 2)}` : ''}`;

  const res = await runStructuredAgent({
    agentName: isRevision ? 'Ajan-5-Metin-Revizyon' : 'Ajan-5-Metin-Etiket',
    systemInstruction,
    input: prompt,
    schema: COPYWRITER_SCHEMA,
    mockOutput: () => buildMockCopy({ brief, groundTruth, istanbul })
  });

  const copy = res.data;
  // Normalize hashtags and enforce 8-12 bounds
  const normalized = [
    ...(copy.hashtags?.niche || []),
    ...(copy.hashtags?.topic || []),
    ...(copy.hashtags?.broad || [])
  ]
    .map(sanitizeHashtag)
    .filter(Boolean);

  const uniqueTags = Array.from(new Set(normalized)).slice(0, 12);
  if (uniqueTags.length < 8) {
    for (const fallback of ['#yds', '#yökdil', '#ydt', '#ösym', '#ydskelime', '#sınavhazırlık', '#ingilizce', '#examgo']) {
      if (!uniqueTags.includes(fallback) && uniqueTags.length < 10) uniqueTags.push(fallback);
    }
  }

  if (!copy.full_caption.includes('#')) {
    copy.full_caption = `${copy.full_caption.trim()}\n\n${uniqueTags.join(' ')}`;
  }
  if (copy.full_caption.length > 2100) {
    copy.full_caption = copy.full_caption.slice(0, 2095).trim();
  }
  copy._allHashtags = uniqueTags;

  return { copy, meta: res.meta };
}
