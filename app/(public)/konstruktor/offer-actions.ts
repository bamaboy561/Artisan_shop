"use server";

import { revalidatePath } from "next/cache";

import {
  cleanOfferText,
  OFFER_DAYS,
  OFFER_DEFAULT_DAYS,
  OFFER_NOTE_MAX,
  parseOfferLines,
  parseOfferMarkup,
} from "@/features/constructor/offer-data";
import { getOptionalSession } from "@/lib/auth/dal";
import { hasDatabaseUrl } from "@/lib/db";
import { getConstructorOffersEnabled } from "@/lib/server/constructor-offer-settings";
import {
  createConstructorOffer,
  decodeOfferImage,
} from "@/lib/server/constructor-offers";

export type CreateOfferResult =
  | { ok: true; url: string; version: number; total: number; expiresAt: string }
  | { ok: false; message: string };

// Предложение клиенту мебельщика по сохранённому проекту: картинка 3D,
// строки «что это», наша цена и его наценка. Ссылку он отправляет сам.
export async function createConstructorOfferAction(input: {
  projectId: string;
  title?: string;
  lines?: unknown;
  image?: string | null;
  basePrice?: number;
  markup?: unknown;
  note?: string;
  makerName?: string;
  makerPhone?: string;
  days?: number;
}): Promise<CreateOfferResult> {
  if (!hasDatabaseUrl() || !(await getConstructorOffersEnabled())) {
    return { ok: false, message: "Предложения клиентам сейчас выключены." };
  }
  const session = await getOptionalSession();
  if (!session?.userId) {
    return { ok: false, message: "Войдите в личный кабинет." };
  }
  if (typeof input.projectId !== "string" || input.projectId.length > 40) {
    return { ok: false, message: "Сначала сохраните проект." };
  }
  const days = OFFER_DAYS.includes(input.days as (typeof OFFER_DAYS)[number])
    ? (input.days as number)
    : OFFER_DEFAULT_DAYS;
  const basePrice =
    typeof input.basePrice === "number" && Number.isFinite(input.basePrice)
      ? Math.min(Math.max(input.basePrice, 0), 50_000_000)
      : 0;
  const result = await createConstructorOffer(session.userId, {
    projectId: input.projectId,
    title: cleanOfferText(input.title, 120) || "Мебель на заказ",
    lines: parseOfferLines(input.lines),
    image: decodeOfferImage(input.image),
    basePrice,
    markup: parseOfferMarkup(input.markup),
    note: cleanOfferText(input.note, OFFER_NOTE_MAX),
    makerName: cleanOfferText(input.makerName, 80),
    makerPhone: cleanOfferText(input.makerPhone, 40),
    days,
  });
  if ("error" in result) {
    return { ok: false, message: result.error ?? "Не удалось создать." };
  }
  revalidatePath("/account/projects");
  return {
    ok: true,
    url: `/offer/${result.offer.token}`,
    version: result.offer.version,
    total: result.offer.total,
    expiresAt: result.offer.expiresAt.toISOString(),
  };
}
