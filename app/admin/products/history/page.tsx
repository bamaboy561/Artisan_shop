import { permissions } from "@/features/admin/product-table/rights-store";
import { requireAdminSession } from "@/lib/auth/dal";
import { canAccessGeneralAdmin } from "@/lib/auth/roles";
import { getDb } from "@/lib/db";
import { revalidatePath } from "next/cache";
import {
  history,
  undoChange,
  type RequestLog,
  type Undo,
} from "@/features/admin/product-table/history-store";
import ProductHistory from "@/features/admin/product-table/history";
async function access() {
  const user = await requireAdminSession(
    "/login?next=/admin/products/history",
    "/admin/products",
  );
  if (!canAccessGeneralAdmin(user.roleCode)) throw new Error("Нет доступа");
  return user.userId;
}
async function load(v: RequestLog) {
  "use server";
  await access();
  return history(getDb(), v);
}
async function undo(cmd: Undo) {
  "use server";
  const result = await undoChange(getDb(), await access(), cmd);
  if (!result.error) revalidatePath("/", "layout");
  return result;
}
export default async function Page() {
  const initial = await load({ page: 0, q: "", batch: "", offset: 0 });
  return (
    <ProductHistory
      rights={(await permissions(getDb(), await access())).rights}
      initial={initial}
      load={load}
      undo={undo}
    />
  );
}
