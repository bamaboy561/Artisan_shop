import { getConstructorDecors } from "@/lib/server/constructor-decors";
export async function GET() {
  const rows = (await getConstructorDecors()).filter(
    (x) => x.slug && x.thickness > 0,
  );
  if (!rows.length) return Response.json({ failed: true }, { status: 503 });
  return Response.json(
    { rows, updated: Date.now(), failed: false, syncing: false },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } },
  );
}
