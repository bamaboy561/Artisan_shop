// Проект конструктора, который хранится в личном кабинете: что собирали
// (кухня или шкаф), все настройки конструктора и выбранные плиты.

import type { CabinetSpec } from "@/features/services/cabinet-builder";
import type { KitchenSpec } from "@/features/services/kitchen-builder";

export type ConstructorProjectPayload =
  | { product: "kitchen"; spec: KitchenSpec; bodyId: string; facadeId: string }
  | {
      product: "wardrobe";
      spec: CabinetSpec;
      bodyId: string;
      facadeId: string;
    };

// Сколько проектов держим у одного клиента и какой проект слишком большой.
export const CONSTRUCTOR_PROJECT_LIMIT = 200;
export const CONSTRUCTOR_PROJECT_MAX_BYTES = 200_000;
export const CONSTRUCTOR_PROJECT_NAME_MAX = 120;

// Проект, который не успели сохранить до входа в кабинет: лежит в
// браузере, после входа конструктор открывает его и сохраняет.
export const PENDING_PROJECT_KEY = "artisan-konstruktor-pending-project";

export const PRODUCT_LABELS: Record<
  ConstructorProjectPayload["product"],
  string
> = {
  kitchen: "Кухня",
  wardrobe: "Шкаф",
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

// Проверка того, что пришло от браузера: форма проекта и размер. Сами
// размеры конструктор проверяет при сборке.
export function parseProjectPayload(
  value: unknown,
): ConstructorProjectPayload | null {
  if (!isObject(value)) return null;
  const { product, spec, bodyId, facadeId } = value;
  if (product !== "kitchen" && product !== "wardrobe") return null;
  if (!isObject(spec)) return null;
  if (typeof bodyId !== "string" || typeof facadeId !== "string") return null;
  if (bodyId.length > 100 || facadeId.length > 100) return null;
  if (product === "kitchen") {
    if (!Array.isArray(spec.walls) || typeof spec.layout !== "string") {
      return null;
    }
  } else if (
    typeof spec.kind !== "string" ||
    typeof spec.width !== "number" ||
    typeof spec.height !== "number" ||
    typeof spec.depth !== "number"
  ) {
    return null;
  }
  let size = 0;
  try {
    size = JSON.stringify(value).length;
  } catch {
    return null;
  }
  if (size > CONSTRUCTOR_PROJECT_MAX_BYTES) return null;
  return { product, spec, bodyId, facadeId } as ConstructorProjectPayload;
}

export function cleanProjectName(name: unknown, fallback: string) {
  const text = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
  return (text || fallback).slice(0, CONSTRUCTOR_PROJECT_NAME_MAX);
}

// Ключ строки калькулятора — сам проект или его часть («база-метка»,
// например блок кухни, отправленный отдельно).
export function isPartOfProject(key: string, base: string) {
  return key === base || key.startsWith(`${base}-`);
}
