"use server";

import { redirect } from "next/navigation";

import {
  cleanOfferText,
  OFFER_COMMENT_MAX,
} from "@/features/constructor/offer-data";
import { hasDatabaseUrl } from "@/lib/db";
import { sendClientDirectMessage } from "@/lib/server/client-notifications";
import { getConstructorOffersEnabled } from "@/lib/server/constructor-offer-settings";
import { decideOffer } from "@/lib/server/constructor-offers";
import { takeRateLimit } from "@/lib/server/request-rate-limit";
import { getDb } from "@/lib/db";
import { formatPrice } from "@/lib/commerce";

// Ответ клиента мебельщика по ссылке: «Согласовать» или «Есть замечания».
export async function decideOfferAction(formData: FormData) {
  const token = String(formData.get("token") ?? "").slice(0, 64);
  const back = (answer: string) =>
    redirect(`/offer/${encodeURIComponent(token)}?answer=${answer}`);
  if (!hasDatabaseUrl() || !(await getConstructorOffersEnabled())) {
    back("off");
  }
  const decision =
    formData.get("decision") === "approved" ? "approved" : "changes";
  const name = cleanOfferText(formData.get("name"), 80);
  const comment = cleanOfferText(formData.get("comment"), OFFER_COMMENT_MAX);
  if (decision === "changes" && !comment) back("empty");
  if (!(await takeRateLimit("offer"))) back("limit");

  const result = await decideOffer(token, decision, name, comment);
  if ("error" in result) back("closed");

  // Мастеру — сообщение в Telegram/приложение, если он их подключил.
  const offer = await getDb()
    .constructorOffer.findUnique({
      where: { token },
      select: { userId: true, title: true, version: true, total: true },
    })
    .catch(() => null);
  if (offer) {
    await sendClientDirectMessage(offer.userId, {
      title:
        decision === "approved"
          ? `Клиент согласовал: ${offer.title}`
          : `Замечания клиента: ${offer.title}`,
      lines: [
        `Версия ${offer.version}, ${formatPrice(offer.total)}`,
        name ? `Клиент: ${name}` : "",
        comment ? `«${comment}»` : "",
      ].filter(Boolean),
      category: "requests",
      actions: [{ text: "Мои проекты", url: "/account/projects" }],
    }).catch(() => null);
  }
  back(decision === "approved" ? "approved" : "sent");
}
