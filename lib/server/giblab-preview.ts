import "server-only";
import { createHash } from "node:crypto";
import { getDb, hasDatabaseUrl } from "@/lib/db";
import { CuttingStage, RequestStatus, RequestType } from "@/generated/prisma";
import { getGibLabOrderSettings } from "@/lib/server/giblab-orders";
import {
  readWorkshopPreview,
  canPreviewProject,
} from "@/features/production/giblab-preview";
import type { GibLabProjectSummary } from "@/features/production/giblab-project-read";

async function eligible(id: string) {
  const settings = await getGibLabOrderSettings();
  if (!settings.enabled || !settings.preview) return null;
  const row = await getDb().productionGibLabOrder.findUnique({
    where: { requestId: id },
  });
  if (
    !row ||
    !canPreviewProject(
      row.root ?? settings.root,
      row.queuedAt.toISOString(),
      row.queuedAt,
      row.status,
    )
  )
    return null;
  const request = await getDb().request.findFirst({
    where: {
      id,
      type: RequestType.CUTTING_SERVICE,
      status: { notIn: [RequestStatus.CANCELED, RequestStatus.COMPLETED] },
      NOT: { snapshot: { is: { supersededByRequestId: { not: null } } } },
      OR: [{ cuttingStage: null }, { cuttingStage: CuttingStage.ACCEPTED }],
    },
    select: { number: true },
  });
  return request ? { row, number: request.number } : null;
}

export async function acceptPreview(req: Request) {
  const id = req.headers.get("x-artisan-request") ?? "";
  const revision = req.headers.get("x-artisan-revision");
  const modifiedAt = new Date(req.headers.get("x-artisan-modified") ?? "");
  const size = Number(req.headers.get("content-length"));
  if (
    !id ||
    id.length > 64 ||
    !revision ||
    !Number.isSafeInteger(size) ||
    size < 1 ||
    size > 4194304 ||
    !Number.isFinite(modifiedAt.getTime()) ||
    modifiedAt.getTime() > Date.now() + 300000
  )
    return Response.json({ ok: false }, { status: 400 });
  const data = await eligible(id);
  if (!data || revision !== data.row.queuedAt.toISOString())
    return Response.json({ ok: false }, { status: 409 });
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length !== size)
    return Response.json({ ok: false }, { status: 400 });
  const digest = createHash("sha256").update(bytes).digest("hex");
  const summary = readWorkshopPreview(bytes, data.number);
  if (!summary) return Response.json({ ok: false, reason: "no-matching-map" });
  const db = getDb();
  // Only the linked delivery can own a draft. Duplicate reports never overwrite newer edits.
  const changed =
    await db.$executeRaw`INSERT INTO "GibLabPreview" ("requestId","modifiedAt","digest","summary","receivedAt")
 SELECT "requestId",${modifiedAt},${digest},${JSON.stringify(summary)}::jsonb,NOW()
 FROM "ProductionGibLabOrder" WHERE "requestId"=${id} AND "queuedAt"=${data.row.queuedAt} AND "status" IN ('written','exists')
 ON CONFLICT ("requestId") DO UPDATE SET "modifiedAt"=excluded."modifiedAt","digest"=excluded."digest","summary"=excluded."summary","receivedAt"=NOW()
 WHERE "GibLabPreview"."modifiedAt"<excluded."modifiedAt"`;
  return Response.json({ ok: true, changed: changed > 0 });
}
export async function getWorkshopPreview(id: string) {
  if (!hasDatabaseUrl()) return null;
  const data = await eligible(id);
  if (!data) return null;
  const saved = await getDb().gibLabPreview.findUnique({
    where: { requestId: id },
  });
  return saved
    ? {
        digest: saved.digest,
        summary: saved.summary as unknown as GibLabProjectSummary,
        modifiedAt: saved.modifiedAt,
        fileName: data.row.fileName,
      }
    : null;
}
