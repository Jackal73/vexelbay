import { Request, Response } from "express";
import { AuthenticatedRequest } from "../middleware/auth.js";
import { prisma } from "../config/prisma.js";
import { randomBytes } from "crypto";

const generateOrderNumber = () =>
  `ORD-${Date.now().toString(36).toUpperCase()}-${randomBytes(5).toString("hex").toUpperCase()}`;
const generateReceiptToken = () => randomBytes(32).toString("hex");

const findStore = (where: { slug?: string; id?: number }) =>
  prisma.stores.findUnique({ where: where as any });

class CheckoutValidationError extends Error {}

const ORDER_STATUSES = new Set([
  "placed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
]);
const PAYMENT_STATUSES = new Set(["pending", "paid", "failed", "refunded"]);

export const createOrder = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const {
      storeSlug,
      storeId,
      items,
      customerName,
      customerEmail,
      customerPhone,
      shippingAddress,
    } = req.body;

    if (!Array.isArray(items) || !items.length) {
      res.status(400).json({ success: false, message: "Cart is empty" });
      return;
    }
    if (
      typeof customerName !== "string" ||
      !customerName.trim() ||
      typeof customerEmail !== "string" ||
      !customerEmail.trim() ||
      !shippingAddress
    ) {
      res.status(400).json({
        success: false,
        message: "Customer details and shipping address are required",
      });
      return;
    }

    const hasStoreId = storeId !== undefined && storeId !== null;
    const parsedStoreId = Number(storeId);
    if (
      hasStoreId &&
      ((typeof storeId !== "number" && typeof storeId !== "string") ||
        (typeof storeId === "string" && !storeId.trim()) ||
        !Number.isInteger(parsedStoreId) ||
        parsedStoreId <= 0)
    ) {
      res.status(400).json({ success: false, message: "Invalid store ID" });
      return;
    }

    const validatedItems: Array<{ item: any; qty: number }> = [];
    for (const item of items) {
      const quantity = item?.quantity;
      const qty = quantity === undefined ? 1 : Number(quantity);
      if (
        (quantity !== undefined &&
          typeof quantity !== "number" &&
          typeof quantity !== "string") ||
        (typeof quantity === "string" && !quantity.trim()) ||
        !Number.isInteger(qty) ||
        qty < 1
      ) {
        res.status(400).json({
          success: false,
          message: "Each item quantity must be a positive integer",
        });
        return;
      }
      validatedItems.push({ item, qty });
    }

    const targetStore = storeSlug
      ? await findStore({ slug: storeSlug })
      : hasStoreId
        ? await findStore({ id: parsedStoreId })
        : null;
    if (!targetStore) {
      res.status(404).json({ success: false, message: "Store not found" });
      return;
    }
    if (targetStore.status === "suspended") {
      res
        .status(403)
        .json({ success: false, message: "This store is suspended" });
      return;
    }

    const shippingFee = Number(targetStore.shipping_fee) || 0;
    const freeThreshold = Number(targetStore.free_shipping_threshold) || 0;
    const customerId = req.user?.id || null;
    const receiptToken = generateReceiptToken();

    const order = await prisma.$transaction(async (transaction) => {
      let subtotal = 0;
      const processedItems = [];

      for (const { item, qty } of validatedItems) {
        const product = await transaction.products.findFirst({
          where: { id: Number(item.productId), store_id: targetStore.id },
        });
        if (!product) {
          throw new CheckoutValidationError(
            `Product ${item.name || item.productId} no longer exists`,
          );
        }

        const stockUpdate = await transaction.products.updateMany({
          where: {
            id: product.id,
            store_id: targetStore.id,
            stock: { gte: qty },
          },
          data: { stock: { decrement: qty } },
        });
        if (stockUpdate.count === 0) {
          throw new CheckoutValidationError(
            `Not enough stock for ${product.name}`,
          );
        }

        const itemPrice = Number(product.price);
        subtotal += itemPrice * qty;
        const images = Array.isArray(product.images)
          ? (product.images as string[])
          : [];
        processedItems.push({
          productId: product.id,
          name: product.name,
          price: itemPrice,
          quantity: qty,
          variant: item.variant || null,
          image: images[0] || null,
        });
      }

      const shippingCost =
        freeThreshold > 0 && subtotal >= freeThreshold ? 0 : shippingFee;
      const total = Math.max(0, subtotal + shippingCost);

      return transaction.orders.create({
        data: {
          order_number: generateOrderNumber(),
          receipt_token: receiptToken,
          store_id: targetStore.id,
          customer_id: customerId,
          customer_name: customerName.trim(),
          customer_email: customerEmail.trim().toLowerCase(),
          customer_phone: customerPhone || null,
          shipping_address: shippingAddress,
          items: processedItems,
          subtotal,
          discount: 0,
          shipping_cost: shippingCost,
          total,
          coupon_code: null,
          payment_status: "pending",
          payment_method: "cc",
          order_status: "placed",
        },
      });
    });

    const { receipt_token: _receiptToken, ...orderResponse } = order;
    res.status(201).json({
      success: true,
      message: "Order placed successfully",
      receiptToken,
      order: orderResponse,
    });
  } catch (error: any) {
    if (error instanceof CheckoutValidationError) {
      res.status(400).json({ success: false, message: error.message });
      return;
    }
    console.error("createOrder error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to create order",
    });
  }
};

export const getMerchantOrders = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const store = await prisma.stores.findFirst({
      where: { merchant_id: req.user?.id },
    });
    if (!store) {
      res.status(404).json({ success: false, message: "Store not found" });
      return;
    }
    const { status } = req.query;
    const orders = await prisma.orders.findMany({
      where: {
        store_id: store.id,
        ...(typeof status === "string" && status.trim()
          ? { order_status: status.trim() }
          : {}),
      },
      orderBy: { created_at: "desc" },
    });

    res.json({
      success: true,
      orders: orders.map(({ receipt_token: _receiptToken, ...order }) => order),
    });
  } catch (error: any) {
    console.error("getMerchantOrders error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch orders" });
  }
};

export const updateOrderStatus = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const store = await prisma.stores.findFirst({
      where: { merchant_id: req.user?.id },
    });
    if (!store) {
      res.status(404).json({ success: false, message: "Store not found" });
      return;
    }

    const { id } = req.params;
    const {
      order_status,
      tracking_number,
      payment_status,
      expected_order_status,
    } = req.body;

    const hasOrderStatus =
      order_status !== undefined &&
      order_status !== null &&
      !(typeof order_status === "string" && !order_status.trim());
    const hasPaymentStatus =
      payment_status !== undefined &&
      payment_status !== null &&
      !(typeof payment_status === "string" && !payment_status.trim());

    if (
      (hasOrderStatus &&
        (typeof order_status !== "string" ||
          !ORDER_STATUSES.has(order_status.trim()))) ||
      (hasPaymentStatus &&
        (typeof payment_status !== "string" ||
          !PAYMENT_STATUSES.has(payment_status.trim()))) ||
      typeof expected_order_status !== "string" ||
      !ORDER_STATUSES.has(expected_order_status.trim()) ||
      (tracking_number !== undefined &&
        tracking_number !== null &&
        typeof tracking_number !== "string")
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid order update fields",
      });
      return;
    }

    const existing = await prisma.orders.findFirst({
      where: { id: Number(id), store_id: store.id },
    });
    if (!existing) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }

    const updateResult = await prisma.orders.updateMany({
      where: {
        id: Number(id),
        store_id: store.id,
        order_status: expected_order_status.trim(),
      },
      data: {
        order_status: hasOrderStatus
          ? order_status.trim()
          : existing.order_status,
        tracking_number:
          tracking_number === undefined
            ? existing.tracking_number
            : tracking_number === null
              ? null
              : tracking_number.trim() || null,
        payment_status: hasPaymentStatus
          ? payment_status.trim()
          : existing.payment_status,
      },
    });

    if (updateResult.count === 0) {
      const current = await prisma.orders.findFirst({
        where: { id: Number(id), store_id: store.id },
      });
      if (!current) {
        res.status(404).json({ success: false, message: "Order not found" });
        return;
      }
      const { receipt_token: _receiptToken, ...currentOrder } = current;
      res.status(409).json({
        success: false,
        message: "Order status changed. Applying your latest update.",
        currentOrder,
      });
      return;
    }

    const updated = await prisma.orders.findFirst({
      where: { id: Number(id), store_id: store.id },
    });
    if (!updated) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }
    const { receipt_token: _receiptToken, ...orderResponse } = updated;
    res.json({
      success: true,
      message: "Order updated successfully",
      order: orderResponse,
    });
  } catch (error: any) {
    console.error("updateOrderStatus error:", error);
    res.status(500).json({
      success: false,
      message: error?.message || "Failed to update order",
    });
  }
};

export const getOrderReceipt = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const receiptToken = String(req.params.receiptToken);

    const raw = await prisma.orders.findUnique({
      where: { receipt_token: receiptToken },
      select: {
        order_number: true,
        customer_name: true,
        customer_email: true,
        customer_phone: true,
        shipping_address: true,
        items: true,
        subtotal: true,
        discount: true,
        shipping_cost: true,
        total: true,
        coupon_code: true,
        payment_status: true,
        payment_method: true,
        order_status: true,
        tracking_number: true,
        created_at: true,
        stores: {
          select: {
            name: true,
            slug: true,
            currency: true,
            logo_url: true,
            accent_color: true,
          },
        },
      },
    });

    if (!raw) {
      res.status(404).json({ success: false, message: "Order not found" });
      return;
    }
    const { stores, ...order } = raw;
    res.json({
      success: true,
      order: {
        ...order,
        store_name: stores?.name || null,
        store_slug: stores?.slug || null,
        store_currency: stores?.currency || "USD",
        store_logo: stores?.logo_url || null,
        store_accent_color: stores?.accent_color || "#059669",
      },
    });
  } catch (error: any) {
    console.error("getOrderReceipt error:", error);
    res
      .status(500)
      .json({ success: false, message: "Failed to fetch order receipt" });
  }
};

export const getCustomerOrders = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const { id: userId, email: userEmail, emailVerified } = req.user!;
    const { storeSlug, storeId } = req.query;
    const targetStore = storeSlug
      ? await findStore({ slug: String(storeSlug) })
      : storeId
        ? await findStore({ id: Number(storeId) })
        : null;

    const whereClause: any = {
      OR: [
        { customer_id: userId },
        ...(emailVerified && userEmail
          ? [
              {
                customer_email: {
                  equals: userEmail,
                  mode: "insensitive" as const,
                },
              },
            ]
          : []),
      ],
    };

    if (storeSlug || storeId) {
      if (!targetStore) {
        res.json({ success: true, orders: [] });
        return;
      }
      whereClause.store_id = targetStore.id;
    }
    const rawOrders = await prisma.orders.findMany({
      where: whereClause,
      include: {
        stores: { select: { name: true, slug: true, currency: true } },
      },
      orderBy: { created_at: "desc" },
    });
    const orders = rawOrders.map(
      ({ receipt_token: _receiptToken, stores, ...rest }) => ({
        ...rest,
        store_name: stores?.name || null,
        store_slug: stores?.slug || null,
        store_currency: stores?.currency || "USD",
      }),
    );
    res.json({ success: true, orders });
  } catch (error: any) {
    console.error("getCustomerOrders error:", error);
    res.status(500).json({
      success: false,
      message: error?.message || "Failed to fetch orders",
    });
  }
};
