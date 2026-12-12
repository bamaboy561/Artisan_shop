"use server";

import { revalidatePath } from "next/cache";

import { requireAdminSession } from "@/lib/auth/dal";
import { canAccessGeneralAdmin } from "@/lib/auth/roles";
import { hasDatabaseUrl } from "@/lib/db";
import { saveRequestRevisionsEnabled } from "@/lib/server/request-revisions-settings";

// «Ревизии заявок на распил» в разделе «Контент сайта».
export async function saveRequestRevisionsAction(formData: FormData) {
  const session = await requireAdminSession(
    "/login?next=/admin/content",
    "/admin/content",
  );
  if (!canAccessGeneralAdmin(session.roleCode) || !hasDatabaseUrl()) return;
  await saveRequestRevisionsEnabled(formData.get("enabled") === "on");
  revalidatePath("/admin/content");
  revalidatePath("/admin/cutting");
}
