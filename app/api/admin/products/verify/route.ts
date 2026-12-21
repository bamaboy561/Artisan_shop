import { getOptionalSession } from "@/lib/auth/dal";
import { canAccessGeneralAdmin } from "@/lib/auth/roles";
import { lookup, validSku } from "@/features/admin/manufacturer/lookup";
export async function POST(request: Request) {
  const session = await getOptionalSession();
  if (!session?.userId || !canAccessGeneralAdmin(session.roleCode))
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 415 });
  const data = await request.json().catch(() => null);
  const sku =
    typeof data?.sku === "string" ? data.sku.trim().toUpperCase() : "";
  if (!validSku(sku)) return Response.json({ error: "SKU" }, { status: 400 });
  return Response.json(await lookup(sku), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
