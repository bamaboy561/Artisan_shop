"use server";

import { revalidatePath } from "next/cache";

import { requireAdminSession } from "@/lib/auth/dal";
import { canAccessGeneralAdmin } from "@/lib/auth/roles";
import { hasDatabaseUrl } from "@/lib/db";
import { saveConstructorOffersEnabled } from "@/lib/server/constructor-offer-settings";

// «Предложение клиенту мебельщика» в разделе «Контент сайта».
export async function saveConstructorOffersAction(formData: FormData) {
  const session = await requireAdminSession(
    "/login?next=/admin/content",
    "/admin/content",
  );
  if (!canAccessGeneralAdmin(session.roleCode) || !hasDatabaseUrl()) return;
  await saveConstructorOffersEnabled(formData.get("enabled") === "on");
  revalidatePath("/admin/content");
  revalidatePath("/konstruktor");
}
