"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Check, Mic, Square, Trash2, TriangleAlert } from "lucide-react";

import { cn } from "@/lib/utils";
import type { ImportedEdgeSide } from "./cut-list-import";
import {
  VOICE_EXAMPLES,
  parseVoicePhrase,
  type VoiceDetail,
  type VoiceLanguage,
} from "./cut-voice";
import { sanitizeNumberInput } from "./cut-table-input";

// Диктовка кроя. Человек говорит «шестьсот на четыреста, две штуки,
// кромка кругом» — деталь появляется в списке «Услышали». Там её видно и
// можно поправить, и только потом она уходит в таблицу деталей.

type PendingDetail = {
  id: string;
  title: string;
  autoTitle: boolean;
  length: string;
  width: string;
  quantity: string;
  edgedSides: ImportedEdgeSide[];
  heard: string;
  warnings: string[];
};

type CutVoicePanelProps = {
  edgingAvailable: boolean;
  onAdd: (details: VoiceDetail[]) => void;
};

// Встроенная в браузер диктовка (Chrome, Safari, Edge, Яндекс Браузер).
type BrowserRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<
          ArrayLike<{ transcript: string }> & { isFinal: boolean }
        >;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function browserRecognition(): (new () => BrowserRecognition) | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as {
    SpeechRecognition?: new () => BrowserRecognition;
    webkitSpeechRecognition?: new () => BrowserRecognition;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

const LANGUAGES: Array<{ value: VoiceLanguage; label: string; code: string }> =
  [
    { value: "ru", label: "Русский", code: "ru-RU" },
    { value: "ky", label: "Кыргызский", code: "ky-KG" },
  ];

const LANGUAGE_KEY = "artisan:cut-voice:language";
const ALL_SIDES: ImportedEdgeSide[] = ["top", "right", "bottom", "left"];
const EDGE_PRESETS: Array<{ label: string; sides: ImportedEdgeSide[] }> = [
  { label: "Без кромки", sides: [] },
  { label: "Кругом", sides: ALL_SIDES },
  { label: "Длинные", sides: ["top", "bottom"] },
];
const SIDE_TITLES: Record<ImportedEdgeSide, string> = {
  top: "длинная сторона",
  bottom: "вторая длинная сторона",
  left: "короткая сторона",
  right: "вторая короткая сторона",
};

// Тишина после фразы, после которой запись уходит на распознавание.
const PHRASE_PAUSE_MS = 900;
const MAX_PHRASE_MS = 20_000;
// Столько можно молчать, пока микрофон не выключится сам.
const IDLE_STOP_MS = 45_000;
const VOICE_LEVEL = 0.02;
// Короче этого — щелчок или стук, а не фраза.
const MIN_PHRASE_MS = 250;

let pendingSeed = 0;

// Выбранный язык помним на устройстве.
const languageListeners = new Set<() => void>();

function subscribeLanguage(listener: () => void) {
  languageListeners.add(listener);
  return () => {
    languageListeners.delete(listener);
  };
}

function readLanguage(): VoiceLanguage {
  try {
    return window.localStorage.getItem(LANGUAGE_KEY) === "ky" ? "ky" : "ru";
  } catch {
    return "ru";
  }
}

function saveLanguage(value: VoiceLanguage) {
  try {
    window.localStorage.setItem(LANGUAGE_KEY, value);
  } catch {
    // Хранилище недоступно — язык не запомнится.
  }
  languageListeners.forEach((listener) => listener());
}

/**
 * Запись с микрофона по одной фразе: пауза — фраза закончилась, запись
 * отдаём на распознавание и сразу слушаем дальше. Возвращает «стоп».
 */
function recordPhrases({
  stream,
  mimeType,
  onPhrase,
  onVoice,
  onIdle,
}: {
  stream: MediaStream;
  mimeType: string;
  onPhrase: (blob: Blob) => void;
  onVoice: (speaking: boolean) => void;
  onIdle: () => void;
}) {
  const AudioContextClass =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const context = new AudioContextClass();
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);

  let recorder: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let startedAt = 0;
  let voiceAt = 0;
  let lastVoiceAt = 0;
  let idleSince = Date.now();
  let closed = false;

  const begin = () => {
    const parts: Blob[] = [];
    chunks = parts;
    voiceAt = 0;
    startedAt = Date.now();
    const next = new MediaRecorder(stream, {
      ...(mimeType ? { mimeType } : {}),
      // Речи хватает 32 кбит/с: фраза весит десятки килобайт.
      audioBitsPerSecond: 32_000,
    });
    next.ondataavailable = (event) => {
      if (event.data.size > 0) parts.push(event.data);
    };
    recorder = next;
    next.start();
  };

  const finish = (keep: boolean) => {
    const current = recorder;
    recorder = null;
    if (!current) return;
    const parts = chunks;
    current.onstop = () => {
      if (keep && parts.length > 0) {
        onPhrase(new Blob(parts, { type: current.mimeType || mimeType }));
      }
    };
    try {
      current.stop();
    } catch {
      // уже остановлен
    }
  };

  begin();

  const timer = window.setInterval(() => {
    if (closed) return;
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const sample of samples) sum += sample * sample;
    const level = Math.sqrt(sum / samples.length);
    const now = Date.now();

    if (level > VOICE_LEVEL) {
      if (!voiceAt) {
        voiceAt = now;
        onVoice(true);
      }
      lastVoiceAt = now;
      idleSince = now;
    }

    if (voiceAt) {
      if (
        now - lastVoiceAt > PHRASE_PAUSE_MS ||
        now - startedAt > MAX_PHRASE_MS
      ) {
        onVoice(false);
        finish(lastVoiceAt - voiceAt > MIN_PHRASE_MS);
        begin();
      }
    } else if (now - startedAt > 4000) {
      // Тишину не отправляем: начинаем запись заново.
      finish(false);
      begin();
    }

    if (now - idleSince > IDLE_STOP_MS) onIdle();
  }, 60);

  return () => {
    if (closed) return;
    closed = true;
    window.clearInterval(timer);
    finish(voiceAt > 0 && lastVoiceAt - voiceAt > MIN_PHRASE_MS);
    stream.getTracks().forEach((track) => track.stop());
    void context.close().catch(() => undefined);
  };
}

function toPending(detail: VoiceDetail, edgingAvailable: boolean) {
  pendingSeed += 1;
  return {
    id: `voice-${pendingSeed}`,
    title: detail.autoTitle ? "" : detail.title,
    autoTitle: detail.autoTitle,
    length: detail.length ? String(detail.length) : "",
    width: detail.width ? String(detail.width) : "",
    quantity: String(detail.quantity),
    edgedSides: edgingAvailable ? detail.edgedSides : [],
    heard: detail.heard,
    warnings: detail.warnings,
  } satisfies PendingDetail;
}

function isReady(row: PendingDetail) {
  return Number(row.length) > 0 && Number(row.width) > 0;
}

function recorderMimeType() {
  if (typeof MediaRecorder === "undefined") return null;
  return (
    ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find(
      (type) => MediaRecorder.isTypeSupported(type),
    ) ?? ""
  );
}

function EdgeSketch({
  sides,
  onToggle,
}: {
  sides: ImportedEdgeSide[];
  onToggle: (side: ImportedEdgeSide) => void;
}) {
  return (
    <div className="relative h-11 w-[72px] shrink-0 rounded-md">
      <span className="absolute inset-[9px] rounded-[3px] bg-[var(--surface)]" />
      {ALL_SIDES.map((side) => {
        const active = sides.includes(side);
        const horizontal = side === "top" || side === "bottom";

        return (
          <button
            key={side}
            type="button"
            aria-pressed={active}
            aria-label={`Кромка: ${SIDE_TITLES[side]}`}
            title={SIDE_TITLES[side]}
            onClick={() => onToggle(side)}
            className={cn(
              "absolute flex items-center justify-center",
              horizontal ? "inset-x-[9px] h-[11px]" : "inset-y-[9px] w-[11px]",
              side === "top" && "top-0",
              side === "bottom" && "bottom-0",
              side === "left" && "left-0",
              side === "right" && "right-0",
            )}
          >
            <span
              className={cn(
                "block rounded-full transition",
                horizontal ? "h-[4px] w-full" : "h-full w-[4px]",
                active ? "bg-[var(--accent)]" : "bg-[#d9cfc1]",
              )}
            />
          </button>
        );
      })}
    </div>
  );
}

const fieldClass =
  "h-10 w-full min-w-0 rounded-lg border border-[color:var(--line)] bg-[var(--surface-strong)] px-2.5 text-[15px] text-[var(--foreground)] outline-none transition focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/15";

export function CutVoicePanel({ edgingAvailable, onAdd }: CutVoicePanelProps) {
  const language = useSyncExternalStore<VoiceLanguage>(
    subscribeLanguage,
    readLanguage,
    () => "ru",
  );
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [interim, setInterim] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingDetail[]>([]);
  const [added, setAdded] = useState(0);

  const languageRef = useRef(language);
  const wantedRef = useRef(false);
  // Номер запуска: ответы микрофона и сервера от прошлого запуска
  // (нажали «Стоп» и снова «Диктовать») отбрасываем.
  const sessionRef = useRef(0);
  // Номер записи: растёт при каждом «Диктовать» и смене языка, но не при
  // «Стоп». Ответ распознавания принимаем, только если он от последней
  // записи: так последняя фраза после «Стоп» догружается, а запоздавший
  // ответ старой записи не попадает в «Услышали» и не выключает новую.
  const recordingRef = useRef(0);
  const recognitionRef = useRef<BrowserRecognition | null>(null);
  const stopRecorderRef = useRef<(() => void) | null>(null);
  const serverLanguagesRef = useRef<VoiceLanguage[] | null>(null);
  const edgingRef = useRef(edgingAvailable);
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    edgingRef.current = edgingAvailable;
  }, [edgingAvailable]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  const handlePhrase = useCallback((text: string) => {
    const phrase = text.trim();
    if (!phrase) return;

    const result = parseVoicePhrase(phrase);
    setAdded(0);

    if (result.command === "undo") {
      setPending((current) => current.slice(0, -1));
      setNotice("Убрали последнюю деталь.");
      return;
    }

    if (result.details.length === 0) {
      setNotice(
        `Не разобрали размеры: «${phrase.slice(0, 80)}». Скажите, например: ${VOICE_EXAMPLES[languageRef.current]}`,
      );
      return;
    }

    setNotice(null);
    setPending((current) => [
      ...current,
      ...result.details.map((detail) => toPending(detail, edgingRef.current)),
    ]);
  }, []);

  const stop = useCallback(() => {
    wantedRef.current = false;
    sessionRef.current += 1;
    setListening(false);
    setInterim("");
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onend = null;
      try {
        recognition.stop();
      } catch {
        // уже остановлена
      }
    }
    stopRecorderRef.current?.();
    stopRecorderRef.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  // Свернули страницу — микрофон выключаем.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && wantedRef.current) stop();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [stop]);

  const serverLanguages = async () => {
    if (serverLanguagesRef.current) return serverLanguagesRef.current;
    try {
      const response = await fetch("/api/speech", { cache: "no-store" });
      const data = (await response.json()) as { languages?: VoiceLanguage[] };
      serverLanguagesRef.current = Array.isArray(data.languages)
        ? data.languages
        : [];
    } catch {
      return [];
    }
    return serverLanguagesRef.current;
  };

  // Запись уходит на сервер по одной фразе: пауза — фраза закончилась.
  const startRecorder = async (spoken: VoiceLanguage) => {
    const session = sessionRef.current;
    const recording = recordingRef.current;
    const mimeType = recorderMimeType();
    if (mimeType === null || !navigator.mediaDevices?.getUserMedia) {
      setError(
        "В этом браузере диктовка не работает. Откройте сайт в Chrome или Safari.",
      );
      stop();
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    } catch {
      setError(
        "Нет доступа к микрофону. Разрешите его для сайта в настройках браузера.",
      );
      stop();
      return;
    }

    if (!wantedRef.current || session !== sessionRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    const send = (blob: Blob) => {
      setBusy(true);
      queueRef.current = queueRef.current.then(async () => {
        try {
          const form = new FormData();
          const extension = blob.type.includes("mp4") ? "m4a" : "webm";
          form.set("language", spoken);
          form.set(
            "file",
            new File([blob], `speech.${extension}`, { type: blob.type }),
          );
          const response = await fetch("/api/speech", {
            method: "POST",
            body: form,
          });
          const data = (await response.json()) as
            | { ok: true; text: string }
            | { ok: false; error: string };
          if (recording !== recordingRef.current) return;
          if (data.ok) {
            setError(null);
            handlePhrase(data.text);
          } else {
            setError(data.error);
            if (response.status === 429 || response.status === 501) stop();
          }
        } catch {
          if (recording !== recordingRef.current) return;
          setError("Нет связи с сайтом. Проверьте интернет и повторите.");
        } finally {
          setBusy(false);
        }
      });
    };

    stopRecorderRef.current = recordPhrases({
      stream,
      mimeType,
      onPhrase: send,
      onVoice: (speaking) => setInterim(speaking ? "Слушаем…" : ""),
      onIdle: () => {
        setNotice("Микрофон выключили: давно тихо.");
        stop();
      },
    });
  };

  const startBrowser = (
    Recognition: new () => BrowserRecognition,
    spoken: VoiceLanguage,
  ) => {
    const session = sessionRef.current;
    const recording = recordingRef.current;
    let silentRounds = 0;
    // Сбои подряд: связь с распознаванием на телефоне рвётся часто,
    // поэтому сначала пробуем ещё раз и только потом сдаёмся.
    let failures = 0;

    // Сразу после конца сеанса Chrome на Android новый не запускает.
    const restart = () => {
      window.setTimeout(() => {
        if (wantedRef.current && session === sessionRef.current) run();
      }, 300);
    };

    const run = () => {
      const recognition = new Recognition();
      recognition.lang =
        LANGUAGES.find((item) => item.value === spoken)?.code ?? "ru-RU";
      // Одна фраза за сеанс и перезапуск: в непрерывном режиме Chrome на
      // Android повторяет уже сказанное.
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      let heard = false;

      recognition.onresult = (event) => {
        if (recording !== recordingRef.current) return;
        let draft = "";
        for (
          let index = event.resultIndex;
          index < event.results.length;
          index += 1
        ) {
          const result = event.results[index];
          const transcript = result[0]?.transcript ?? "";
          if (result.isFinal) {
            heard = true;
            failures = 0;
            handlePhrase(transcript);
          } else {
            draft += transcript;
          }
        }
        setInterim(draft);
      };

      recognition.onerror = (event) => {
        if (event.error === "no-speech" || event.error === "aborted") return;
        if (recording !== recordingRef.current) return;

        recognition.onend = null;
        recognitionRef.current = null;
        const code = event.error;

        const fail = () => {
          setError(
            code === "not-allowed" || code === "service-not-allowed"
              ? "Нет доступа к микрофону. Разрешите его для сайта в настройках браузера."
              : code === "language-not-supported"
                ? "Этот браузер не распознаёт кыргызский. Диктуйте по-русски или введите детали вручную."
                : code === "audio-capture"
                  ? "Микрофон не найден."
                  : spoken === "ky"
                    ? code === "network"
                      ? "Браузер не распознал кыргызскую речь: он не знает этот язык или нет связи. Попробуйте переключить на русский — если и он не работает, проверьте интернет."
                      : `Этот браузер не распознаёт кыргызский (${code}). Диктуйте по-русски или введите детали вручную.`
                    : code === "network"
                      ? "Браузер не смог связаться с распознаванием речи. Проверьте интернет или откройте сайт в Chrome (на iPhone — в Safari)."
                      : `Диктовка прервалась (${code}). Нажмите на микрофон ещё раз.`,
          );
          stop();
        };

        // Разовый сбой связи — пробуем ещё раз, не выключая микрофон.
        failures += 1;
        if (
          failures <= 2 &&
          !["not-allowed", "audio-capture", "language-not-supported"].includes(
            code,
          )
        ) {
          restart();
          return;
        }

        // Диктовка браузера не сработала — пробуем сервер, если он
        // знает этот язык.
        if (
          ["language-not-supported", "service-not-allowed", "network"].includes(
            code,
          )
        ) {
          void serverLanguages().then((languages) => {
            if (!wantedRef.current || session !== sessionRef.current) return;
            if (languages.includes(spoken)) void startRecorder(spoken);
            else fail();
          });
          return;
        }

        fail();
      };

      recognition.onend = () => {
        setInterim("");
        if (!wantedRef.current) return;
        silentRounds = heard ? 0 : silentRounds + 1;
        if (silentRounds >= 4) {
          setNotice("Микрофон выключили: давно тихо.");
          stop();
          return;
        }
        restart();
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
      } catch {
        setError("Диктовка не запустилась. Нажмите на микрофон ещё раз.");
        stop();
      }
    };

    run();
  };

  const start = async () => {
    setError(null);
    setNotice(null);
    setAdded(0);
    wantedRef.current = true;
    recordingRef.current += 1;
    setListening(true);

    const session = sessionRef.current;
    const spoken = languageRef.current;
    const Recognition = browserRecognition();
    // Русский браузер распознаёт сам и показывает слова на лету; сервер
    // нужен кыргызскому и браузерам без своей диктовки.
    const server =
      Recognition && spoken === "ru" ? [] : await serverLanguages();
    if (!wantedRef.current || session !== sessionRef.current) return;
    const canUseServer = server.includes(spoken);

    if (spoken === "ky" && canUseServer) {
      await startRecorder(spoken);
    } else if (Recognition) {
      startBrowser(Recognition, spoken);
    } else if (canUseServer) {
      await startRecorder(spoken);
    } else {
      setError(
        "В этом браузере диктовка не работает. Откройте сайт в Chrome или Safari.",
      );
      stop();
    }
  };

  const chooseLanguage = (value: VoiceLanguage) => {
    if (value === languageRef.current) return;
    languageRef.current = value;
    saveLanguage(value);
    if (wantedRef.current) {
      stop();
      void start();
    }
  };

  const patch = (id: string, change: Partial<PendingDetail>) => {
    setPending((current) =>
      current.map((row) =>
        row.id === id ? { ...row, ...change, warnings: [] } : row,
      ),
    );
  };

  const readyRows = pending.filter(isReady);

  const addAll = () => {
    if (readyRows.length === 0) return;
    onAdd(
      readyRows.map((row) => ({
        title: row.title.trim() || "Деталь",
        autoTitle: !row.title.trim(),
        length: Number(row.length),
        width: Number(row.width),
        quantity: Math.max(1, Math.round(Number(row.quantity) || 1)),
        edgedSides: ALL_SIDES.filter((side) => row.edgedSides.includes(side)),
        heard: row.heard,
        warnings: [],
      })),
    );
    setAdded(readyRows.length);
    setPending((current) => current.filter((row) => !isReady(row)));
    setNotice(null);
  };

  const example = VOICE_EXAMPLES[language];

  return (
    <div
      data-voice-panel
      className="mt-3 rounded-2xl border border-[color:var(--line)] bg-[var(--surface)] p-3 sm:p-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-[var(--foreground)]">
            Продиктуйте детали голосом
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Говорите по одной детали: размеры, сколько штук, какая кромка.
            Например: {example}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div
            role="group"
            aria-label="Язык диктовки"
            className="flex rounded-full border border-[color:var(--line)] bg-[var(--surface-strong)] p-0.5"
          >
            {LANGUAGES.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={language === item.value}
                onClick={() => chooseLanguage(item.value)}
                className={cn(
                  "h-9 rounded-full px-3 text-[13px] font-medium transition",
                  language === item.value
                    ? "bg-[#1f2b25] text-white"
                    : "text-[var(--foreground)]",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-pressed={listening}
            onClick={() => (listening ? stop() : void start())}
            className={cn(
              "inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold whitespace-nowrap transition sm:flex-none",
              listening
                ? "bg-[#b42318] text-white"
                : "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-strong)]",
            )}
          >
            {listening ? (
              <>
                <Square className="size-4 fill-current" />
                Стоп
              </>
            ) : (
              <>
                <Mic className="size-4" />
                Диктовать
              </>
            )}
          </button>
        </div>
      </div>

      {listening ? (
        <div
          aria-live="polite"
          className="mt-3 flex items-center gap-2.5 rounded-xl border border-[#f3c7c1] bg-[#fef3f2] px-3 py-2.5 text-[14px] text-[var(--foreground)]"
        >
          <span className="relative flex size-2.5 shrink-0">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#d92d20] opacity-60" />
            <span className="relative inline-flex size-2.5 rounded-full bg-[#d92d20]" />
          </span>
          <span className="min-w-0 break-words">
            {interim || (busy ? "Распознаём…" : "Микрофон включён, говорите.")}
          </span>
        </div>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-[#f3c7c1] bg-[#fef3f2] px-3 py-2 text-[13px] leading-5 text-[#b42318]"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      ) : null}

      {notice ? (
        <p className="mt-3 rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-[13px] leading-5 text-[var(--muted)]">
          {notice}
        </p>
      ) : null}

      {added > 0 && pending.length === 0 ? (
        <p className="mt-3 flex items-center gap-2 rounded-xl border border-[#b7dfc5] bg-[#effaf3] px-3 py-2 text-[13px] leading-5 text-[#17663a]">
          <Check className="size-4 shrink-0" />
          Добавили в таблицу ниже: {added} {added === 1 ? "строку" : "строк"}.
          Можно диктовать дальше.
        </p>
      ) : null}

      {pending.length > 0 ? (
        <div className="mt-3">
          <p className="text-[13px] font-semibold text-[var(--foreground)]">
            Услышали — проверьте и поправьте, если что-то не так
          </p>
          <ul className="mt-2 grid gap-2">
            {pending.map((row, index) => (
              <li
                key={row.id}
                data-voice-row
                className={cn(
                  "rounded-xl border bg-[var(--surface-strong)] p-2.5",
                  isReady(row) && row.warnings.length === 0
                    ? "border-[color:var(--line)]"
                    : "border-[#f0b95a]",
                )}
              >
                <div className="flex flex-wrap items-end gap-2">
                  <span className="flex h-10 w-6 shrink-0 items-center justify-center text-[13px] font-semibold text-[var(--muted)]">
                    {index + 1}
                  </span>
                  <label className="grid w-[84px] gap-1 text-[11px] text-[var(--muted)]">
                    Длина, мм
                    <input
                      inputMode="decimal"
                      value={row.length}
                      aria-invalid={!(Number(row.length) > 0)}
                      onChange={(event) =>
                        patch(row.id, {
                          length: sanitizeNumberInput(event.target.value),
                        })
                      }
                      className={fieldClass}
                    />
                  </label>
                  <label className="grid w-[84px] gap-1 text-[11px] text-[var(--muted)]">
                    Ширина, мм
                    <input
                      inputMode="decimal"
                      value={row.width}
                      aria-invalid={!(Number(row.width) > 0)}
                      onChange={(event) =>
                        patch(row.id, {
                          width: sanitizeNumberInput(event.target.value),
                        })
                      }
                      className={cn(
                        fieldClass,
                        !(Number(row.width) > 0) && "border-[#f0b95a]",
                      )}
                    />
                  </label>
                  <label className="grid w-[60px] gap-1 text-[11px] text-[var(--muted)]">
                    Штук
                    <input
                      inputMode="numeric"
                      value={row.quantity}
                      onChange={(event) =>
                        patch(row.id, {
                          quantity: event.target.value.replace(/\D/g, ""),
                        })
                      }
                      className={fieldClass}
                    />
                  </label>
                  <label className="grid min-w-[110px] flex-1 gap-1 text-[11px] text-[var(--muted)]">
                    Название
                    <input
                      value={row.title}
                      placeholder="Деталь"
                      onChange={(event) =>
                        patch(row.id, { title: event.target.value })
                      }
                      className={fieldClass}
                    />
                  </label>
                  <button
                    type="button"
                    aria-label={`Убрать деталь ${index + 1}`}
                    title="Убрать"
                    onClick={() =>
                      setPending((current) =>
                        current.filter((item) => item.id !== row.id),
                      )
                    }
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[#b42318]"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>

                {edgingAvailable ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 pl-8">
                    <EdgeSketch
                      sides={row.edgedSides}
                      onToggle={(side) =>
                        patch(row.id, {
                          edgedSides: row.edgedSides.includes(side)
                            ? row.edgedSides.filter((item) => item !== side)
                            : [...row.edgedSides, side],
                        })
                      }
                    />
                    {EDGE_PRESETS.map((preset) => {
                      const active =
                        preset.sides.length === row.edgedSides.length &&
                        preset.sides.every((side) =>
                          row.edgedSides.includes(side),
                        );

                      return (
                        <button
                          key={preset.label}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            patch(row.id, { edgedSides: [...preset.sides] })
                          }
                          className={cn(
                            "h-8 rounded-full border px-3 text-[12.5px] font-medium transition",
                            active
                              ? "border-[#1f2b25] bg-[#1f2b25] text-white"
                              : "border-[color:var(--line)] bg-[var(--surface)] text-[var(--foreground)]",
                          )}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                <p className="mt-2 pl-8 text-[12px] leading-4 text-[var(--muted)]">
                  Услышали: «{row.heard}»
                </p>
                {row.warnings.length > 0 ? (
                  <p className="mt-1 flex items-start gap-1.5 pl-8 text-[12px] leading-4 font-medium text-[#b54708]">
                    <TriangleAlert className="mt-px size-3.5 shrink-0" />
                    {row.warnings.join(". ")}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={readyRows.length === 0}
              onClick={addAll}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-strong)] disabled:opacity-40"
            >
              <Check className="size-4" />
              Добавить в крой
              {readyRows.length > 0 ? ` (${readyRows.length})` : ""}
            </button>
            <button
              type="button"
              onClick={() => setPending([])}
              className="min-h-11 px-3 text-sm text-[var(--muted)] underline underline-offset-2 hover:text-[var(--foreground)]"
            >
              Очистить
            </button>
            {readyRows.length < pending.length ? (
              <span className="text-[12px] text-[#b54708]">
                Где нет размера — допишите его или уберите строку.
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
