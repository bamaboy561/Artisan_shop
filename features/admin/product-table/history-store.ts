import { permissions, check, Denied } from "./rights-store";
import { fieldRight, isGroup } from "./rights";
import type { PrismaClient } from "@/generated/prisma";
import { tag } from "./actor";
export type Undo = { batch: string; id: string; count: number };
export type RequestLog = {
  page: number;
  q: string;
  batch: string;
  offset: number;
};
const labels: Record<string, string> = {
  price: "Цена, сом",
  compareAtPrice: "Старая цена",
  stockQuantity: "Остаток, шт.",
  brandId: "Бренд",
  categoryId: "Категория",
  photos: "Фото",
  kit: "Состав комплекта",
  status: "Статус",
  name: "Название",
  sku: "Артикул",
  summary: "Краткое описание",
  description: "Описание",
  format: "Формат",
  inventoryStatus: "Наличие",
  orderMode: "Тип заказа",
  isFeatured: "Рекомендуемый",
  slug: "Адрес",
  thicknessMm: "Толщина",
  edgeThicknessMm: "Толщина кромки",
  edgeWidthMm: "Ширина кромки",
  seoTitle: "SEO-заголовок",
  seoDescription: "SEO-описание",
  calculatorMaterialId: "Материал",
  calculatorSheetPresetId: "Формат листа",
  INSERT: "Создание",
  DELETE: "Удаление",
};
type Summary = {
  batch: string;
  at: Date;
  who: string;
  origin: string;
  total: number;
  products: number;
  fields: string[] | null;
  leftCount: number;
  sample: string;
  sku: string;
  locked: boolean;
};
type Detail = {
  id: string;
  pid: string;
  title: string;
  sku: string;
  field: string;
  prior: unknown;
  result: unknown;
  reversed: string | null;
  stale: boolean;
};
export async function history(db: PrismaClient, input: RequestLog) {
  const page = Math.max(0, Math.trunc(input.page) || 0),
    offset = Math.max(0, Math.trunc(input.offset) || 0);
  const term = input.q.trim().toLowerCase().slice(0, 120);
  const groups = await db.$queryRaw<Summary[]>`
WITH recent AS (
SELECT batch,max(at_time) AS at, min(actor) AS actor,min(origin) AS origin,count(*)::int AS total,count(distinct pid)::int AS products,
(count(*) FILTER (WHERE reversed IS NULL))::int AS "leftCount",array_agg(distinct field) filter(where reversed is null) as fields,min(title) AS sample,min(sku) AS sku,
bool_or(field IN ('INSERT','DELETE') OR origin IN ('Отмена','Резерв заказа','Система','Отмена проверки','Отмена остатков')) AS locked,
bool_or(strpos(lower(concat_ws(' ',title,sku,origin,field)),${term})>0) AS hits
FROM "ProductChange" WHERE prior<>result GROUP BY batch)
SELECT recent.*,coalesce(nullif(trim(concat_ws(' ',u."firstName",u."lastName")),''),u.email,
CASE actor WHEN 'demo' THEN 'Менеджер · демо' WHEN 'demo-admin' THEN 'Администратор · демо' WHEN 'system' THEN 'Система' ELSE actor END) AS who
FROM recent LEFT JOIN "User" u ON u.id=recent.actor
WHERE hits OR strpos(lower(concat_ws(' ',u."firstName",u."lastName",u.email)),${term})>0
ORDER BY at DESC,batch LIMIT 13 OFFSET ${page * 12}`;
  const entries = groups
    .slice(0, 12)
    .map((g) => ({ ...g, at: g.at.toISOString() }));
  const current = entries.find((g) => g.batch === input.batch) ?? entries[0];
  const details = current
    ? await db.$queryRaw<Detail[]>`
SELECT c.id::text,c.pid,c.title,c.sku,c.field,c.prior,c.result,c.reversed,
EXISTS(SELECT 1 FROM "ProductChange" d WHERE d.pid=c.pid AND d.id>c.id AND d.field IN(c.field,'DELETE','INSERT') AND d.reversed IS NULL AND d.prior<>d.result AND d.origin<>'Отмена') AS stale
FROM "ProductChange" c WHERE batch=${current.batch} AND prior<>result ORDER BY sku,id LIMIT 50 OFFSET ${offset}`
    : [];
  const names = new Map<string, string>();
  for (const x of [
    ...(await db.brand.findMany({ select: { name: true, id: true } })),
    ...(await db.category.findMany({ select: { name: true, id: true } })),
  ])
    names.set(x.id, x.name);
  function format(k: string, v: unknown) {
    if (v === null) return "—";
    if (k === "brandId" || k === "categoryId")
      return names.get(String(v)) || String(v);
    if (Array.isArray(v))
      return (
        v
          .map(
            (r) =>
              r.value ?? r.url ?? r.componentProductId + " × " + r.quantity,
          )
          .join(" · ") || "—"
      );
    if (typeof v === "object") return JSON.stringify(v);
    if (typeof v === "boolean") return v ? "Да" : "Нет";
    return String(v) || "—";
  }
  return {
    entries,
    more: groups.length > 12,
    current: current?.batch ?? "",
    details: details.map((r) => ({
      ...r,
      label: labels[r.field] || r.field.replace(/^spec:/, ""),
      prior: format(r.field, r.prior),
      result: format(r.field, r.result),
    })),
  };
}
export type LogData = Awaited<ReturnType<typeof history>>;
export async function undoChange(db: PrismaClient, user: string, cmd: Undo) {
  if (
    !cmd ||
    typeof cmd.batch !== "string" ||
    typeof cmd.id !== "string" ||
    !Number.isSafeInteger(cmd.count) ||
    cmd.count < 1
  )
    return { error: "Некорректный запрос" };
  try {
    await db.$transaction(
      async (tx) => {
        const { rights } = await permissions(tx, user);
        check(rights, "undo");
        const rows = await tx.$queryRaw<
          { field: string; origin: string }[]
        >`SELECT DISTINCT field,origin FROM "ProductChange" WHERE batch=${cmd.batch} AND (${cmd.id}='' OR id::text=${cmd.id}) AND prior<>result AND reversed IS NULL`;
        for (const row of rows) {
          check(rights, fieldRight(row.field));
          if (!cmd.id && isGroup(row.origin)) check(rights, "bulk");
        }
        const key = crypto.randomUUID();
        await tag(tx, user, "Отмена", key);
        await tx.$queryRaw`SELECT artisan_revert(${cmd.batch},${cmd.id},${cmd.count}::integer)`;
      },
      { isolationLevel: "Serializable", timeout: 90000 },
    );
    return { error: "" };
  } catch (e) {
    if (e instanceof Denied) return { error: e.message };
    return {
      error:
        "Отмена не выполнена. Проверьте более поздние правки, доступность связанных данных и обновите журнал. Вся операция сохранена без изменений.",
    };
  }
}
