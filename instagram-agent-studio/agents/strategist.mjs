import { BRAND_CONFIG, PILLARS, THEMES } from '../config/brand.mjs';
import { runStructuredAgent } from '../lib/gemini-client.mjs';

const STRATEGIST_SCHEMA = {
  type: 'object',
  properties: {
    format: { type: 'string', enum: ['carousel', 'single', 'reel'] },
    pillar: { type: 'string' },
    theme_id: {
      type: 'string',
      enum: ['midnight_indigo', 'academic_ivory', 'emerald_sprint', 'crimson_trap']
    },
    selected_question_id: { type: 'string' },
    target_word: { type: 'string' },
    hook: { type: 'string' },
    sub_hook: { type: 'string' },
    save_trigger: { type: 'string' },
    comment_trigger: { type: 'string' },
    app_capture_plan: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          step_id: { type: 'string' },
          action: {
            type: 'string',
            enum: [
              'home_countdown',
              'search_word',
              'word_inspector',
              'question_unsolved',
              'question_solved',
              'score_converter',
              'match_rush'
            ]
          },
          param: { type: 'string' }
        },
        required: ['step_id', 'action', 'param']
      }
    },
    slides: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          slide_number: { type: 'integer' },
          role: {
            type: 'string',
            enum: ['hook', 'question', 'app_proof', 'solution', 'vocab_takeaway', 'cta', 'single_card']
          },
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
    reel_plan: {
      type: 'object',
      properties: {
        voiceover_script: { type: 'string' },
        voice_style: { type: 'string' },
        scenes: {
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
      required: ['voiceover_script', 'voice_style', 'scenes']
    }
  },
  required: [
    'format',
    'pillar',
    'theme_id',
    'selected_question_id',
    'target_word',
    'hook',
    'sub_hook',
    'save_trigger',
    'comment_trigger',
    'app_capture_plan',
    'slides',
    'reel_plan'
  ]
};

function buildMockBrief({ format, candidateQuestions, candidateWords, istanbul }) {
  const q = candidateQuestions[0];
  const wordObj = candidateWords[0];
  const nextExam = istanbul.countdowns[0] || { name: '2027 YDS/1', daysLeft: 90 };
  const themeId =
    format === 'single' ? 'academic_ivory' : format === 'reel' ? 'crimson_trap' : 'midnight_indigo';

  const capturePlan = [
    { step_id: 'app_search', action: 'search_word', param: wordObj.word },
    { step_id: 'app_word', action: 'word_inspector', param: wordObj.word },
    { step_id: 'app_q_open', action: 'question_unsolved', param: q.id },
    { step_id: 'app_q_solved', action: 'question_solved', param: `${q.id}|${q.correctAnswer}` },
    { step_id: 'app_home', action: 'home_countdown', param: 'yds' }
  ];

  const cleanStem = q.questionText.replace(/\s+/g, ' ').trim();
  const shortStem = cleanStem.length > 230 ? `${cleanStem.slice(0, 227)}...` : cleanStem;

  const carouselSlides = [
    {
      slide_number: 1,
      role: 'hook',
      badge: `${q.exam} • ${q.category}`,
      headline: `Adayların %74'ü bu ${q.category.toLowerCase()} sorusunda elendi!`,
      body: `Sınavda karşına çıkınca panik yapma. 6 slaytta hem gerçek ÖSYM sorusunu çöz hem "${wordObj.word}" kelimesini tek dokunuşla mühürle.`,
      highlight_chip: `${nextExam.name}'e ${nextExam.daysLeft} Gün Kaldı`,
      screenshot_key: 'app_home',
      footer_note: 'Kaydır, önce kendin çöz →'
    },
    {
      slide_number: 2,
      role: 'question',
      badge: `GERÇEK ÖSYM SORUSU #${q.questionNumber}`,
      headline: 'Bakalım 15 saniyede doğru şıkkı bulabilecek misin?',
      body: shortStem,
      highlight_chip: `Hedef Şık: A / B / C / D / E`,
      screenshot_key: 'app_q_open',
      footer_note: 'Cevabını aklında tut ve kaydır!'
    },
    {
      slide_number: 3,
      role: 'app_proof',
      badge: 'EXAMGO • KELİMEYE GÖRE SORU ARA',
      headline: `"${wordObj.word}" gerçek ÖSYM sorularında nasıl soruluyor?`,
      body: `ExamGo arama kutusuna "${wordObj.word}" yazdığında (${wordObj.tr}) o kelimenin geçtiği tüm çıkmış sorular saniyeler içinde listelenir.`,
      highlight_chip: `Anlamı: ${wordObj.tr}`,
      screenshot_key: 'app_search',
      footer_note: 'PDF karıştırmaya son • Çevrimdışı'
    },
    {
      slide_number: 4,
      role: 'solution',
      badge: `DOĞRU CEVAP: ${q.correctAnswer} ŞIKKI`,
      headline: `Cevap ${q.correctAnswer}) ${q.options[q.correctAnswer]}`,
      body: `Sorunun anlamsal akışı ve bağlam ipucu doğrudan ${q.correctAnswer} seçeneğine götürür. ExamGo'da şıkkı işaretlediğin an Türkçe analiz ve kritik kelimeler açılır.`,
      highlight_chip: `Doğru: ${q.correctAnswer}) ${q.options[q.correctAnswer]}`,
      screenshot_key: 'app_q_solved',
      footer_note: 'Yanlış yaptıysan Hata Eritme havuzuna ekle'
    },
    {
      slide_number: 5,
      role: 'vocab_takeaway',
      badge: 'TEK TIK SÖZLÜK & SRS KARTI',
      headline: `Günün Kritik Kelimesi: ${wordObj.word}`,
      body: `Türkçe Karşılığı: "${wordObj.tr}". Soruda bilmediğin kelimenin üstüne dokun, anlamını gör ve tek tıkla Leitner 5-Kutu tekrar havuzuna ekle.`,
      highlight_chip: `Sınav Frekansı: Yüksek`,
      screenshot_key: 'app_word',
      footer_note: 'Sınavdan önce tekrar etmek için KAYDET'
    },
    {
      slide_number: 6,
      role: 'cta',
      badge: 'EXAMGO • ÜCRETSİZ İNDİR',
      headline: '1.200+ Çıkmış Soru & 13 Tam Deneme Cebinde',
      body: 'Metroda, kütüphanede tamamen internetsiz çalış. Her gün 1 gerçek ÖSYM sorusu + kelime bazlı filtreleme ücretsiz!',
      highlight_chip: BRAND_CONFIG.shortCtaUrl,
      screenshot_key: 'app_home',
      footer_note: 'Biyografideki linkten hemen indir'
    }
  ];

  const singleSlides = [
    {
      slide_number: 1,
      role: 'single_card',
      badge: `${q.exam} • GÜNÜN SORUSU`,
      headline: `Bu YDS Sorusunu İlk Bakışta Çözebilir misin?`,
      body: `${shortStem}\n\nKritik Kelime İpucu: "${wordObj.word}" = ${wordObj.tr}`,
      highlight_chip: `Cevabını Yorumda Paylaş 👇`,
      screenshot_key: 'app_q_open',
      footer_note: `Ücretsiz Çözüm & 1.200+ Soru → ${BRAND_CONFIG.shortCtaUrl}`
    }
  ];

  const reelPlan = {
    voiceover_script:
      `YDS ve YÖKDİL adaylarının yüzde yetmiş dördünün takıldığı gerçek soruya on beş saniyede bakalım. ` +
      `Cümledeki ana ipucu ve kritik kelime olan ${wordObj.word}, yani ${wordObj.tr} anlamı bizi doğrudan cevaba götürüyor. ` +
      `ExamGo uygulamasında arama kutusuna tek kelime yazıp tüm çıkmış soruları anında görebilir, doğru şık olan ${q.correctAnswer} seçeneğinin çözümünü inceleyebilirsin. ` +
      `Ücretsiz indirmek için biyografideki linke tıkla!`,
    voice_style: 'Energetic, crisp, confident Turkish educational mentor',
    scenes: [
      {
        scene_number: 1,
        duration_sec: 3.5,
        badge: `${q.exam}`,
        on_screen_text: 'Adayların %74\'ü Bu Soruda Takıldı!',
        sub_caption: 'Sen 10 saniyede çözebilir misin?',
        screenshot_key: 'app_home'
      },
      {
        scene_number: 2,
        duration_sec: 4.5,
        badge: `SORU #${q.questionNumber}`,
        on_screen_text: shortStem.slice(0, 145),
        sub_caption: 'Doğru şıkkı aklında tut!',
        screenshot_key: 'app_q_open'
      },
      {
        scene_number: 3,
        duration_sec: 4.0,
        badge: 'KELİMEYE GÖRE ARA',
        on_screen_text: `"${wordObj.word}" → ${wordObj.tr}`,
        sub_caption: 'ExamGo kelimeyi tüm çıkmış sorularda bulur',
        screenshot_key: 'app_search'
      },
      {
        scene_number: 4,
        duration_sec: 4.0,
        badge: 'ÇÖZÜM AÇIKLANDI',
        on_screen_text: `Doğru Cevap: ${q.correctAnswer}) ${q.options[q.correctAnswer]}`,
        sub_caption: 'Tek dokunuşla Türkçe anlam & analiz',
        screenshot_key: 'app_q_solved'
      },
      {
        scene_number: 5,
        duration_sec: 3.5,
        badge: 'ÜCRETSİZ İNDİR',
        on_screen_text: 'ExamGo ile Günde 10 Soru Çöz',
        sub_caption: `Link Biyografide • ${BRAND_CONFIG.shortCtaUrl}`,
        screenshot_key: 'app_word'
      }
    ]
  };

  return {
    format,
    pillar: format === 'reel' ? 'word_in_context' : 'osym_trap_quiz',
    theme_id: themeId,
    selected_question_id: q.id,
    target_word: wordObj.word,
    hook: carouselSlides[0].headline,
    sub_hook: carouselSlides[0].body,
    save_trigger: 'Sınavdan önce tekrar etmek için gönderiyi KAYDET',
    comment_trigger: 'Doğru şıkkı bildiysen yorumlara yaz, takıldığın kelimeyi sor!',
    app_capture_plan: capturePlan,
    slides: format === 'single' ? singleSlides : carouselSlides,
    reel_plan: reelPlan
  };
}

/**
 * Agent 1: Content Strategist
 * Plans format, theme, verified ÖSYM question + ExamGo word, and exact app capture steps.
 */
export async function runStrategistAgent({
  format,
  candidateQuestions,
  candidateWords,
  history,
  istanbul,
  topicHint = ''
}) {
  const recentTopics = (history.posts || [])
    .slice(-7)
    .map((p) => `${p.date}: ${p.format} / ${p.questionId} / ${p.targetWord}`)
    .join('\n');

  const compactQuestions = candidateQuestions.map((q) => ({
    id: q.id,
    exam: q.exam,
    year: q.year,
    questionNumber: q.questionNumber,
    category: q.category,
    questionText: q.questionText,
    options: q.options,
    correctAnswer: q.correctAnswer
  }));

  const systemInstruction = `Sen Türkiye'nin en yüksek dönüşüm sağlayan YDS / YÖKDİL / YDT eğitim içeriği stratejistisin.
Görevin: ExamGo (${BRAND_CONFIG.handle}) Instagram hesabı için günlük tek bir viral ve yüksek kaydetme alan içerik planlamak.

KESİN KURALLAR:
1. SADECE verilen candidateQuestions içinden BİR soru ID'si (selected_question_id) ve candidateWords içinden BİR kelime (target_word) seç. Asla uydurma ID veya soru yazma!
2. Çıktı formatı mutlaka "${format}" olmalı.
3. Tema seçimi: midnight_indigo, academic_ivory, emerald_sprint veya crimson_trap.
4. Tüm metinler doğal, keskin, genç ve motive edici Türkçe olmalı. Klişe "Merhaba arkadaşlar" girişi YASAK. İlk cümle güçlü bir kanca (hook) olmalı.
5. Eğer format "carousel" ise: slides dizisi TAM 6 slayt olmalı (1: hook, 2: question, 3: app_proof, 4: solution, 5: vocab_takeaway, 6: cta). Her slayt kısa, okunaklı, Instagram 4:5 ekrana sığacak uzunlukta olmalı (headline <= 75 karakter, body <= 210 karakter).
6. Eğer format "single" ise: slides dizisi TAM 1 kart (role: "single_card") olmalı. Sorunun özünü, kritik ipucunu ve cevabı yoruma çağıran merak uyandırıcı yapıyı içermeli (cevabı doğrudan ele verme!).
7. Eğer format "reel" ise: reel_plan.scenes TAM 5 sahne (toplam 17–21 saniye) ve akıcı 16–20 saniyelik Türkçe voiceover_script içermeli.
8. app_capture_plan içinde en az 4 adım olsun ve slide/scene screenshot_key alanları mutlaka app_capture_plan içindeki step_id değerleriyle birebir eşleşsin.
9. "solution" slaytında doğru şık ve şık metni seçilen sorunun gerçeğiyle %100 aynı olmalı.`;

  const prompt = `BUGÜN: ${istanbul.trDateLabel} (${istanbul.dateStr})
YAKLAŞAN SINAVLAR: ${istanbul.countdowns.map((c) => `${c.name}: ${c.daysLeft} gün`).join(' | ')}
İSTENEN FORMAT: ${format}
EK KONU İPUCU: ${topicHint || 'Yok (en yüksek etkileşim potansiyelli konuyu seç)'}

SON PAYLAŞIMLAR (TEKRAR ETME):
${recentTopics || 'Henüz paylaşım yok'}

İÇERİK SÜTUNLARI:
${JSON.stringify(PILLARS, null, 2)}

ADAY ÖSYM SORULARI:
${JSON.stringify(compactQuestions, null, 2)}

ADAY AKADEMİK KELİMELER:
${JSON.stringify(candidateWords, null, 2)}`;

  const res = await runStructuredAgent({
    agentName: 'Ajan-1-Stratejist',
    systemInstruction,
    input: prompt,
    schema: STRATEGIST_SCHEMA,
    mockOutput: () => buildMockBrief({ format, candidateQuestions, candidateWords, istanbul })
  });

  // Grounding verification: guarantee exact question and word exist in our authentic bank
  const data = res.data;
  data.format = format;
  if (!THEMES[data.theme_id]) data.theme_id = 'midnight_indigo';

  const matchedQuestion =
    candidateQuestions.find((q) => q.id === data.selected_question_id) || candidateQuestions[0];
  const matchedWord =
    candidateWords.find((w) => w.word.toLowerCase() === String(data.target_word || '').toLowerCase()) ||
    candidateWords[0];

  data.selected_question_id = matchedQuestion.id;
  data.target_word = matchedWord.word;

  // Ensure capture plan always contains required keys referenced by slides/scenes
  const validStepIds = new Set((data.app_capture_plan || []).map((s) => s.step_id));
  const ensureStep = (stepId, action, param) => {
    if (!validStepIds.has(stepId)) {
      data.app_capture_plan.push({ step_id: stepId, action, param });
      validStepIds.add(stepId);
    }
  };
  ensureStep('app_search', 'search_word', matchedWord.word);
  ensureStep('app_word', 'word_inspector', matchedWord.word);
  ensureStep('app_q_open', 'question_unsolved', matchedQuestion.id);
  ensureStep('app_q_solved', 'question_solved', `${matchedQuestion.id}|${matchedQuestion.correctAnswer}`);
  ensureStep('app_home', 'home_countdown', 'yds');

  // Fix any screenshot_key mismatch
  const fallbackKey = data.app_capture_plan[0].step_id;
  for (const s of data.slides || []) {
    if (!validStepIds.has(s.screenshot_key)) s.screenshot_key = fallbackKey;
  }
  for (const sc of data.reel_plan?.scenes || []) {
    if (!validStepIds.has(sc.screenshot_key)) sc.screenshot_key = fallbackKey;
  }

  return {
    brief: data,
    groundTruth: {
      question: matchedQuestion,
      wordInfo: matchedWord
    },
    meta: res.meta
  };
}
