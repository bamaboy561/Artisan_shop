import { requireAdminSession } from "@/lib/auth/dal";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { employees, grant } from "@/features/admin/product-table/rights-store";
import type { Grant } from "@/features/admin/product-table/rights";
import Editor from "@/features/admin/product-table/rights-editor";
async function owner() {
  const user = await requireAdminSession(
    "/login?next=/admin/products/permissions",
    "/admin/products",
  );
  if (user.roleCode !== "SUPER_ADMIN") redirect("/admin/products/table");
  return user.userId;
}
async function save(cmd: Grant) {
  "use server";
  return grant(getDb(), await owner(), cmd);
}
export default async function Page() {
  return (
    <Editor initial={await employees(getDb(), await owner())} save={save} />
  );
}
