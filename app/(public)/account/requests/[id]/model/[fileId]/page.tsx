import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { RequestModelView } from "@/components/bazis/request-model-view";
import { isModelFileName } from "@/features/bazis/model-file";
import { hasDatabaseUrl } from "@/lib/db";
import { getAccountRequests, getAccountUser } from "@/lib/server/account-data";

export const dynamic = "force-dynamic";

type AccountModelPageProps = {
  params: Promise<{ id: string; fileId: string }>;
};

// Макет 3D-модели (SketchUp, PRO100), которую клиент приложил к своей
// заявке. Заявку и файл берём только из списка заявок самого клиента.
export default async function AccountModelPage({
  params,
}: AccountModelPageProps) {
  const { id, fileId } = await params;

  if (!hasDatabaseUrl()) {
    notFound();
  }

  const user = await getAccountUser();

  if (!user) {
    return null;
  }

  const request = (await getAccountRequests(user.id)).find(
    (item) => item.id === id,
  );
  const file = request?.files.find((item) => item.id === fileId);

  if (!request || !file || !isModelFileName(file.fileName)) {
    notFound();
  }

  return (
    <div className="grid gap-5">
      <Link
        href="/account/requests"
        className="inline-flex items-center gap-2 text-sm text-[var(--muted)] hover:text-[var(--foreground)]"
      >
        <ArrowLeft className="size-4" /> Мои заявки
      </Link>
      <div>
        <p className="text-xs font-semibold tracking-[0.14em] text-[var(--accent)] uppercase">
          Заявка {request.number ?? request.id.slice(0, 8)}
        </p>
        <h1 className="mt-1 text-2xl leading-tight font-semibold break-words text-[var(--foreground)] sm:text-3xl">
          {file.fileName}
        </h1>
      </div>
      <RequestModelView
        src={`/account/requests/${request.id}/model/${file.id}/file`}
        fileName={file.fileName}
      />
    </div>
  );
}
