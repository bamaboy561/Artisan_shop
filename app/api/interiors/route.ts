import { getPublicProducts } from "@/lib/server/catalog-public";
import { getSiteCuttingPrices } from "@/lib/server/cutting-pricing";

export const dynamic = "force-dynamic";
export async function GET() {
  const [items, rates] = await Promise.all([
    getPublicProducts(),
    getSiteCuttingPrices(),
  ]);
  if (!items.length)
    return Response.json({ error: "Каталог недоступен" }, { status: 503 });
  const products = items.map(
    ({
      name,
      slug,
      brand,
      sku,
      categorySlug: c,
      categoryName: cat,
      format,
      gallery,
      price = 0,
      stockQuantity: stock,
      inStock,
      purchaseMode,
    }) => ({
      name,
      slug,
      brand: brand || "",
      sku,
      c,
      cat,
      format: format || "",
      price,
      stock,
      g: gallery.filter((u) => /^https:\/\/|^\/files\//.test(u)),
      ok: !!(
        inStock &&
        price > 0 &&
        stock !== null &&
        stock >= 1 &&
        purchaseMode === "cart"
      ),
    }),
  );
  return Response.json(
    { products, rates },
    { headers: { "Cache-Control": "public, max-age=30, s-maxage=90" } },
  );
}
