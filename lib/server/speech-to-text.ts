import "server-only";

import type { VoiceLanguage } from "@/features/services/cut-voice";

// Распознавание речи на сервере — для диктовки кроя. Русский браузер
// распознаёт сам; сервер нужен для кыргызского и для браузеров, где
// встроенной диктовки нет (Firefox, окно Telegram или Instagram).
//
// ELEVENLABS_API_KEY — Scribe, понимает и кыргызский, и русский.
// OPENAI_API_KEY (уже стоит для фото накладных) — только русский:
// кыргызского в списке языков OpenAI нет.

export class SpeechToTextError extends Error {}

function elevenLabsKey() {
  return process.env.ELEVENLABS_API_KEY?.trim() || "";
}

function openAiKey() {
  return process.env.OPENAI_API_KEY?.trim() || "";
}

/** На каких языках сервер умеет распознавать речь. */
export function serverSpeechLanguages(): VoiceLanguage[] {
  if (elevenLabsKey()) return ["ru", "ky"];
  if (openAiKey()) return ["ru"];
  return [];
}

// Слова, которые диктуют в крое: подсказка распознавалке (OpenAI).
const PROMPT =
  "Размеры деталей мебели в миллиметрах: 600 на 400, 2 штуки, кромка кругом, без кромки, по длине.";

async function readText(response: Response, provider: string) {
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error(`[speech:${provider}]`, response.status, body.slice(0, 300));
    throw new SpeechToTextError("Не получилось распознать речь.");
  }
  const data = (await response.json().catch(() => null)) as {
    text?: unknown;
  } | null;
  return typeof data?.text === "string" ? data.text.trim() : "";
}

export async function transcribeSpeech(
  audio: File,
  language: VoiceLanguage,
): Promise<string> {
  const signal = AbortSignal.timeout(30_000);
  const eleven = elevenLabsKey();

  if (eleven) {
    const form = new FormData();
    form.set(
      "model_id",
      process.env.ELEVENLABS_STT_MODEL?.trim() || "scribe_v2",
    );
    form.set("language_code", language === "ky" ? "kir" : "rus");
    form.set("tag_audio_events", "false");
    form.set("timestamps_granularity", "none");
    form.set("file", audio, audio.name || "speech.webm");

    return readText(
      await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
        method: "POST",
        headers: { "xi-api-key": eleven },
        body: form,
        signal,
      }),
      "elevenlabs",
    );
  }

  const openAi = openAiKey();
  if (openAi && language === "ru") {
    const form = new FormData();
    form.set(
      "model",
      process.env.SPEECH_OPENAI_MODEL?.trim() || "gpt-4o-mini-transcribe",
    );
    form.set("language", "ru");
    form.set("prompt", PROMPT);
    form.set("file", audio, audio.name || "speech.webm");

    return readText(
      await fetch("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${openAi}` },
        body: form,
        signal,
      }),
      "openai",
    );
  }

  throw new SpeechToTextError("Этот язык пока не подключён.");
}
