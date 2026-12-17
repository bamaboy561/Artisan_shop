// Кухня, отправленная в распил, ждёт в браузере: «Назад» из калькулятора
// и «Вернуться к этой кухне» открывают её, а не стандартную прямую кухню.

import type { KitchenSpec } from "@/features/services/kitchen-builder";

import { parseProjectPayload } from "./project-data";

export const KITCHEN_DRAFT_KEY = "artisan-konstruktor-kitchen-draft";

// Ссылка из карточки кухни в калькуляторе.
export const KITCHEN_RETURN_URL = "/konstruktor#kitchen";

export type KitchenDraft = {
  spec: KitchenSpec;
  bodyId: string;
  facadeId: string;
  // Шаг мастера, на котором отправили.
  view: number;
  // Проект «Моих проектов», если кухня из него; у гостя — null.
  projectId: string | null;
  // Ключ вкладки гостя: тот же ключ — повторный перенос заменяет детали.
  tabKey: string | null;
  savedAt: string;
};

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const browserStore = (): Store | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

export function readKitchenDraft(
  store: Store | null = browserStore(),
): KitchenDraft | null {
  try {
    const raw = store?.getItem(KITCHEN_DRAFT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<KitchenDraft>;
    const payload = parseProjectPayload({ ...value, product: "kitchen" });
    if (!payload || payload.product !== "kitchen") return null;
    return {
      spec: payload.spec,
      bodyId: payload.bodyId,
      facadeId: payload.facadeId,
      view:
        typeof value.view === "number" && Number.isFinite(value.view)
          ? Math.max(0, Math.floor(value.view))
          : 0,
      projectId: typeof value.projectId === "string" ? value.projectId : null,
      tabKey:
        typeof value.tabKey === "string" &&
        /^[A-Za-z0-9_-]{6,40}$/.test(value.tabKey)
          ? value.tabKey
          : null,
      savedAt: typeof value.savedAt === "string" ? value.savedAt : "",
    };
  } catch {
    return null;
  }
}

// false — браузер не дал сохранить (приватный режим, нет места).
export function writeKitchenDraft(
  draft: Omit<KitchenDraft, "savedAt">,
  store: Store | null = browserStore(),
): boolean {
  if (!store) return false;
  try {
    store.setItem(
      KITCHEN_DRAFT_KEY,
      JSON.stringify({ ...draft, savedAt: new Date().toISOString() }),
    );
    return true;
  } catch {
    return false;
  }
}

export function clearKitchenDraft(store: Store | null = browserStore()) {
  try {
    store?.removeItem(KITCHEN_DRAFT_KEY);
  } catch {
    // Браузер без хранилища: нечего чистить.
  }
}

// Черновик подходит, если он от того же проекта (или оба без проекта).
export function draftFor(
  draft: KitchenDraft | null,
  projectId: string | null,
): KitchenDraft | null {
  if (!draft) return null;
  return (draft.projectId ?? null) === (projectId ?? null) ? draft : null;
}
