"use server";

import { revalidatePath } from "next/cache";

import { verifySession } from "@/lib/auth/dal";
import { hasDatabaseUrl } from "@/lib/db";
import {
  deleteConstructorProject,
  duplicateConstructorProject,
} from "@/lib/server/constructor-projects";

function projectId(formData: FormData) {
  const value = formData.get("projectId");
  return typeof value === "string" && value.length <= 40 ? value : "";
}

export async function duplicateConstructorProjectAction(formData: FormData) {
  if (!hasDatabaseUrl()) return;
  const session = await verifySession("/login?next=/account/projects");
  const id = projectId(formData);
  if (id) await duplicateConstructorProject(session.userId, id);
  revalidatePath("/account/projects");
}

export async function deleteConstructorProjectAction(formData: FormData) {
  if (!hasDatabaseUrl()) return;
  const session = await verifySession("/login?next=/account/projects");
  const id = projectId(formData);
  if (id) await deleteConstructorProject(session.userId, id);
  revalidatePath("/account/projects");
}
