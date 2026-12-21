import type { Prisma, PrismaClient } from "@/generated/prisma";
export function tag(
  tx: Prisma.TransactionClient,
  user: string,
  source: string,
  batch = crypto.randomUUID() as string,
) {
  return tx.$queryRaw`SELECT set_config('artisan.actor',${user},true), set_config('artisan.origin',${source},true),set_config('artisan.batch',${batch},true)`;
}
export async function recorded<T>(
  db: PrismaClient,
  user: string,
  source: string,
  action: Prisma.PrismaPromise<T>,
  batch?: string,
) {
  const [, result] = await db.$transaction([
    tag(db, user, source, batch),
    action,
  ]);
  return result;
}
