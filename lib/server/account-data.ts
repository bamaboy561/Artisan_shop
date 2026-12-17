import {
  OrderStatus,
  RequestFileKind,
  RequestStatus,
} from "@/generated/prisma";
import { getEffectiveProductPrice } from "@/features/catalog/bundle-pricing";

import { verifySession } from "@/lib/auth/dal";
import { getDb } from "@/lib/db";
import {
  getCustomerOrderWhere,
  type CustomerOrderIdentity,
} from "@/lib/server/customer-order-scope";
import { attachGuestSubmissionsByPhone } from "@/lib/server/guest-client-link";
import { getClientOperationEvents } from "@/lib/server/operation-events";
import { ensureProductBundleItemsTable } from "@/lib/server/product-bundle-schema";

const activeOrderStatuses = [
  OrderStatus.NEW,
  OrderStatus.RESERVED,
  OrderStatus.CONFIRMED,
  OrderStatus.PAID,
  OrderStatus.IN_PRODUCTION,
  OrderStatus.READY_FOR_PICKUP,
  OrderStatus.SHIPPED,
];

const activeRequestStatuses = [
  RequestStatus.NEW,
  RequestStatus.IN_REVIEW,
  RequestStatus.QUOTE_SENT,
  RequestStatus.WAITING_FOR_CLIENT,
  RequestStatus.IN_PROGRESS,
];

export async function getAccountUser() {
  const db = getDb();
  const session = await verifySession("/login?next=/account");
  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      verifiedPhone: true,
      companyName: true,
      telegramUsername: true,
      telegramLinkedAt: true,
      telegramNotifyOrders: true,
      telegramNotifyRequests: true,
      telegramNotifyLoyalty: true,
      telegramNotifyPromotions: true,
      loyaltyTier: true,
      plateMaterialLoyaltyTier: true,
      fittingsLoyaltyTier: true,
      loyaltyPointsBalance: true,
      loyaltyPointsLifetime: true,
      personalDiscountPercent: true,
      role: {
        select: {
          code: true,
          name: true,
        },
      },
    },
  });
  // Заявки и заказы, отправленные без входа с его почтой или проверенным
  // номером, — в кабинет.
  if (user) await attachGuestSubmissionsByPhone(user);
  return user;
}

export async function getAccountSummary(user: CustomerOrderIdentity) {
  const db = getDb();
  const orderWhere = getCustomerOrderWhere(user);

  const [
    ordersCount,
    activeOrdersCount,
    requestsCount,
    activeRequestsCount,
    favoritesCount,
    recentOrders,
    recentRequests,
    recentTransactions,
    activeOrders,
    activeRequests,
  ] = await Promise.all([
    db.order.count({ where: orderWhere }),
    db.order.count({
      where: {
        AND: [
          orderWhere,
          {
            status: {
              in: activeOrderStatuses,
            },
          },
        ],
      },
    }),
    db.request.count({ where: { userId: user.id } }),
    db.request.count({
      where: {
        userId: user.id,
        status: {
          in: activeRequestStatuses,
        },
      },
    }),
    db.favorite.count({ where: { userId: user.id } }),
    db.order.findMany({
      where: orderWhere,
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        number: true,
        status: true,
        total: true,
        createdAt: true,
      },
    }),
    db.request.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        number: true,
        type: true,
        status: true,
        createdAt: true,
      },
    }),
    db.loyaltyTransaction.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        type: true,
        points: true,
        balanceAfter: true,
        title: true,
        description: true,
        createdAt: true,
        order: {
          select: {
            number: true,
          },
        },
      },
    }),
    // То, зачем клиент чаще всего открывает кабинет: «где мой заказ».
    db.order.findMany({
      where: { AND: [orderWhere, { status: { in: activeOrderStatuses } }] },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: {
        id: true,
        number: true,
        status: true,
        total: true,
        productionDueAt: true,
        readyAt: true,
        createdAt: true,
      },
    }),
    db.request.findMany({
      where: { userId: user.id, status: { in: activeRequestStatuses } },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: {
        id: true,
        number: true,
        type: true,
        status: true,
        quotedTotal: true,
        cuttingStage: true,
        cuttingPickupCell: true,
        cuttingStageUpdatedAt: true,
        productionPlan: { select: { dueDate: true } },
        createdAt: true,
      },
    }),
  ]);

  return {
    ordersCount,
    activeOrdersCount,
    requestsCount,
    activeRequestsCount,
    favoritesCount,
    recentOrders,
    recentRequests,
    recentTransactions,
    activeOrders,
    activeRequests,
  };
}

export async function getAccountOrders(user: CustomerOrderIdentity) {
  const db = getDb();

  const orders = await db.order.findMany({
    where: getCustomerOrderWhere(user),
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      number: true,
      status: true,
      total: true,
      discountTotal: true,
      promotionDiscountTotal: true,
      loyaltyRedemptionTotal: true,
      appliedPromoCode: true,
      productionDueAt: true,
      readyAt: true,
      completedAt: true,
      fulfillmentComment: true,
      createdAt: true,
      updatedAt: true,
      deliveryMethod: {
        select: {
          name: true,
        },
      },
      items: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          quantity: true,
          unitPrice: true,
          discountAmount: true,
          total: true,
          snapshotName: true,
          snapshotSku: true,
          snapshotBrand: true,
        },
      },
      loyaltyTransactions: {
        select: {
          points: true,
        },
      },
      managerNotes: {
        where: {
          isVisibleToClient: true,
        },
        orderBy: { createdAt: "desc" },
        take: 3,
        select: {
          id: true,
          body: true,
          authorName: true,
          createdAt: true,
        },
      },
    },
  });

  const events = await getClientOperationEvents(
    "order",
    orders.map((order) => order.id),
  );

  return orders.map((order) => ({
    ...order,
    history: events.filter((event) => event.entityId === order.id),
  }));
}

export async function getAccountRequests(userId: string) {
  const db = getDb();

  const requests = await db.request.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      number: true,
      type: true,
      status: true,
      subject: true,
      quotedTotal: true,
      productionComment: true,
      cuttingSheetCount: true,
      cuttingEdgeMeters: true,
      edgeOption: true,
      cuttingStage: true,
      cuttingPickupCell: true,
      cuttingStageUpdatedAt: true,
      createdAt: true,
      manager: {
        select: {
          firstName: true,
          lastName: true,
          email: true,
        },
      },
      files: {
        where: {
          OR: [
            {
              kind: RequestFileKind.MANAGER_RESULT,
              isVisibleToClient: true,
            },
            {
              kind: RequestFileKind.CLIENT_UPLOAD,
              isVisibleToClient: true,
            },
          ],
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          kind: true,
          fileName: true,
          fileUrl: true,
          note: true,
          createdAt: true,
        },
      },
      managerNotes: {
        where: {
          isVisibleToClient: true,
        },
        orderBy: { createdAt: "desc" },
        take: 3,
        select: {
          id: true,
          body: true,
          authorName: true,
          createdAt: true,
        },
      },
    },
  });

  const events = await getClientOperationEvents(
    "request",
    requests.map((request) => request.id),
  );

  return requests.map((request) => ({
    ...request,
    history: events.filter((event) => event.entityId === request.id),
  }));
}

export async function getAccountFavorites(userId: string) {
  const db = getDb();
  await ensureProductBundleItemsTable(db);

  const favorites = await db.favorite.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      createdAt: true,
      product: {
        select: {
          id: true,
          slug: true,
          name: true,
          sku: true,
          price: true,
          bundleItems: {
            select: {
              quantity: true,
              componentProduct: {
                select: {
                  price: true,
                },
              },
            },
          },
          orderMode: true,
          brand: {
            select: {
              name: true,
            },
          },
        },
      },
    },
  });

  return favorites.map((favorite) => ({
    ...favorite,
    product: {
      ...favorite.product,
      price: getEffectiveProductPrice(favorite.product),
    },
  }));
}

// Файлы проектов клиента из всех его заявок: Базис, SketchUp/PRO100 и
// другие 3D-модели, проекты GibLab. Для раздела «Мои проекты».
const PROJECT_FILE = /\.(b3d|skp|obj|dae|3ds|fbx|glb|gltf|sto|project)$/i;
// Файл GibLab, который калькулятор сам прикладывает к заявке, — для цеха.
const AUTO_GIBLAB_FILE = /(^artisan-giblab-.*|-giblab)\.project$/i;

export async function getAccountProjectFiles(userId: string) {
  const requests = await getDb().request.findMany({
    where: {
      userId,
      files: {
        some: {
          kind: RequestFileKind.CLIENT_UPLOAD,
          isVisibleToClient: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      number: true,
      subject: true,
      status: true,
      createdAt: true,
      files: {
        where: {
          kind: RequestFileKind.CLIENT_UPLOAD,
          isVisibleToClient: true,
        },
        orderBy: { createdAt: "asc" },
        select: { id: true, fileName: true, fileUrl: true, createdAt: true },
      },
    },
  });

  return requests.flatMap((request) =>
    request.files
      .filter(
        (file) =>
          PROJECT_FILE.test(file.fileName) &&
          !AUTO_GIBLAB_FILE.test(file.fileName),
      )
      .map((file) => ({
        ...file,
        request: {
          id: request.id,
          number: request.number,
          subject: request.subject,
          status: request.status,
          createdAt: request.createdAt,
        },
      })),
  );
}
