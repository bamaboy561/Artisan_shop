import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

// Ссылка для клиента на документы заявки распила: маршрутный лист (PDF) и
// выбранные менеджером файлы (отчёт GibLab и т.п.). Ссылка подписана ключом
// сайта, поэтому её нельзя подобрать или поменять в ней заявку и файлы.
// Действует 60 дней.

const LINK_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

export type RequestDocsPayload = {
  requestId: string;
  fileIds: string[];
  withRouteSheet: boolean;
  expiresAt: Date;
};

function secret() {
  const value = process.env.SESSION_SECRET?.trim();

  if (!value) {
    throw new Error("SESSION_SECRET is not set. Document links need it.");
  }

  return value;
}

function sign(body: string) {
  return createHmac("sha256", `request-docs:${secret()}`)
    .update(body)
    .digest("base64url")
    .slice(0, 32);
}

export function createRequestDocsToken(input: {
  requestId: string;
  fileIds: string[];
  withRouteSheet: boolean;
  now?: Date;
}) {
  const expiresDay =
    Math.floor((input.now ?? new Date()).getTime() / DAY_MS) + LINK_DAYS;
  const body = Buffer.from(
    JSON.stringify({
      r: input.requestId,
      f: [...new Set(input.fileIds)].slice(0, 10),
      s: input.withRouteSheet ? 1 : 0,
      e: expiresDay,
    }),
  ).toString("base64url");

  return `${body}.${sign(body)}`;
}

export function readRequestDocsToken(
  token: string,
  now = new Date(),
): RequestDocsPayload | null {
  const [body, signature, extra] = token.split(".");

  if (!body || !signature || extra !== undefined || body.length > 2000) {
    return null;
  }

  const expected = Buffer.from(sign(body));
  const given = Buffer.from(signature);

  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return null;
  }

  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    const expiresAt = new Date(Number(data.e) * DAY_MS);

    if (
      typeof data.r !== "string" ||
      !Array.isArray(data.f) ||
      !Number.isFinite(expiresAt.getTime()) ||
      expiresAt.getTime() < now.getTime()
    ) {
      return null;
    }

    return {
      requestId: data.r,
      fileIds: data.f.filter((id: unknown) => typeof id === "string"),
      withRouteSheet: data.s === 1,
      expiresAt,
    };
  } catch {
    return null;
  }
}
