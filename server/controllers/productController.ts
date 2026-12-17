import { Response } from "express";
import { AuthenticatedRequest } from "../middleware/auth.js";
import { prisma } from "../config/prisma.js";

const getMerchantStore = (merchantId: string) =>
  prisma.stores.findFirst({ where: { merchant_id: merchantId } });

const parseFiniteNumber = (value: unknown): number | null => {
  if (
    typeof value !== "number" &&
    (typeof value !== "string" || value.trim() === "")
  ) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const parseInteger = (value: unknown): number | null => {
  const parsed = parseFiniteNumber(value);
  return parsed !== null && Number.isInteger(parsed) ? parsed : null;
};

const parsePositiveInteger = (value: unknown): number | null => {
  if (typeof value === "string" && !/^\d+$/.test(value.trim())) {
    return null;
  }
  const parsed = parseInteger(value);
  return parsed !== null && parsed > 0 ? parsed : null;
};

const isOptionalValueMissing = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim() === "");

const invalidNumberResponse = (res: Response, field: string): void => {
  res.status(400).json({
    success: false,
    message: `Invalid ${field}`,
  });
};

export const createProduct = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const store = await getMerchantStore(req.user!.id);
    if (!store) {
      res.status(404).json({
        success: false,
        message: "You must create a store before adding products",
      });
      return;
    }

    const {
      name,
      description,
      price,
      compare_at_price,
      sku,
      stock = 0,
      category_id,
      images = [],
      variants = [],
      status = "active",
    } = req.body;

    const parsedPrice = parseFiniteNumber(price);
    const parsedStock = parseInteger(stock);
    const compareAtPriceMissing = isOptionalValueMissing(compare_at_price);
    const parsedCompareAtPrice = compareAtPriceMissing
      ? null
      : parseFiniteNumber(compare_at_price);
    const categoryIdMissing = isOptionalValueMissing(category_id);
    const parsedCategoryId = categoryIdMissing
      ? null
      : parsePositiveInteger(category_id);

    if (typeof name !== "string" || !name.trim() || parsedPrice === null) {
      res.status(400).json({
        success: false,
        message: "Product name and price are required",
      });
      return;
    }

    if (parsedStock === null) {
      invalidNumberResponse(res, "stock");
      return;
    }
    if (!compareAtPriceMissing && parsedCompareAtPrice === null) {
      invalidNumberResponse(res, "compare_at_price");
      return;
    }
    if (!categoryIdMissing && parsedCategoryId === null) {
      invalidNumberResponse(res, "category_id");
      return;
    }

    if (parsedCategoryId !== null) {
      const category = await prisma.categories.findFirst({
        where: { id: parsedCategoryId, store_id: store.id },
      });
      if (!category) {
        res.status(400).json({
          success: false,
          message: "Category not found or access denied",
        });
        return;
      }
    }

    const product = await prisma.products.create({
      data: {
        store_id: store.id,
        category_id: parsedCategoryId,
        name: name.trim(),
        description: description || "",
        price: parsedPrice,
        compare_at_price: parsedCompareAtPrice,
        sku: sku?.trim() || null,
        stock: parsedStock,
        images: Array.isArray(images) ? images : [],
        variants: Array.isArray(variants) ? variants : [],
        status: status || "active",
      },
    });

    res.status(201).json({
      success: true,
      message: "Product created successfully",
      product,
    });
  } catch (error: any) {
    console.error("createProduct error:", error);
    res
      .status(500)
      .json({ success: false, message: "Failed to create product" });
  }
};

export const updateProduct = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const productId = parsePositiveInteger(req.params.id);
    if (productId === null) {
      invalidNumberResponse(res, "product id");
      return;
    }

    const store = await getMerchantStore(req.user!.id);
    if (!store) {
      res.status(404).json({ success: false, message: "Store not found" });
      return;
    }

    const existing = await prisma.products.findFirst({
      where: { id: productId, store_id: store.id },
    });
    if (!existing) {
      res.status(404).json({
        success: false,
        message: "Product not found or access denied",
      });
      return;
    }

    const {
      name,
      description,
      price,
      compare_at_price,
      sku,
      stock,
      category_id,
      images,
      variants,
      status,
    } = req.body;

    if (name !== undefined && (typeof name !== "string" || !name.trim())) {
      res.status(400).json({
        success: false,
        message: "Product name must be a non-empty string",
      });
      return;
    }

    const parsedPrice =
      price === undefined ? undefined : parseFiniteNumber(price);
    const parsedStock = stock === undefined ? undefined : parseInteger(stock);
    const compareAtPriceMissing = isOptionalValueMissing(compare_at_price);
    const parsedCompareAtPrice =
      compare_at_price === undefined
        ? undefined
        : compareAtPriceMissing
          ? null
          : parseFiniteNumber(compare_at_price);
    const categoryIdMissing = isOptionalValueMissing(category_id);
    const parsedCategoryId =
      category_id === undefined
        ? undefined
        : categoryIdMissing
          ? null
          : parsePositiveInteger(category_id);

    if (price !== undefined && parsedPrice === null) {
      invalidNumberResponse(res, "price");
      return;
    }
    if (stock !== undefined && parsedStock === null) {
      invalidNumberResponse(res, "stock");
      return;
    }
    if (
      compare_at_price !== undefined &&
      !compareAtPriceMissing &&
      parsedCompareAtPrice === null
    ) {
      invalidNumberResponse(res, "compare_at_price");
      return;
    }
    if (
      category_id !== undefined &&
      !categoryIdMissing &&
      parsedCategoryId === null
    ) {
      invalidNumberResponse(res, "category_id");
      return;
    }

    if (parsedCategoryId !== undefined && parsedCategoryId !== null) {
      const category = await prisma.categories.findFirst({
        where: { id: parsedCategoryId, store_id: store.id },
      });
      if (!category) {
        res.status(400).json({
          success: false,
          message: "Category not found or access denied",
        });
        return;
      }
    }

    const updated = await prisma.products.update({
      where: { id: productId },
      data: Object.fromEntries(
        Object.entries({
          name: name !== undefined ? name.trim() : undefined,
          description,
          price: parsedPrice,
          compare_at_price: parsedCompareAtPrice,
          sku,
          stock: parsedStock,
          category_id: parsedCategoryId,
          images:
            images !== undefined
              ? Array.isArray(images)
                ? images
                : []
              : undefined,
          variants:
            variants !== undefined
              ? Array.isArray(variants)
                ? variants
                : []
              : undefined,
          status,
        }).filter(([, v]) => v !== undefined),
      ),
    });

    res.json({
      success: true,
      message: "Product updated successfully",
      product: updated,
    });
  } catch (error: any) {
    console.error("updateProduct error:", error);
    res
      .status(500)
      .json({ success: false, message: "Failed to update product" });
  }
};

export const deleteProduct = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    const productId = parsePositiveInteger(req.params.id);
    if (productId === null) {
      invalidNumberResponse(res, "product id");
      return;
    }

    const store = await getMerchantStore(req.user!.id);
    if (!store) {
      res.status(404).json({ success: false, message: "Store not found" });
      return;
    }

    const deleted = await prisma.products.deleteMany({
      where: { id: productId, store_id: store.id },
    });

    if (deleted.count === 0) {
      res.status(404).json({
        success: false,
        message: "Product not found or access denied",
      });
      return;
    }

    res.json({ success: true, message: "Product deleted successfully" });
  } catch (error: any) {
    console.error("deleteProduct error:", error);
    res
      .status(500)
      .json({ success: false, message: "Failed to delete product" });
  }
};
