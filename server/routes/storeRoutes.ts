import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  createStore,
  getAllMerchants,
  getAllStores,
  getMyStore,
  onboardMerchant,
  toggleStoreStatus,
  updateMyStore,
} from "../controllers/storeController.js";

const storeRouter = Router();
// Public routes

// Merchant Routes
storeRouter.post("/", requireAuth, createStore);
storeRouter.post("/onboard-merchant", requireAuth, onboardMerchant);
storeRouter.get("/me", requireAuth, getMyStore);
storeRouter.put("/me", requireAuth, updateMyStore);

// Platform Admin routes
storeRouter.get(
  "/admin/all",
  requireAuth,
  requireRole(["admin"]),
  getAllStores,
);
storeRouter.get(
  "/admin/merchants",
  requireAuth,
  requireRole(["admin"]),
  getAllMerchants,
);
storeRouter.patch(
  "/admin/:store_id/status",
  requireAuth,
  requireRole(["admin"]),
  toggleStoreStatus,
);

export default storeRouter;
