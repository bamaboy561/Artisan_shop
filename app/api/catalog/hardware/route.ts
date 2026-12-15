import { getPublicHardwareList } from "@/lib/server/catalog-public";

// Список фурнитуры сайта для поиска в окне присадки калькулятора.
export async function GET() {
  const products = await getPublicHardwareList();
  return Response.json(
    { products },
    { headers: { "Cache-Control": "public, max-age=600" } },
  );
}
