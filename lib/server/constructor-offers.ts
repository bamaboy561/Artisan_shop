import "server-only";

import { randomBytes } from "node:crypto";

import { getDb } from "@/lib/db";
import {
  OFFER_IMAGE_MAX_BYTES,
  offerTotal,
  type OfferDecision,
  type OfferLine,
  type OfferMarkup,
} from "@/features/constructor/offer-data";
import { putStoredFile } from "@/lib/server/file-storage";

// Картинка 3D из браузера: только JPEG/PNG data-URL разумного размера.
export function decodeOfferImage(
  dataUrl: unknown,
): { bytes: Buffer; type: "image/jpeg" | "image/png" } | null {
  if (typeof dataUrl !== "string") return null;
  const match = /^data:(image\/jpeg|image\/png);base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl,
  );
  if (!match) return null;
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length === 0 || bytes.length > OFFER_IMAGE_MAX_BYTES) return null;
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const png = bytes[0] === 0x89 && bytes[1] === 0x50;
  if (match[1] === "image/jpeg" ? !jpeg : !png) return null;
  return { bytes, type: match[1] as "image/jpeg" | "image/png" };
}

// Токен ссылки: 24 случайных байта — не подобрать и не перебрать.
const newToken = () => randomBytes(24).toString("base64url");

export async function createConstructorOffer(
  userId: string,
  input: {
    projectId: string;
    title: string;
    lines: OfferLine[];
    image: { bytes: Buffer; type: string } | null;
    basePrice: number;
    markup: OfferMarkup;
    note: string;
    makerName: string;
    makerPhone: string;
    days: number;
  },
) {
  const db = getDb();
  const project = await db.constructorProject.findFirst({
    where: { id: input.projectId, userId },
    select: { id: true },
  });
  if (!project) return { error: "Сначала сохраните проект в «Мои проекты»." };
  if (!(input.basePrice > 0)) {
    return { error: "Цена материала неизвестна — выберите декор с ценой." };
  }
  const total = offerTotal(input.basePrice, input.markup);
  if (total <= 0) return { error: "Укажите цену для клиента." };
  const token = newToken();
  let imageUrl: string | null = null;
  if (input.image) {
    try {
      const extension = input.image.type === "image/png" ? "png" : "jpg";
      const stored = await putStoredFile(
        `offers/${token.slice(0, 12)}.${extension}`,
        input.image.bytes,
        { contentType: input.image.type, addRandomSuffix: true },
      );
      imageUrl = stored.url;
    } catch (error) {
      // Без картинки предложение всё равно уходит: размеры и цена есть.
      console.error("[offer:image]", error);
    }
  }
  const expiresAt = new Date(Date.now() + input.days * 24 * 60 * 60 * 1000);
  // Номер версии берём прямо перед записью; пара (проект, версия)
  // уникальна, и если две вкладки взяли один номер — вторая берёт следующий.
  for (let attempt = 0; ; attempt += 1) {
    const last = await db.constructorOffer.findFirst({
      where: { projectId: project.id },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    try {
      const offer = await db.constructorOffer.create({
        data: {
          token,
          userId,
          projectId: project.id,
          version: (last?.version ?? 0) + 1,
          title: input.title,
          lines: input.lines as unknown as object,
          imageUrl,
          basePrice: Math.round(input.basePrice),
          markupPercent: input.markup.percent,
          workPrice: input.markup.work,
          assemblyPrice: input.markup.assembly,
          deliveryPrice: input.markup.delivery,
          total,
          note: input.note || null,
          makerName: input.makerName || null,
          makerPhone: input.makerPhone || null,
          expiresAt,
        },
        select: { token: true, version: true, total: true, expiresAt: true },
      });
      return { offer };
    } catch (error) {
      const duplicate = (error as { code?: string } | null)?.code === "P2002";
      if (!duplicate || attempt >= 4) throw error;
    }
  }
}

// Предложение по ссылке: то, что видит клиент мебельщика. Нашей цены и
// наценки здесь нет.
export async function getPublicOffer(token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  return getDb().constructorOffer.findUnique({
    where: { token },
    select: {
      token: true,
      version: true,
      title: true,
      lines: true,
      imageUrl: true,
      workPrice: true,
      assemblyPrice: true,
      deliveryPrice: true,
      total: true,
      note: true,
      makerName: true,
      makerPhone: true,
      expiresAt: true,
      revokedAt: true,
      decision: true,
      decisionName: true,
      decisionComment: true,
      decidedAt: true,
      createdAt: true,
      projectId: true,
    },
  });
}

// Ответ клиента: согласовать можно только живую версию (не отозвана, не
// истекла и ещё не согласована). Замечания можно дописывать.
export async function decideOffer(
  token: string,
  decision: OfferDecision,
  name: string,
  comment: string,
) {
  const db = getDb();
  const offer = await getPublicOffer(token);
  if (!offer) return { error: "Предложение не найдено." };
  if (offer.revokedAt) return { error: "Мастер отозвал это предложение." };
  if (offer.expiresAt.getTime() < Date.now()) {
    return { error: "Срок предложения истёк — попросите мастера обновить." };
  }
  if (offer.decision === "approved") {
    return { error: "Это предложение уже согласовано." };
  }
  // Есть более новая версия — согласовывать старую нельзя.
  if (offer.projectId) {
    const newer = await db.constructorOffer.findFirst({
      where: {
        projectId: offer.projectId,
        version: { gt: offer.version },
        revokedAt: null,
      },
      select: { id: true },
    });
    if (newer && decision === "approved") {
      return {
        error: "Мастер прислал более новую версию — откройте свежую ссылку.",
      };
    }
  }
  // Пишем ответ, только если предложение всё ещё живое: так согласование
  // и отзыв или два ответа подряд не перетрут друг друга.
  const now = new Date();
  const updated = await db.constructorOffer.updateMany({
    where: {
      token,
      revokedAt: null,
      expiresAt: { gt: now },
      OR: [{ decision: null }, { decision: { not: "approved" } }],
    },
    data: {
      decision,
      decisionName: name || null,
      decisionComment: comment || null,
      decidedAt: now,
    },
  });
  if (updated.count === 0) {
    return {
      error: "Предложение уже согласовано, отозвано или срок истёк.",
    };
  }
  return { ok: true as const };
}

export async function listConstructorOffers(userId: string) {
  return getDb().constructorOffer.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      token: true,
      version: true,
      title: true,
      total: true,
      basePrice: true,
      expiresAt: true,
      revokedAt: true,
      decision: true,
      decisionName: true,
      decisionComment: true,
      decidedAt: true,
      createdAt: true,
      project: { select: { id: true, name: true } },
    },
  });
}

export async function revokeConstructorOffer(userId: string, id: string) {
  await getDb().constructorOffer.updateMany({
    where: { id, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
