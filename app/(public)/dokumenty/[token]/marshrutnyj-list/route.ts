import { readRequestDocsToken } from "@/lib/server/request-docs-token";
import {
  getClientRouteSheet,
  renderClientRouteSheetPdf,
} from "@/lib/server/route-sheet-pdf";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ token: string }> };

// Маршрутный лист распила в PDF по ссылке, которую менеджер отправил
// клиенту. Ссылка подписана и сама истекает (см. request-docs-token).
export async function GET(request: Request, context: Ctx) {
  const { token } = await context.params;
  const payload = readRequestDocsToken(decodeURIComponent(token));

  if (!payload?.withRouteSheet) {
    return new Response("Ссылка устарела или неверна.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const sheet = await getClientRouteSheet(payload.requestId);

  if (!sheet) {
    return new Response("Заявка не найдена.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const pdf = await renderClientRouteSheetPdf(sheet);
  const download = new URL(request.url).searchParams.has("download");
  const asciiName = `marshrutnyj-list-${sheet.number.replace(/[^\w-]/g, "")}.pdf`;

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(sheet.fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
