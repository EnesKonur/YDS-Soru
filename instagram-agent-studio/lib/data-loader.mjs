import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { UPCOMING_EXAMS, WEEKLY_FORMAT_ROTATION } from '../config/brand.mjs';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const STUDIO_ROOT = path.resolve(__dirname, '..');
export const REPO_ROOT = path.resolve(STUDIO_ROOT, '..');
export const HISTORY_FILE = path.join(STUDIO_ROOT, 'state', 'published_history.json');

let _cachedData = null;

/**
 * Loads ExamGo's real data files read-only without mutating the app workspace.
 */
export async function loadExamGoData() {
  if (_cachedData) return _cachedData;

  const { INITIAL_YDS_QUESTIONS, QuestionRepository } = require(path.join(REPO_ROOT, 'questions.js'));
  const { PRACTICE_YDS_QUESTIONS } = require(path.join(REPO_ROOT, 'practice_questions.js'));
  globalThis.PRACTICE_YDS_QUESTIONS = PRACTICE_YDS_QUESTIONS;
  const repo = new QuestionRepository();
  const userFacingQuestions = repo.getAllUserFacingQuestions();
  const { EXAM_PROFILES } = require(path.join(REPO_ROOT, 'exam-profiles.js'));
  const { BUILTIN_DICTIONARY } = require(path.join(REPO_ROOT, 'dictionary.js'));

  // vocab-data.js uses top-level `const VOCAB_LIST = [...]` without module.exports
  const vocabRaw = await fs.readFile(path.join(REPO_ROOT, 'vocab-data.js'), 'utf8');
  const sandbox = { result: [] };
  vm.runInNewContext(`${vocabRaw}\nresult = VOCAB_LIST;`, sandbox);
  const VOCAB_LIST = Array.isArray(sandbox.result) ? sandbox.result : [];

  let marketingKit = '';
  try {
    marketingKit = await fs.readFile(path.join(REPO_ROOT, 'MARKETING_LAUNCH_KIT_2027.md'), 'utf8');
  } catch {
    marketingKit = '';
  }

  _cachedData = {
    questions: userFacingQuestions.length > 0 ? userFacingQuestions : INITIAL_YDS_QUESTIONS,
    vocabList: VOCAB_LIST,
    examProfiles: EXAM_PROFILES,
    dictionary: BUILTIN_DICTIONARY,
    marketingKit
  };
  return _cachedData;
}

export async function loadHistory() {
  try {
    const raw = await fs.readFile(HISTORY_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      posts: Array.isArray(parsed.posts) ? parsed.posts : [],
      usedQuestionIds: Array.isArray(parsed.usedQuestionIds) ? parsed.usedQuestionIds : [],
      usedWords: Array.isArray(parsed.usedWords) ? parsed.usedWords : [],
      lastUpdated: parsed.lastUpdated || null
    };
  } catch {
    return { posts: [], usedQuestionIds: [], usedWords: [], lastUpdated: null };
  }
}

export async function saveHistory(history) {
  await fs.mkdir(path.dirname(HISTORY_FILE), { recursive: true });
  await fs.writeFile(HISTORY_FILE, JSON.stringify(history, null, 2) + '\n', 'utf8');
}

export function recordPostInHistory(history, entry) {
  const next = {
    posts: [...(history.posts || []), entry].slice(-365),
    usedQuestionIds: Array.from(new Set([...(history.usedQuestionIds || []), entry.questionId].filter(Boolean))),
    usedWords: Array.from(new Set([...(history.usedWords || []), entry.targetWord?.toLowerCase()].filter(Boolean))),
    lastUpdated: new Date().toISOString()
  };
  return next;
}

/**
 * Returns YYYY-MM-DD and weekday index (0=Sun..6=Sat) in Europe/Istanbul timezone.
 */
export function getIstanbulContext(now = new Date()) {
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const dateStr = dateFmt.format(now);

  const weekdayName = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Istanbul',
    weekday: 'short'
  }).format(now);
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const weekdayIndex = weekdayMap[weekdayName] ?? 1;

  const trDateLabel = new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'long'
  }).format(now);

  const todayMs = Date.parse(`${dateStr}T00:00:00Z`);
  const countdowns = UPCOMING_EXAMS.map((ex) => {
    const targetMs = Date.parse(`${ex.date}T00:00:00Z`);
    const daysLeft = Math.ceil((targetMs - todayMs) / 86_400_000);
    return { ...ex, daysLeft };
  }).filter((ex) => ex.daysLeft >= 0);

  return {
    dateStr,
    weekdayIndex,
    trDateLabel,
    scheduledFormat: WEEKLY_FORMAT_ROTATION[weekdayIndex] || 'carousel',
    countdowns
  };
}

/**
 * Selects fresh, high-engagement short ÖSYM questions and verified ExamGo words
 * so Strategist picks 100% authentic, visually clean content.
 */
export function buildCandidatePool(examGoData, history, topicHint = '') {
  const usedQ = new Set(history.usedQuestionIds || []);
  const usedW = new Set((history.usedWords || []).map((w) => String(w).toLowerCase()));
  const hint = String(topicHint || '').trim().toLowerCase();

  const priorityCats = new Set(['Kelime Bilgisi', 'Dilbilgisi', 'Cümle Tamamlama', 'Ceviri']);

  let shortQuestions = examGoData.questions.filter((q) => {
    const noPassage = !q.passage || !q.passage.trim();
    const lenOk = q.questionText && q.questionText.length >= 45 && q.questionText.length <= 340;
    const optsOk = q.options && Object.keys(q.options).length === 5;
    return noPassage && lenOk && optsOk && !usedQ.has(q.id);
  });

  if (shortQuestions.length < 8) {
    // Allow wrap-around if all short questions were consumed
    shortQuestions = examGoData.questions.filter(
      (q) => (!q.passage || !q.passage.trim()) && q.questionText && q.questionText.length <= 360
    );
  }

  // Deterministic rotation mixed with priority categories & optional topicHint
  const sortedQuestions = [...shortQuestions].sort((a, b) => {
    const aHint = hint && `${a.questionText} ${Object.values(a.options).join(' ')} ${a.category}`.toLowerCase().includes(hint) ? 1 : 0;
    const bHint = hint && `${b.questionText} ${Object.values(b.options).join(' ')} ${b.category}`.toLowerCase().includes(hint) ? 1 : 0;
    if (aHint !== bHint) return bHint - aHint;

    const aPrio = priorityCats.has(a.category) ? 1 : 0;
    const bPrio = priorityCats.has(b.category) ? 1 : 0;
    if (aPrio !== bPrio) return bPrio - aPrio;

    return (b.year || 0) - (a.year || 0);
  });

  // Deterministic pseudo-random offset by day of year so consecutive dry-runs can still diversify
  const dayOffset = ((history.posts?.length || 0) * 3) % Math.max(1, Math.min(sortedQuestions.length, 40));
  const candidateQuestions = [
    ...sortedQuestions.slice(dayOffset, dayOffset + 8),
    ...sortedQuestions.slice(0, 4)
  ].slice(0, 10);

  // Build verified words that exist in dictionary AND appear in >=2 real questions
  const dict = examGoData.dictionary || {};
  const verifiedWords = [];
  for (const entry of examGoData.vocabList) {
    const w = String(entry.word || '').trim().toLowerCase();
    if (!w || w.length < 4 || usedW.has(w)) continue;
    const dictEntry = dict[w];
    if (!dictEntry || !dictEntry.tr) continue;

    const re = new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
    let matchCount = 0;
    for (const q of examGoData.questions) {
      const hay = `${q.passage || ''} ${q.questionText || ''} ${Object.values(q.options || {}).join(' ')}`;
      if (re.test(hay)) matchCount++;
      if (matchCount >= 3) break;
    }
    if (matchCount >= 2) {
      verifiedWords.push({
        word: w,
        tr: dictEntry.tr,
        type: dictEntry.type || '',
        sample: dictEntry.sample || '',
        freq: entry.freq || 100,
        questionMatchCount: matchCount
      });
    }
    if (verifiedWords.length >= 40) break;
  }

  // Prefer words matching hint or linked to candidateQuestions
  const candidateWords = [...verifiedWords]
    .sort((a, b) => {
      const aHint = hint && (a.word.includes(hint) || a.tr.toLowerCase().includes(hint)) ? 1 : 0;
      const bHint = hint && (b.word.includes(hint) || b.tr.toLowerCase().includes(hint)) ? 1 : 0;
      if (aHint !== bHint) return bHint - aHint;
      return (b.freq || 0) - (a.freq || 0);
    })
    .slice(0, 14);

  return {
    candidateQuestions,
    candidateWords
  };
}
