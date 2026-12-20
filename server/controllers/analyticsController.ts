import { Response } from "express";
import { prisma } from "../config/prisma.js";
import { AuthenticatedRequest } from "../middleware/auth.js";
import {
  countNeonMerchants,
  findNeonUsersByIds,
} from "../services/neonUser.js";

const getMerchantStore = (merchantId: string) =>
  prisma.stores.findFirst({ where: { merchant_id: merchantId } });

export const getMerchantAnalytics = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const store = await getMerchantStore(req.user!.id);
    if (!store) {
      res.status(404).json({ success: false, message: "Store not found" });
      return;
    }

    const sid = store.id;
    const [
      totalOrders,
      paidAgg,
      pendingOrders,
      deliveredOrders,
      totalProducts,
      lowStockCount,
      recentOrders,
    ] = await Promise.all([
      prisma.orders.count({ where: { store_id: sid } }),
      prisma.orders.aggregate({
        where: { store_id: sid, payment_status: "paid" },
        _sum: { total: true },
        _avg: { total: true },
      }),
      prisma.orders.count({ where: { store_id: sid, order_status: "placed" } }),
      prisma.orders.count({
        where: { store_id: sid, order_status: "delivered" },
      }),
      prisma.products.count({ where: { store_id: sid } }),
      prisma.products.count({ where: { store_id: sid, stock: { lte: 5 } } }),
      prisma.orders.findMany({
        where: { store_id: sid },
        orderBy: { created_at: "desc" },
        take: 5,
        select: {
          id: true,
          order_number: true,
          customer_name: true,
          customer_email: true,
          total: true,
          order_status: true,
          payment_status: true,
          created_at: true,
        },
      }),
    ]);
    const totalRevenue = Number(paidAgg._sum.total) || 0;
    const avgOrderValue = Number(paidAgg._avg.total) || 0;

    res.json({
      success: true,
      analytics: {
        totalRevenue,
        totalOrders,
        avgOrderValue,
        pendingOrders,
        deliveredOrders,
        totalProducts,
        lowStockCount,
        recentOrders,
      },
    });
  } catch (error: any) {
    console.error("getMerchantAnalytics error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch merchant analytics",
    });
  }
};

export const getPlatformAnalytics = async (
  _req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const [
      totalStores,
      activeStores,
      suspendedStores,
      totalMerchants,
      totalOrders,
      paidAgg,
      rankedStores,
    ] = await Promise.all([
      prisma.stores.count(),
      prisma.stores.count({ where: { status: "active" } }),
      prisma.stores.count({ where: { status: "suspended" } }),
      countNeonMerchants(),
      prisma.orders.count(),
      prisma.orders.aggregate({
        where: { payment_status: "paid" },
        _sum: { total: true },
      }),
      prisma.$queryRaw<Array<{ id: number; revenue: string }>>`
        SELECT stores.id,
          COALESCE(SUM(orders.total) FILTER (WHERE orders.payment_status = 'paid'), 0)::text AS revenue
        FROM stores
        LEFT JOIN orders ON orders.store_id = stores.id
        GROUP BY stores.id
        ORDER BY COALESCE(SUM(orders.total) FILTER (WHERE orders.payment_status = 'paid'), 0) DESC, stores.id ASC
        LIMIT 5
      `,
    ]);
    const storesWithStats = await prisma.stores.findMany({
      where: { id: { in: rankedStores.map((store) => store.id) } },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        merchant_id: true,
        _count: { select: { orders: true } },
      },
    });
    const merchantIds = storesWithStats
      .map((s) => s.merchant_id)
      .filter(Boolean) as string[];
    const userMap = await findNeonUsersByIds(merchantIds);
    const storesById = new Map(
      storesWithStats.map((store) => [store.id, store]),
    );

    const topStores = rankedStores.flatMap(({ id, revenue }) => {
      const store = storesById.get(id);
      if (!store) return [];
      return [
        {
          id: store.id,
          name: store.name,
          slug: store.slug,
          status: store.status,
          merchant_name:
            (store.merchant_id && userMap[store.merchant_id]?.name) ||
            "Unknown",
          order_count: store._count.orders,
          revenue: Number(revenue),
        },
      ];
    });

    res.json({
      success: true,
      analytics: {
        totalStores,
        activeStores,
        suspendedStores,
        totalMerchants,
        totalOrders,
        totalRevenue: Number(paidAgg._sum.total) || 0,
        topStores,
      },
    });
  } catch (error: any) {
    console.error("getPlatformAnalytics error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch platform analytics",
    });
  }
};
