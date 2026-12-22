import { GoogleGenAI } from '@google/genai';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

let _v1Client = null;
let _v1BetaClient = null;

function requireApiKey() {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new Error('GEMINI_API_KEY is missing. Set it in .env or GitHub Secrets (or pass --mock-ai).');
  }
  return key;
}

export function getGeminiClient() {
  if (!_v1Client) {
    _v1Client = new GoogleGenAI({ apiKey: requireApiKey() });
  }
  return _v1Client;
}

export function getGeminiBetaClient() {
  if (!_v1BetaClient) {
    _v1BetaClient = new GoogleGenAI({
      apiKey: requireApiKey(),
      httpOptions: { apiVersion: 'v1beta', timeout: 180_000 }
    });
  }
  return _v1BetaClient;
}

export function isMockAiEnabled() {
  return process.env.MOCK_AI === 'true' || process.env.MOCK_AI === '1';
}

function stripJsonFences(raw) {
  let txt = String(raw || '').trim();
  if (txt.startsWith('```')) {
    txt = txt.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return txt;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildModelChain(primaryModel) {
  const rawFallbacks = (process.env.GEMINI_FALLBACK_MODELS || 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-4-hydrogen')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  return Array.from(new Set([primaryModel, ...rawFallbacks]));
}

function isRetryableError(msg) {
  return /503|429|500|502|504|high demand|overloaded|unavailable|rate limit|timeout|ECONNRESET|fetch failed/i.test(
    String(msg || '')
  );
}

/**
 * Calls the Gemini Interactions API with strict JSON schema structured output
 * and automatic model fallback on transient capacity spikes (503/429).
 */
export async function runStructuredAgent({
  agentName,
  model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  systemInstruction,
  input,
  schema,
  mockOutput,
  retries = 2
}) {
  const startedAt = Date.now();

  if (isMockAiEnabled()) {
    const data = typeof mockOutput === 'function' ? await mockOutput() : mockOutput;
    return {
      data,
      meta: {
        agentName,
        model: 'mock-ai',
        durationMs: Date.now() - startedAt,
        totalTokens: 0,
        mocked: true
      }
    };
  }

  const client = getGeminiClient();
  const modelChain = buildModelChain(model);
  let lastError = null;

  for (let mIdx = 0; mIdx < modelChain.length; mIdx++) {
    const currentModel = modelChain[mIdx];
    const attemptsForModel = mIdx === 0 ? retries : 2;

    for (let attempt = 1; attempt <= attemptsForModel; attempt++) {
      try {
        const interaction = await client.interactions.create({
          model: currentModel,
          system_instruction: systemInstruction,
          input,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema
          }
        });

        const rawText = interaction.output_text;
        if (!rawText) {
          throw new Error(`${agentName}: Gemini returned empty output_text (status=${interaction.status})`);
        }

        const parsed = JSON.parse(stripJsonFences(rawText));
        if (mIdx > 0) {
          console.log(`[${agentName}] Fallback succeeded using ${currentModel}.`);
        }
        return {
          data: parsed,
          meta: {
            agentName,
            model: currentModel,
            interactionId: interaction.id,
            durationMs: Date.now() - startedAt,
            totalTokens: interaction.usage?.total_tokens ?? null,
            mocked: false
          }
        };
      } catch (err) {
        lastError = err;
        const msg = String(err?.message || err);
        console.warn(`[${agentName}] Model=${currentModel} Attempt ${attempt}/${attemptsForModel} failed: ${msg}`);
        if (!isRetryableError(msg)) {
          break;
        }
        if (attempt < attemptsForModel) {
          await sleep(2500 * attempt);
        }
      }
    }
    if (mIdx < modelChain.length - 1) {
      console.warn(`[${agentName}] Switching fallback model -> ${modelChain[mIdx + 1]}`);
    }
  }

  throw new Error(`${agentName} failed across models [${modelChain.join(', ')}]: ${lastError?.message || lastError}`);
}

/**
 * Generates Turkish voiceover WAV via gemini-3.8-flash-tts (v1beta),
 * with a clean ffmpeg silent/ambient fallback when MOCK_AI=true or TTS is unavailable.
 */
export async function generateTurkishVoiceover({
  text,
  style = 'Energetic, clear, friendly Turkish exam coach pacing',
  voice = process.env.GEMINI_TTS_VOICE || 'Kore',
  outputPath,
  mockMode = isMockAiEnabled(),
  fallbackDurationSec = 18
}) {
  if (!mockMode && process.env.GEMINI_API_KEY?.trim()) {
    try {
      const client = getGeminiBetaClient();
      const ttsModel = process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts';
      const interaction = await client.interactions.create({
        model: ttsModel,
        input: [
          {
            type: 'user_input',
            content: [
              {
                type: 'text',
                text: String(text || '').trim(),
                annotations: [
                  {
                    type: 'speech_metadata',
                    style
                  }
                ]
              }
            ]
          }
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ voice }]
        }
      });

      if (interaction.output_audio?.data) {
        await fs.writeFile(outputPath, Buffer.from(interaction.output_audio.data, 'base64'));
        return { usedTts: true, model: ttsModel, voice, path: outputPath };
      }
      console.warn('[TTS] Empty output_audio.data; falling back to silent audio track.');
    } catch (err) {
      console.warn(`[TTS] Voiceover generation failed (${err?.message || err}); falling back to silent audio track.`);
    }
  }

  // Fallback: generate a valid 44.1kHz stereo silent WAV so MP4 always carries a valid AAC track
  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'lavfi',
    '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-t', String(fallbackDurationSec),
    '-c:a', 'pcm_s16le',
    outputPath
  ]);

  return { usedTts: false, model: 'ffmpeg-anullsrc', voice: 'none', path: outputPath };
}
