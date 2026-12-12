import "server-only";

import { getDb } from "@/lib/db";
import {
  CONSTRUCTOR_PROJECT_LIMIT,
  type ConstructorProjectPayload,
} from "@/features/constructor/project-data";

export type ConstructorProjectRow = {
  id: string;
  name: string;
  product: string;
  summary: string | null;
  createdAt: Date;
  updatedAt: Date;
};

// Проекты конструктора одного клиента: новые сверху, без самих данных.
export async function listConstructorProjects(
  userId: string,
): Promise<ConstructorProjectRow[]> {
  return getDb().constructorProject.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: CONSTRUCTOR_PROJECT_LIMIT,
    select: {
      id: true,
      name: true,
      product: true,
      summary: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

// Проект для открытия в конструкторе: только свой.
export async function getConstructorProject(userId: string, id: string) {
  const project = await getDb().constructorProject.findFirst({
    where: { id, userId },
    select: { id: true, name: true, product: true, data: true },
  });
  if (!project) return null;
  return {
    id: project.id,
    name: project.name,
    data: project.data as unknown as ConstructorProjectPayload,
  };
}

export async function saveConstructorProject(
  userId: string,
  input: {
    id?: string | null;
    name: string;
    summary: string;
    payload: ConstructorProjectPayload;
  },
): Promise<{ id: string } | { error: string }> {
  const db = getDb();
  const data = {
    name: input.name,
    summary: input.summary,
    product: input.payload.product,
    data: input.payload as unknown as object,
  };
  if (input.id) {
    const updated = await db.constructorProject.updateMany({
      where: { id: input.id, userId },
      data,
    });
    if (updated.count > 0) return { id: input.id };
  }
  const count = await db.constructorProject.count({ where: { userId } });
  if (count >= CONSTRUCTOR_PROJECT_LIMIT) {
    return {
      error: `В кабинете уже ${CONSTRUCTOR_PROJECT_LIMIT} проектов: удалите ненужные и сохраните снова.`,
    };
  }
  const created = await db.constructorProject.create({
    data: { ...data, userId },
    select: { id: true },
  });
  return created;
}

export async function duplicateConstructorProject(userId: string, id: string) {
  const db = getDb();
  const source = await db.constructorProject.findFirst({
    where: { id, userId },
  });
  if (!source) return null;
  const count = await db.constructorProject.count({ where: { userId } });
  if (count >= CONSTRUCTOR_PROJECT_LIMIT) return null;
  return db.constructorProject.create({
    data: {
      userId,
      name: `${source.name} (копия)`.slice(0, 120),
      product: source.product,
      summary: source.summary,
      data: source.data as object,
    },
    select: { id: true },
  });
}

export async function deleteConstructorProject(userId: string, id: string) {
  await getDb().constructorProject.deleteMany({ where: { id, userId } });
}
