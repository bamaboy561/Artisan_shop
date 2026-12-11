import type { VoiceLanguage } from "@/features/services/cut-voice";
import { takeRateLimit } from "@/lib/server/request-rate-limit";
import {
  SpeechToTextError,
  serverSpeechLanguages,
  transcribeSpeech,
} from "@/lib/server/speech-to-text";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Одна фраза диктовки — несколько секунд, до ~300 КБ. Запись никуда не
// сохраняется: распознали и отдали текст.
const MAX_AUDIO_BYTES = 1_500_000;

export type SpeechResponse =
  | { ok: true; text: string }
  | { ok: false; error: string };

function fail(error: string, status: number) {
  return Response.json({ ok: false, error } satisfies SpeechResponse, {
    status,
  });
}

/** Какие языки распознаёт сервер: страница решает, чем слушать. */
export async function GET() {
  return Response.json(
    { languages: serverSpeechLanguages() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  let form: FormData;

  try {
    form = await request.formData();
  } catch {
    return fail("Не получилось принять запись.", 400);
  }

  const file = form.get("file");
  const language = form.get("language");

  if (language !== "ru" && language !== "ky") {
    return fail("Не указан язык.", 400);
  }
  if (!serverSpeechLanguages().includes(language as VoiceLanguage)) {
    return fail("Этот язык пока не подключён.", 501);
  }
  if (!(file instanceof File) || file.size === 0) {
    return fail("Запись пустая.", 400);
  }
  if (file.size > MAX_AUDIO_BYTES) {
    return fail("Фраза слишком длинная. Диктуйте по одной детали.", 413);
  }
  if (!/^(audio|video)\/(webm|mp4|ogg|mpeg|wav|x-m4a|aac)/.test(file.type)) {
    return fail("Не получилось принять запись.", 415);
  }
  if (!(await takeRateLimit("speech"))) {
    return fail(
      "Слишком много фраз за час. Введите детали вручную или попробуйте позже.",
      429,
    );
  }

  try {
    const text = await transcribeSpeech(file, language);
    return Response.json({ ok: true, text } satisfies SpeechResponse);
  } catch (error) {
    return fail(
      error instanceof SpeechToTextError
        ? error.message
        : "Не получилось распознать речь. Повторите фразу.",
      502,
    );
  }
}
