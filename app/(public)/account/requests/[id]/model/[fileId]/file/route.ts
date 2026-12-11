import { isModelFileName } from "@/features/bazis/model-file";
import { hasDatabaseUrl } from "@/lib/db";
import { getAccountRequests, getAccountUser } from "@/lib/server/account-data";
import { requestModelFileResponse } from "@/lib/server/request-model-file";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Файл 3D-модели из заявки клиента. Заявку и файл берём только из списка
// заявок самого клиента.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; fileId: string }> },
) {
  const { id, fileId } = await params;
  const user = hasDatabaseUrl() ? await getAccountUser() : null;
  const request = user
    ? (await getAccountRequests(user.id)).find((item) => item.id === id)
    : undefined;
  const file = request?.files.find((item) => item.id === fileId);

  if (!file || !isModelFileName(file.fileName)) {
    return new Response("Модель не найдена.", { status: 404 });
  }

  return requestModelFileResponse(file);
}
