import type { Prisma, PrismaClient } from "@/generated/prisma";
import {
  full,
  none,
  keys,
  labels,
  type Employee,
  type Grant,
  type Right,
  type Rights,
} from "./rights";
type DB = Prisma.TransactionClient;
const prefix = "products:permissions:";
const scope = {
  isActive: true,
  deletedAt: null,
  role: {
    code: {
      in: ["SUPER_ADMIN", "ADMIN", "MANAGER"] as (
        | "SUPER_ADMIN"
        | "ADMIN"
        | "MANAGER"
      )[],
    },
  },
};
const valid = (value: unknown): value is Rights =>
  !!value &&
  typeof value === "object" &&
  Object.keys(value).length === keys.length &&
  keys.every((k) => typeof (value as Rights)[k] === "boolean");
function parse(value: unknown) {
  const v = value as Grant | null;
  return v && valid(v.rights) && typeof v.version === "string"
    ? { rights: v.rights, version: v.version }
    : { rights: none, version: "" };
}
export async function permissions(db: DB, id: string) {
  if (!id) throw new Error("Не указан сотрудник");
  const user = await db.user.findFirst({
    where: { ...scope, id },
    select: { role: { select: { code: true } } },
  });
  if (!user) throw new Error("Нет доступа к каталогу");
  const owner = user.role.code === "SUPER_ADMIN";
  const rights = owner
    ? full
    : parse(
        (await db.siteSetting.findUnique({ where: { key: prefix + id } }))
          ?.value,
      ).rights;
  return { owner, rights };
}
export class Denied extends Error {}
export function check(rights: Rights, ...needs: Right[]) {
  const missing = needs.find((k) => !rights[k]);
  if (missing)
    throw new Denied(
      "Нет права «" + labels[missing] + "». Обратитесь к супер-администратору.",
    );
}
export async function allowed(db: DB, id: string, ...needs: Right[]) {
  const { rights } = await permissions(db, id);
  return needs.every((k) => rights[k]);
}
export async function employees(db: DB, actor: string): Promise<Employee[]> {
  if (!(await permissions(db, actor)).owner)
    throw new Denied("Управлять правами может только супер-администратор");
  const users = await db.user.findMany({
    where: scope,
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      role: { select: { code: true } },
    },
    orderBy: [{ firstName: "asc" }, { email: "asc" }],
  });
  const settings = new Map(
    (
      await db.siteSetting.findMany({ where: { key: { startsWith: prefix } } })
    ).map((s) => [s.key, s.value]),
  );
  return users.map((u) => ({
    id: u.id,
    name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email,
    email: u.email,
    role: u.role.code,
    ...(u.role.code === "SUPER_ADMIN"
      ? { rights: full, version: "" }
      : parse(settings.get(prefix + u.id))),
  }));
}
export async function grant(db: PrismaClient, actor: string, cmd: Grant) {
  try {
    if (
      !cmd ||
      typeof cmd.id !== "string" ||
      !cmd.id ||
      typeof cmd.version !== "string" ||
      !valid(cmd.rights)
    )
      return { error: "Проверьте настройки прав" };
    return await db.$transaction(
      async (tx) => {
        if (!(await permissions(tx, actor)).owner)
          return { error: "Нет доступа к настройке прав" };
        const target = await tx.user.findFirst({
          where: { ...scope, id: cmd.id },
          select: { role: { select: { code: true } } },
        });
        if (!target || target.role.code === "SUPER_ADMIN")
          return { error: "Нельзя изменить права этой учётной записи" };
        const key = prefix + cmd.id;
        const current = await tx.siteSetting.findUnique({ where: { key } });
        if (parse(current?.value).version !== cmd.version)
          return {
            error: "Другой администратор уже изменил права. Обновите страницу.",
          };
        const version = crypto.randomUUID();
        const value = {
          rights: cmd.rights,
          version,
          actor,
          at: new Date().toISOString(),
        };
        if (current)
          await tx.siteSetting.update({ where: { key }, data: { value } });
        else await tx.siteSetting.create({ data: { key, value } });
        return { version, error: "" };
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return { error: "Права не сохранены. Обновите страницу и повторите." };
  }
}
