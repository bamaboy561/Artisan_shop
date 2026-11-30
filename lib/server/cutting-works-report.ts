import "server-only";

import { OrderStatus, RequestStatus, RequestType } from "@/generated/prisma";
import { parseCuttingLaborPrice } from "@/features/cutting/labor-price";
import {
  buildCuttingQuote,
  parseCuttingExtras,
  parseCuttingExtrasPrice,
} from "@/features/cutting/quote";
import {
  otherWorks,
  parseSiteCuttingPrices,
  type OtherWorkPriceKey,
} from "@/features/cutting/site-prices";
import {
  buildCuttingWorksReport,
  type CuttingPaymentState,
  type CuttingReportRequest,
} from "@/features/cutting/works-report";
import { productionDateBounds } from "@/features/production/queue";
import { getDb, hasDatabaseUrl } from "@/lib/db";
import { siteCuttingPricesKey } from "@/lib/server/cutting-pricing";

// Оплачен ли заказ, через который клиент платит за распил.
const paidStatuses = new Set<OrderStatus>([
  OrderStatus.PAID,
  OrderStatus.IN_PRODUCTION,
  OrderStatus.READY_FOR_PICKUP,
  OrderStatus.SHIPPED,
  OrderStatus.COMPLETED,
]);

const maxRequests = 5000;

export async function getCuttingWorksReport(from: string, to: string) {
  if (!hasDatabaseUrl()) return null;
  const db = getDb();
  const requests = await db.request.findMany({
    where: {
      type: RequestType.CUTTING_SERVICE,
      status: { not: RequestStatus.CANCELED },
      createdAt: productionDateBounds(from, to),
    },
    orderBy: { createdAt: "desc" },
    take: maxRequests,
    select: {
      id: true,
      number: true,
      contactName: true,
      createdAt: true,
      quotedTotal: true,
      cuttingSheetCount: true,
      cuttingEdgeMeters: true,
      edgeOption: true,
      linkedOrders: { select: { status: true } },
    },
  });
  const ids = requests.map((request) => request.id);
  const settings = ids.length
    ? await db.siteSetting.findMany({
        where: {
          key: {
            in: [
              siteCuttingPricesKey,
              ...ids.map((id) => `cutting:labor-price:request:${id}`),
              ...ids.map((id) => `cutting:extras:request:${id}`),
            ],
          },
        },
        select: { key: true, value: true },
      })
    : [];
  const byKey = new Map(settings.map((row) => [row.key, row.value]));
  // Старые снимки прайса без цен присадки — как в счёте заявки: по
  // текущим ценам сайта.
  const site = parseSiteCuttingPrices(byKey.get(siteCuttingPricesKey));
  const currentExtras = {
    drilling: site.drilling,
    milling: site.milling,
    bevel: site.bevel,
    groove: site.groove,
    ...(Object.fromEntries(
      otherWorks.map((work) => [work.price, site[work.price]]),
    ) as Record<OtherWorkPriceKey, number>),
  };

  const items: CuttingReportRequest[] = requests.map((request) => {
    const snapshot = byKey.get(`cutting:labor-price:request:${request.id}`);
    const labor = parseCuttingLaborPrice(snapshot);
    const extras = parseCuttingExtras(
      byKey.get(`cutting:extras:request:${request.id}`),
    );
    let quote = null;
    if (labor) {
      const extrasPrice =
        snapshot && typeof snapshot === "object" && "drilling" in snapshot
          ? parseCuttingExtrasPrice(snapshot)
          : currentExtras;
      try {
        quote = buildCuttingQuote(
          { ...labor, ...extrasPrice },
          request,
          extras,
        );
      } catch {
        quote = null;
      }
    }
    const payment: CuttingPaymentState =
      request.linkedOrders.length === 0
        ? "no-order"
        : request.linkedOrders.some((order) => paidStatuses.has(order.status))
          ? "paid"
          : "unpaid";
    return {
      id: request.id,
      number: request.number ?? request.id.slice(0, 8).toUpperCase(),
      contactName: request.contactName,
      createdAt: request.createdAt,
      quotedTotal: request.quotedTotal,
      quote,
      payment,
    };
  });

  return {
    report: buildCuttingWorksReport(items),
    truncated: requests.length >= maxRequests,
  };
}
