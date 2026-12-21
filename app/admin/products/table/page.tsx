import { permissions } from "@/features/admin/product-table/rights-store";
import type { Group } from "@/features/admin/product-table/bulk";
import { requireAdminSession } from "@/lib/auth/dal";
import { canAccessGeneralAdmin } from "@/lib/auth/roles";
import { getDb } from "@/lib/db";
import { isLocalFileStorage } from "@/lib/server/file-storage";
import Table from "@/features/admin/product-table/table";
import { readTable, saveTable } from "@/features/admin/product-table/store";
import type { Update } from "@/features/admin/product-table/model";
import { revalidatePath } from "next/cache";
async function access() {
  const user = await requireAdminSession(
    "/login?next=/admin/products/table",
    "/admin/products",
  );
  if (!canAccessGeneralAdmin(user.roleCode)) throw new Error("Нет доступа");
  return user.userId;
}
async function save(patches: Update[] | Group) {
  "use server";
  const actor = await access();
  const result = await saveTable(getDb(), patches, actor);
  if (result.saved.length) revalidatePath("/", "layout");
  return result;
}
export default async function TablePage() {
  const accessInfo = await permissions(getDb(), await access());
  return (
    <Table
      {...accessInfo}
      {...await readTable(getDb())}
      save={save}
      disk={isLocalFileStorage()}
    />
  );
}
