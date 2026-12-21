import {permissions,check,Denied} from "../product-table/rights-store"
import {tag} from "../product-table/actor"
import { createHash, randomUUID } from "node:crypto";
import type { PrismaClient, Prisma } from "@/generated/prisma";
import type { Command, HistoryEntry, Row } from "./batch-types";
import { inspectProduct } from "./batch";

const prefix = "catalog-audit:";
const select = {
  id: true,
  updatedAt: true,
  sku: true,
  name: true,
  slug: true,
  format: true,
  thicknessMm: true,
  edgeThicknessMm: true,
  edgeWidthMm: true,
  category: { select: { name: true } },
  brandId: true,
  brand: { select: { name: true } },
  images: {
    select: { id: true, url: true },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  },
  attributes: {
    select: { id: true, name: true, value: true, sortOrder: true },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.ProductSelect;
type RecordData = Prisma.ProductGetPayload<{ select: typeof select }>;
const hash = (obj: unknown) =>
  createHash("sha256").update(JSON.stringify(obj)).digest("hex");
function review(x: RecordData): Row {
  const attributes = Object.fromEntries(
    x.attributes.filter((a) => a.value.trim()).map((a) => [a.name, a.value]),
  );
  const thickness = x.edgeThicknessMm ?? x.thicknessMm;
  if (thickness) attributes["Толщина"] ??= thickness + " мм";
  if (x.edgeWidthMm) attributes["Ширина кромки"] ??= x.edgeWidthMm + " мм";
  const row = inspectProduct({
    sku: x.sku,
    slug: x.slug,
    name: x.name,
    format: x.format || "",
    category: x.category.name,
    brand: x.brand?.name || "",
    image: x.images[0]?.url || "",
    attributes,
  });
  if (x.images.length)
    row.changes = row.changes.filter((c) => c.type !== "photo");
  return { ...row, id: x.id, stamp: hash([x, row.changes]) };
}
type Journal = {
  userId: string;
  undoneBy?: string;
  fields: number;
  attributes: string[];
  images: string[];
  brands: string[];
  entries: { id: string; sku: string; after: string }[];
};
export async function readCatalog(db: PrismaClient) {
  const products = await db.product.findMany({
    select,
    orderBy: { sku: "asc" },
  });
  const logs = await db.siteSetting.findMany({
    where: { key: { startsWith: prefix } },
    orderBy: { createdAt: "desc" },
    take: 15,
  });
  const history: HistoryEntry[] = logs.map((l) => {
    const j = l.value as unknown as Journal;
    return {
      key: l.key,
      at: l.createdAt.toISOString(),
      count: j.entries.length,
      skus: j.entries.map((x) => x.sku),
      fields: j.fields,
      undone: !!j.undoneBy,
    };
  });
  return { rows: products.map(review), history };
}
class Conflict extends Error {}
function conflict(): never {
  throw new Conflict(
    "Карточки или история изменились. Обновите страницу и повторите проверку.",
  );
}
export async function commitCatalog(
  db: PrismaClient,
  userId: string,
  cmd: Command,
) {
  try {
    await db.$transaction(
      async (tx) => {
        const {rights}=await permissions(tx,userId);check(rights,"edit","bulk");if("undo" in cmd)check(rights,"undo");await tag(tx,userId,"undo" in cmd?"Отмена проверки":"Проверка базы");if ("undo" in cmd) {
          if (typeof cmd.undo !== "string" || !cmd.undo.startsWith(prefix))
            conflict();
          const log = await tx.siteSetting.findUnique({
            where: { key: cmd.undo },
          });
          if (!log) conflict();
          const j = log.value as unknown as Journal;
          if (j.undoneBy) conflict();
          const expected = new Map(j.entries.map((e) => [e.id, e.after]));
          const ids = [...expected.keys()];
          const current = await tx.product.findMany({
            where: { id: { in: ids } },
            select,
          });
          if (
            current.length !== ids.length ||
            current.some((x) => expected.get(x.id) !== hash(x))
          )
            conflict();
          if (j.images.length)
            await tx.productImage.deleteMany({
              where: { id: { in: j.images }, productId: { in: ids } },
            });
          if (j.attributes.length)
            await tx.productAttribute.deleteMany({
              where: { id: { in: j.attributes }, productId: { in: ids } },
            });
          if (j.brands.length)
            await tx.product.updateMany({
              where: { id: { in: j.brands } },
              data: { brandId: null },
            });
          await tx.product.updateMany({
            where: { id: { in: ids } },
            data: { updatedAt: new Date() },
          });
          await tx.siteSetting.update({
            where: { key: log.key },
            data: { value: { ...j, undoneBy: userId } },
          });
          return;
        }
        if (
          !Array.isArray(cmd.items) ||
          !cmd.items.length ||
          cmd.items.length > 5000 ||
          !["", "brand", "spec", "photo"].includes(cmd.field)
        )
          conflict();
        const requested = new Map(cmd.items.map((i) => [i.id, i.stamp]));
        const ids = [...requested.keys()];
        if (
          ids.length !== cmd.items.length ||
          ids.some((i) => typeof i !== "string")
        )
          conflict();
        const products = await tx.product.findMany({
          where: { id: { in: ids } },
          select,
        });
        if (products.length !== ids.length) conflict();
        const brands = await tx.brand.findMany({
          select: { id: true, name: true },
        });
        const attrs: Prisma.ProductAttributeCreateManyInput[] = [],
          images: Prisma.ProductImageCreateManyInput[] = [],
          assigned: string[] = [];
        for (const x of products) {
          const row = review(x);
          const changes = row.changes.filter(
            (c) => !cmd.field || c.type === cmd.field,
          );
          if (
            row.stamp !== requested.get(x.id) ||
            !changes.length ||
            row.manual ||
            row.issues.length
          )
            conflict();
          let sort = x.attributes.at(-1)?.sortOrder || 0;
          for (const c of changes) {
            if (c.type === "brand") {
              const found = brands.filter(
                (b) => b.name.trim().toLowerCase() === c.value.toLowerCase(),
              );
              if (found.length !== 1 || x.brandId)
                throw new Conflict(
                  "Проверьте запись бренда " + c.value + " в справочнике.",
                );
              await tx.product.update({
                where: { id: x.id },
                data: { brandId: found[0].id },
              });
              assigned.push(x.id);
            } else if (c.type === "photo") {
              if (x.images.length || !c.value.startsWith("https://"))
                conflict();
              images.push({
                id: randomUUID(),
                productId: x.id,
                url: c.value,
                alt: x.name,
                sortOrder: 10,
              });
            } else {
              if (
                x.attributes.some(
                  (a) => a.name.trim().toLowerCase() === c.key.toLowerCase(),
                )
              )
                throw new Conflict(
                  "Проверьте пустую характеристику «" + c.key + "» у " + x.sku,
                );
              attrs.push({
                id: randomUUID(),
                productId: x.id,
                name: c.key,
                value: c.value,
                sortOrder: (sort += 10),
              });
            }
          }
        }
        if (attrs.length) await tx.productAttribute.createMany({ data: attrs });
        if (images.length) await tx.productImage.createMany({ data: images });
        await tx.product.updateMany({
          where: { id: { in: ids } },
          data: { updatedAt: new Date() },
        });
        const after = await tx.product.findMany({
          where: { id: { in: ids } },
          select,
        });
        const journal: Journal = {
          userId,
          fields: attrs.length + images.length + assigned.length,
          attributes: attrs.map((a) => a.id!),
          images: images.map((a) => a.id!),
          brands: assigned,
          entries: after.map((x) => ({ id: x.id, sku: x.sku, after: hash(x) })),
        };
        await tx.siteSetting.create({
          data: { key: prefix + randomUUID(), value: journal },
        });
      },
      { isolationLevel: "Serializable", timeout: 60000 },
    );
    return {};
  } catch (e) {
    if (e instanceof Denied || e instanceof Conflict) return { error: e.message };
    console.error(
      "Catalog transaction failed",
      e instanceof Error ? e.name : "unknown",
    );
    return {
      error:
        "Не удалось подтвердить запись. Обновите страницу и проверьте историю.",
    };
  }
}
