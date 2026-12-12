"use client";

import { useState, useTransition } from "react";
import { Copy, ExternalLink, Send } from "lucide-react";

import { createConstructorOfferAction } from "@/app/(public)/konstruktor/offer-actions";
import { inputClass } from "@/features/services/number-field";

import { secondaryButton } from "./constructor-shell";
import { formatSom } from "./estimate";
import {
  OFFER_DAYS,
  OFFER_DEFAULT_DAYS,
  offerTotal,
  parseOfferMarkup,
  type OfferLine,
} from "./offer-data";
import { useProjectState } from "./project-save";

// Наценка и данные мастера между проектами: обычно они одни и те же.
const MARKUP_KEY = "artisan-offer-markup";

type Draft = {
  percent: string;
  work: string;
  assembly: string;
  delivery: string;
  makerName: string;
  makerPhone: string;
  days: number;
  note: string;
};

const emptyDraft: Draft = {
  percent: "",
  work: "",
  assembly: "",
  delivery: "",
  makerName: "",
  makerPhone: "",
  days: OFFER_DEFAULT_DAYS,
  note: "",
};

function readSavedDraft(): Draft {
  try {
    const saved = window.localStorage.getItem(MARKUP_KEY);
    return saved
      ? { ...emptyDraft, ...JSON.parse(saved), note: "" }
      : emptyDraft;
  } catch {
    // Нет хранилища — начнём с пустых полей.
    return emptyDraft;
  }
}

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
});

// «Предложение клиенту» на шаге «Итог»: мастер добавляет свою наценку,
// работу, сборку и доставку и получает ссылку для своего заказчика.
// Заказчик видит картинку, размеры и только итоговую цену мастера.
export function OfferBox({
  title,
  lines,
  basePrice,
  getImage,
}: {
  title: string;
  lines: OfferLine[];
  basePrice: number | null;
  getImage: () => string | null;
}) {
  const project = useProjectState();
  // Конструктор работает только в браузере: прошлую наценку читаем сразу.
  const [draft, setDraft] = useState<Draft>(readSavedDraft);
  const [result, setResult] = useState<{
    url: string;
    version: number;
    total: number;
    expiresAt: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!project?.offersEnabled) return null;

  const markup = parseOfferMarkup(draft);
  const base = basePrice ?? 0;
  const total = offerTotal(base, markup);
  const set = (patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setResult(null);
  };

  const create = () => {
    setError("");
    if (!project.id) {
      setError("Сначала сохраните проект в «Мои проекты» — кнопка выше.");
      return;
    }
    if (!basePrice || basePrice <= 0) {
      setError(
        "Цена материала неизвестна — выберите декор с ценой, тогда можно отправить предложение.",
      );
      return;
    }
    if (total <= 0) {
      setError("Укажите цену: наценку, работу или сборку.");
      return;
    }
    try {
      const { note: _note, ...keep } = draft;
      void _note;
      window.localStorage.setItem(MARKUP_KEY, JSON.stringify(keep));
    } catch {
      // Не запомнили — не страшно.
    }
    let image: string | null = null;
    try {
      image = getImage();
    } catch {
      image = null;
    }
    startTransition(async () => {
      const response = await createConstructorOfferAction({
        projectId: project.id!,
        title,
        lines,
        image,
        basePrice: base,
        markup,
        note: draft.note,
        makerName: draft.makerName,
        makerPhone: draft.makerPhone,
        days: draft.days,
      }).catch(() => null);
      if (!response) {
        setError("Нет связи с сайтом. Проверьте интернет и нажмите ещё раз.");
        return;
      }
      if (!response.ok) {
        setError(response.message);
        return;
      }
      setResult({
        ...response,
        url: `${window.location.origin}${response.url}`,
      });
    });
  };

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const money = (key: "work" | "assembly" | "delivery", label: string) => (
    <label className="grid gap-1 text-[12px] text-[var(--muted)]">
      {label}, сом
      <input
        inputMode="numeric"
        value={draft[key]}
        placeholder="0"
        onChange={(event) => set({ [key]: event.target.value })}
        className={inputClass}
      />
    </label>
  );

  return (
    <details className="group grid gap-2 rounded-xl border border-[color:var(--line)] p-3">
      <summary className="cursor-pointer list-none text-[13px] font-semibold [&::-webkit-details-marker]:hidden">
        Предложение клиенту{" "}
        <span className="font-normal text-[var(--muted)]">
          — ссылка с картинкой и вашей ценой
        </span>
      </summary>
      <div className="mt-2 grid gap-2">
        <p className="text-[12px] leading-5 text-[var(--muted)]">
          Ваш заказчик увидит картинку, размеры, материалы и только итоговую
          цену. Нашу цену и вашу наценку он не увидит. Может согласовать или
          написать замечания — ответ придёт вам в Telegram.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-[12px] text-[var(--muted)]">
            Наценка на детали, %
            <input
              inputMode="decimal"
              value={draft.percent}
              placeholder="0"
              onChange={(event) => set({ percent: event.target.value })}
              className={inputClass}
            />
          </label>
          {money("work", "Ваша работа")}
          {money("assembly", "Сборка")}
          {money("delivery", "Доставка")}
          <label className="grid gap-1 text-[12px] text-[var(--muted)]">
            Ваше имя или мастерская
            <input
              value={draft.makerName}
              maxLength={80}
              onChange={(event) => set({ makerName: event.target.value })}
              className={inputClass}
            />
          </label>
          <label className="grid gap-1 text-[12px] text-[var(--muted)]">
            Ваш телефон
            <input
              value={draft.makerPhone}
              maxLength={40}
              inputMode="tel"
              onChange={(event) => set({ makerPhone: event.target.value })}
              className={inputClass}
            />
          </label>
        </div>
        <label className="grid gap-1 text-[12px] text-[var(--muted)]">
          Комментарий для клиента
          <textarea
            value={draft.note}
            rows={2}
            maxLength={600}
            placeholder="Срок изготовления, оплата, что ещё входит"
            onChange={(event) => set({ note: event.target.value })}
            className={`${inputClass} h-auto py-2`}
          />
        </label>
        <label className="grid gap-1 text-[12px] text-[var(--muted)]">
          Ссылка действует
          <select
            value={draft.days}
            onChange={(event) => set({ days: Number(event.target.value) })}
            className={inputClass}
          >
            {OFFER_DAYS.map((days) => (
              <option key={days} value={days}>
                {days} дн.
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-[var(--surface)] px-3 py-2 text-[13px]">
          <span className="text-[var(--muted)]">
            Детали у нас{" "}
            {basePrice ? `≈ ${formatSom(basePrice)}` : "— цена неизвестна"}
          </span>
          <span className="font-semibold">
            Клиенту: {total > 0 ? formatSom(total) : "—"}
          </span>
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={create}
          className={secondaryButton}
        >
          <Send className="size-4" />
          {pending ? "Готовим ссылку…" : "Создать ссылку для клиента"}
        </button>
        {error ? (
          <p role="status" className="text-[12px] text-red-700">
            {error}
          </p>
        ) : null}
        {result ? (
          <div className="grid gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-[12px] text-emerald-900">
            <p>
              Версия {result.version}: {formatSom(result.total)}, до{" "}
              {dateFormatter.format(new Date(result.expiresAt))}.
            </p>
            <input
              readOnly
              value={result.url}
              onFocus={(event) => event.target.select()}
              className={`${inputClass} bg-white`}
            />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={copy} className={secondaryButton}>
                <Copy className="size-4" />
                {copied ? "Скопировано" : "Скопировать"}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`${title}: ${result.url}`)}`}
                target="_blank"
                rel="noreferrer"
                className={secondaryButton}
              >
                WhatsApp
              </a>
              <a
                href={result.url}
                target="_blank"
                rel="noreferrer"
                className={secondaryButton}
              >
                <ExternalLink className="size-4" />
                Открыть
              </a>
            </div>
          </div>
        ) : null}
      </div>
    </details>
  );
}
