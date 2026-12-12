// Предложение мебельщика своему клиенту: ссылка с картинкой, размерами и
// ценой мебельщика. Наша цена (плита, распил, кромка, присадка) клиенту не
// видна — только итог с наценкой, своей работой, сборкой и доставкой.

export type OfferMarkup = {
  // Наценка на нашу цену, %.
  percent: number;
  // Своя работа мебельщика, сборка и доставка — суммы в сомах.
  work: number;
  assembly: number;
  delivery: number;
};

export type OfferLine = { label: string; value: string };

export type OfferDecision = "approved" | "changes";

export type OfferStatus =
  | "active"
  | "approved"
  | "changes"
  | "expired"
  | "revoked";

export const OFFER_DAYS = [3, 7, 14, 30] as const;
export const OFFER_DEFAULT_DAYS = 7;
export const OFFER_IMAGE_MAX_BYTES = 1_500_000;
export const OFFER_NOTE_MAX = 600;
export const OFFER_COMMENT_MAX = 1000;

const money = (value: unknown, max = 50_000_000) => {
  const number =
    typeof value === "string" ? Number(value.replace(/\s+/g, "")) : value;
  return typeof number === "number" && Number.isFinite(number) && number > 0
    ? Math.min(Math.round(number), max)
    : 0;
};

export function parseOfferMarkup(value: unknown): OfferMarkup {
  const source =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const percentRaw =
    typeof source.percent === "string"
      ? Number(source.percent.replace(",", "."))
      : source.percent;
  const percent =
    typeof percentRaw === "number" && Number.isFinite(percentRaw)
      ? Math.min(Math.max(Math.round(percentRaw * 10) / 10, 0), 500)
      : 0;
  return {
    percent,
    work: money(source.work),
    assembly: money(source.assembly),
    delivery: money(source.delivery),
  };
}

// Цена клиенту: наша цена с наценкой плюс работа, сборка и доставка,
// округлённая до 10 сом вверх.
export function offerTotal(basePrice: number, markup: OfferMarkup) {
  const base = Math.max(0, Math.round(basePrice || 0));
  const raw =
    base * (1 + markup.percent / 100) +
    markup.work +
    markup.assembly +
    markup.delivery;
  return Math.ceil(raw / 10) * 10;
}

// Что входит в цену — словами, без сумм: клиент видит только итог.
export function offerIncludes(markup: OfferMarkup) {
  return [
    "материалы и изготовление деталей",
    markup.work > 0 ? "работа мастера" : "",
    markup.assembly > 0 ? "сборка и установка" : "",
    markup.delivery > 0 ? "доставка" : "",
  ].filter(Boolean);
}

export function offerStatus(
  offer: {
    expiresAt: Date | string;
    revokedAt?: Date | string | null;
    decision?: string | null;
  },
  now = new Date(),
): OfferStatus {
  if (offer.revokedAt) return "revoked";
  if (offer.decision === "approved") return "approved";
  if (new Date(offer.expiresAt).getTime() < now.getTime()) return "expired";
  if (offer.decision === "changes") return "changes";
  return "active";
}

export const OFFER_STATUS_LABELS: Record<OfferStatus, string> = {
  active: "Ждёт ответа клиента",
  approved: "Клиент согласовал",
  changes: "Клиент оставил замечания",
  expired: "Срок истёк",
  revoked: "Отозвано",
};

// Строки «что это за мебель» для клиента: только понятные пары.
export function parseOfferLines(value: unknown): OfferLine[] {
  if (!Array.isArray(value)) return [];
  return value
    .flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const { label, value: text } = item as Record<string, unknown>;
      if (typeof label !== "string" || typeof text !== "string") return [];
      const cleanLabel = label.replace(/\s+/g, " ").trim().slice(0, 60);
      const cleanText = text.replace(/\s+/g, " ").trim().slice(0, 240);
      return cleanLabel && cleanText
        ? [{ label: cleanLabel, value: cleanText }]
        : [];
    })
    .slice(0, 20);
}

export const cleanOfferText = (value: unknown, max: number) =>
  typeof value === "string"
    ? value
        .replace(/\r\n/g, "\n")
        .replace(/[ \t]+/g, " ")
        .trim()
        .slice(0, max)
    : "";
