import { isModelFileName } from "@/features/bazis/model-file";
import { requireAdminSession } from "@/lib/auth/dal";
import { canAccessRequestType } from "@/lib/auth/roles";
import { getRequestDetailById } from "@/lib/server/request-inbox";
import { requestModelFileResponse } from "@/lib/server/request-model-file";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Файл 3D-модели (SketchUp, PRO100) из заявки для макета в админке.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; fileId: string }> },
) {
  const { id, fileId } = await params;
  const session = await requireAdminSession(
    "/login?next=/admin/requests",
    `/admin/requests/${id}/model/${fileId}`,
  );
  const request = await getRequestDetailById(id);
  const file = request?.files.find((item) => item.id === fileId);

  if (
    !request ||
    !file ||
    !isModelFileName(file.fileName) ||
    !canAccessRequestType(session.roleCode, request.type)
  ) {
    return new Response("Модель не найдена.", { status: 404 });
  }

  return requestModelFileResponse(file);
}
