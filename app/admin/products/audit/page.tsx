import { requireAdminSession } from "@/lib/auth/dal";
import { canAccessGeneralAdmin } from "@/lib/auth/roles";
import { getDb } from "@/lib/db";
import {
  readCatalog,
  commitCatalog,
} from "@/features/admin/manufacturer/catalog-store";
import type { Command } from "@/features/admin/manufacturer/batch-types";
import BatchReview from "@/features/admin/manufacturer/batch-review";
import { revalidatePath } from "next/cache";
async function access() {
  const session = await requireAdminSession(
    "/login?next=/admin/products/audit",
    "/admin/products",
  );
  if (!canAccessGeneralAdmin(session.roleCode)) throw new Error("Нет доступа");
  return session;
}
async function commit(command: Command) {
  "use server";
  const user = await access();
  const result = await commitCatalog(getDb(), user.userId, command);
  if (!result.error) revalidatePath("/", "layout");
  return result;
}
export default async function AuditPage() {
  await access();
  const data = await readCatalog(getDb());
  return <BatchReview {...data} commit={commit} />;
}
