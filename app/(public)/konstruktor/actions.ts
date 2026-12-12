"use server";

import { revalidatePath } from "next/cache";

import {
  cleanProjectName,
  parseProjectPayload,
  PRODUCT_LABELS,
} from "@/features/constructor/project-data";
import { getOptionalSession } from "@/lib/auth/dal";
import { hasDatabaseUrl } from "@/lib/db";
import { saveConstructorProject } from "@/lib/server/constructor-projects";

export type SaveProjectResult =
  | { ok: true; id: string }
  | {
      ok: false;
      reason: "login" | "invalid" | "limit" | "offline";
      message: string;
    };

// Сохранить проект конструктора в «Мои проекты». id — уже сохранённый
// проект этого клиента: обновляем его, иначе создаём новый.
export async function saveConstructorProjectAction(input: {
  id?: string | null;
  name?: string;
  summary?: string;
  payload: unknown;
}): Promise<SaveProjectResult> {
  if (!hasDatabaseUrl()) {
    return {
      ok: false,
      reason: "offline",
      message: "Сохранение сейчас недоступно.",
    };
  }
  const session = await getOptionalSession();
  if (!session?.userId) {
    return {
      ok: false,
      reason: "login",
      message: "Войдите в личный кабинет, чтобы сохранить проект.",
    };
  }
  const payload = parseProjectPayload(input.payload);
  if (!payload) {
    return {
      ok: false,
      reason: "invalid",
      message:
        "Проект не удалось прочитать — обновите страницу и сохраните снова.",
    };
  }
  const saved = await saveConstructorProject(session.userId, {
    id: typeof input.id === "string" && input.id.length <= 40 ? input.id : null,
    name: cleanProjectName(input.name, PRODUCT_LABELS[payload.product]),
    summary: cleanProjectName(input.summary, "").slice(0, 200),
    payload,
  });
  if ("error" in saved) {
    return { ok: false, reason: "limit", message: saved.error };
  }
  revalidatePath("/account/projects");
  return { ok: true, id: saved.id };
}
