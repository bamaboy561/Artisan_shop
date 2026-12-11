import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { RequestModelView } from "@/components/bazis/request-model-view";
import { isModelFileName } from "@/features/bazis/model-file";
import { requireAdminSession } from "@/lib/auth/dal";
import { canAccessRequestType } from "@/lib/auth/roles";
import { getRequestDetailById } from "@/lib/server/request-inbox";

export const dynamic = "force-dynamic";

type ModelPageProps = {
  params: Promise<{ id: string; fileId: string }>;
};

// 3D-модель из SketchUp или PRO100 в заявке: макет и список деталей.
export default async function RequestModelPage({ params }: ModelPageProps) {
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
    notFound();
  }

  const requestNumber = request.number ?? request.id.slice(0, 8).toUpperCase();
  const fileHref = `/admin/requests/${request.id}/model/${file.id}/file`;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/admin/requests/${request.id}`}
          className="inline-flex h-10 items-center gap-2 border border-[color:var(--line-strong)] px-4 text-sm font-medium transition hover:border-[color:var(--foreground)]"
        >
          <ArrowLeft className="size-4" />К заявке
        </Link>
        <a
          href={fileHref}
          download={file.fileName}
          className="inline-flex h-10 items-center justify-center border border-[color:var(--line-strong)] px-4 text-sm font-medium transition hover:border-[color:var(--accent)] hover:text-[var(--accent)]"
        >
          Скачать файл модели
        </a>
      </div>
      <div>
        <p className="text-xs font-semibold text-[var(--accent)]">
          Заявка {requestNumber} · {request.contactName}
        </p>
        <h1 className="mt-1 text-2xl leading-tight font-semibold break-words text-[var(--foreground)]">
          {file.fileName}
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Модель из SketchUp, PRO100 или другой программы. Размеры деталей взяты
          из модели; кромки и присадки в таких файлах нет.
        </p>
      </div>
      <RequestModelView src={fileHref} fileName={file.fileName} />
    </div>
  );
}
