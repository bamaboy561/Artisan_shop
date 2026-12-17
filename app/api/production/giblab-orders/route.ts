import {
  workshopInstance,
  claimWorkshop,
  workshopOwner,
} from "@/lib/server/workshop-lease";
import { acceptPreview } from "@/lib/server/giblab-preview";
import { isWatcherAuthorized } from "@/lib/server/machine-folders";
import {
  getGibLabOrderSettings,
  ackGibLabOrders,
  getPendingGibLabOrders,
  getWatchedGibLabOrders,
  parseGibLabOrderAcks,
} from "@/lib/server/giblab-orders";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

// Программа цеха: GET — какие заказы положить в папку проектов GibLab
// (содержимое в base64), POST — что получилось. Ключ тот же, что у папок.
async function guard(request: Request) {
  const auth = await isWatcherAuthorized(request);
  if (auth === "ok") return null;
  return Response.json(
    { ok: false },
    { status: auth === "unavailable" ? 503 : 401 },
  );
}

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  try {
    const settings = await getGibLabOrderSettings();
    const instance = workshopInstance(request);
    const shared = settings.enabled && settings.dual;
    const root64 = Buffer.from(settings.root).toString("base64");
    const standby = () =>
      Response.json({ ok: true, standby: true, orders: [], watch: [] });
    if (
      shared &&
      (!instance ||
        request.headers.get("x-artisan-share") !== root64 ||
        !(await claimWorkshop("projects", instance)))
    )
      return standby();
    const [orders, watch] = await Promise.all([
      getPendingGibLabOrders(),
      getWatchedGibLabOrders(),
    ]);
    if (shared && (await workshopOwner("projects")) !== instance)
      return standby();
    return Response.json({
      ok: true,
      orders: shared ? orders.filter((o) => o.root64 === root64) : orders,
      watch: shared ? watch.filter((o) => o.root64 === root64) : watch,
    });
  } catch (error) {
    console.error("[giblab-orders] pending failed", error);
    return Response.json({ ok: false, orders: [] }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const settings = await getGibLabOrderSettings();
  if (settings.dual) {
    const instance = workshopInstance(request);
    if (!instance || (await workshopOwner("projects")) !== instance)
      return Response.json({ ok: false, standby: true });
  }
  if (request.headers.has("x-artisan-revision")) return acceptPreview(request);
  let body: unknown;
  try {
    body = JSON.parse((await request.text()).replace(/^﻿/, ""));
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  await ackGibLabOrders(parseGibLabOrderAcks(body));
  return Response.json({ ok: true });
}
