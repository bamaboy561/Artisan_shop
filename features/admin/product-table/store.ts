import { permissions, check, Denied } from "./rights-store";
import { tag } from "./actor";
import { preview, checkPlan, normalize, type Group } from "./bulk";
import type { Prisma, PrismaClient } from "@/generated/prisma";
import { createHash } from "node:crypto";
import { reserved, validate, type Item, type Update } from "./model";
const select = {
  id: true,
  name: true,
  sku: true,
  updatedAt: true,
  price: true,
  stockQuantity: true,
  brandId: true,
  categoryId: true,
  category: { select: { name: true } },
  images: {
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { id: true, url: true },
  },
  attributes: {
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { id: true, name: true, value: true },
  },
} satisfies Prisma.ProductSelect;
type Source = Prisma.ProductGetPayload<{ select: typeof select }>;
function asItem(x: Source): Item {
  return {
    id: x.id,
    name: x.name,
    sku: x.sku,
    category: x.category.name,
    categoryId: x.categoryId,
    price: x.price?.toString() ?? "",
    stock: x.stockQuantity?.toString() ?? "",
    brandId: x.brandId ?? "",
    photos: x.images.map((a) => a.url),
    specs: x.attributes
      .filter((a) => !reserved(a.name))
      .map(({ name, value }) => ({ name, value })),
    stamp: createHash("sha256").update(JSON.stringify(x)).digest("hex"),
  };
}
export async function readTable(db: PrismaClient) {
  const products = await db.product.findMany({
    select,
    orderBy: [{ name: "asc" }, { sku: "asc" }],
  });
  const brands = await db.brand.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const sections = await db.category.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  return { items: products.map(asItem), brands, sections };
}
class Invalid extends Error {}
export async function saveTable(
  db: PrismaClient,
  updates: Update[] | Group,
  actor: string,
) {
  try {
    if (!Array.isArray(updates))
      return { saved: await saveGroup(db, updates, actor) };
    if (
      !Array.isArray(updates) ||
      !updates.length ||
      updates.length > 100 ||
      new Set(updates.map((u) => u.id)).size !== updates.length
    )
      throw new Invalid("Выберите от 1 до 100 разных товаров");
    const saved = await db.$transaction(
      async (tx) => {
        const { rights } = await permissions(tx, actor);
        if (updates.length > 1) check(rights, "bulk");
        await tag(
          tx,
          actor,
          updates.length > 1 ? "Несколько строк" : "Таблица",
        );
        const where = { id: { in: updates.map((u) => u.id) } };
        const source = await tx.product.findMany({ where, select });
        for (const u of updates) {
          const x = source.find((r) => r.id === u.id);
          if (!x || asItem(x).stamp !== u.stamp)
            throw new Invalid(
              (x?.sku || "Товар") +
                " уже изменён. Обновите таблицу. Группа не записана.",
            );
          const old = asItem(x),
            f = u.fields,
            error = validate(f, old);
          if (error) throw new Invalid(old.sku + " · " + error);
          if (f.price !== old.price) check(rights, "price");
          if (f.stock !== old.stock) check(rights, "stock");
          if (
            f.brandId !== old.brandId ||
            JSON.stringify(f.photos) !== JSON.stringify(old.photos) ||
            JSON.stringify(f.specs) !== JSON.stringify(old.specs)
          )
            check(rights, "edit");
          const productId = x.id;
          await tx.product.update({
            where: { id: productId },
            data: {
              updatedAt: new Date(),
              price:
                f.price === old.price
                  ? undefined
                  : f.price === ""
                    ? null
                    : Number(f.price),
              stockQuantity:
                f.stock === old.stock
                  ? undefined
                  : f.stock === ""
                    ? null
                    : Number(f.stock),
              brandId:
                f.brandId === old.brandId ? undefined : f.brandId || null,
            },
          });
          if (JSON.stringify(f.photos) !== JSON.stringify(old.photos)) {
            const remaining = [...x.images];
            for (const [i, url] of f.photos.entries()) {
              const index = remaining.findIndex((r) => r.url === url),
                sortOrder = (i + 1) * 10;
              if (index === -1)
                await tx.productImage.create({
                  data: { productId, url, alt: x.name, sortOrder },
                });
              else
                await tx.productImage.update({
                  where: { id: remaining.splice(index, 1)[0].id },
                  data: { sortOrder },
                });
            }
            if (remaining.length)
              await tx.productImage.deleteMany({
                where: { productId, id: { in: remaining.map((r) => r.id) } },
              });
          }
          if (JSON.stringify(f.specs) !== JSON.stringify(old.specs)) {
            const editable = x.attributes.filter((a) => !reserved(a.name));
            await tx.productAttribute.deleteMany({
              where: { productId, id: { in: editable.map((a) => a.id) } },
            });
            if (f.specs.length)
              await tx.productAttribute.createMany({
                data: f.specs.map((s, i) => ({
                  productId,
                  name: s.name.trim(),
                  value: s.value.trim(),
                  sortOrder: 10 * (i + 1),
                })),
              });
          }
        }
        return (await tx.product.findMany({ where, select })).map(asItem);
      },
      { isolationLevel: "Serializable", timeout: 45000 },
    );
    return { saved };
  } catch (e) {
    return {
      saved: [],
      error:
        e instanceof Invalid || e instanceof Denied
          ? e.message
          : "Не удалось сохранить группу. Обновите таблицу и проверьте данные.",
    };
  }
}

// The client supplies a selection and rules only. Rebuild the preview inside the transaction.
async function saveGroup(
  db: PrismaClient,
  { targets, plan }: Group,
  actor: string,
) {
  if (!Array.isArray(targets) || !targets.length || targets.length > 5000)
    throw new Invalid("Выберите от 1 до 5 000 товаров");
  const stamps = new Map(targets.map((t) => [t.id, t.stamp]));
  if (stamps.size !== targets.length) throw new Invalid("Повторяются товары");
  return db.$transaction(
    async (tx) => {
      const { rights } = await permissions(tx, actor);
      check(rights, "bulk");
      if (plan.percent) check(rights, "price");
      if (plan.brand || plan.category || plan.rules.length)
        check(rights, "edit");
      await tag(tx, actor, "Массовая правка");
      const catalogs = {
        brands: await tx.brand.findMany({ select: { name: true, id: true } }),
        sections: await tx.category.findMany({
          select: { name: true, id: true },
        }),
      };
      const invalid = checkPlan(plan, catalogs);
      if (invalid) throw new Invalid(invalid);
      const source = await tx.product.findMany({
        where: { id: { in: [...stamps.keys()] } },
        select,
      });
      if (source.length !== targets.length)
        throw new Invalid("Список товаров изменился. Обновите страницу.");
      const products: {
        id: string;
        price: number | null;
        brand: string | null;
        category: string;
      }[] = [];
      const add: Prisma.ProductAttributeCreateManyInput[] = [],
        remove: string[] = [],
        replace: { id: string; value: string }[] = [];
      for (const record of source) {
        const x = asItem(record);
        if (x.stamp !== stamps.get(x.id))
          throw new Invalid(
            x.sku + " уже изменён. Обновите таблицу. Группа не записана.",
          );
        const { next, changes, error } = preview(x, plan, catalogs);
        if (error) throw new Invalid(x.sku + " · " + error);
        if (!changes.length) continue;
        products.push({
          id: x.id,
          price: next.price === "" ? null : Number(next.price),
          brand: next.brandId || null,
          category: next.categoryId,
        });
        for (const rule of plan.rules) {
          const key = normalize(rule.name);
          const prior = record.attributes.find(
            (a) => normalize(a.name) === key,
          );
          const after = next.specs.find((a) => normalize(a.name) === key);
          if (prior && !after) remove.push(prior.id);
          else if (prior && after && prior.value !== after.value)
            replace.push({ id: prior.id, value: after.value });
          else if (!prior && after)
            add.push({
              productId: x.id,
              name: after.name,
              value: after.value,
              sortOrder: (next.specs.indexOf(after) + 1) * 10,
            });
        }
      }
      if (!products.length) throw new Invalid("Нет изменений");
      // One parameterised update for the whole group, including different rounded prices.
      const written =
        await tx.$executeRaw`UPDATE "Product" AS p SET price=v.price, "brandId"=v.brand, "categoryId"=v.category, "updatedAt"=CURRENT_TIMESTAMP FROM jsonb_to_recordset(${JSON.stringify(products)}::jsonb) AS v(id text,price integer,brand text,category text) WHERE p.id=v.id`;
      if (written !== products.length)
        throw new Invalid("Состав группы изменился");
      if (remove.length)
        await tx.productAttribute.deleteMany({ where: { id: { in: remove } } });
      if (add.length) await tx.productAttribute.createMany({ data: add });
      if (replace.length)
        await tx.$executeRaw`UPDATE "ProductAttribute" AS a SET value=v.value FROM jsonb_to_recordset(${JSON.stringify(replace)}::jsonb) AS v(id text,value text) WHERE a.id=v.id`;
      return (
        await tx.product.findMany({
          where: { id: { in: products.map((r) => r.id) } },
          select,
        })
      ).map(asItem);
    },
    { isolationLevel: "Serializable", timeout: 60000 },
  );
}
