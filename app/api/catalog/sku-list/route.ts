import { getPublicProducts } from "@/lib/server/catalog-public";
export async function GET() {
  const products = await getPublicProducts();
  return Response.json(
    products.map((x) => ({
      sku: x.sku,
      name: x.name,
      slug: x.slug,
      image: x.image,
      price: x.price ?? 0,
      limit:
        x.inStock && x.purchaseMode === "cart" && x.price
          ? (x.stockQuantity ?? 999)
          : 0,
    })),
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
